import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const LOCAL_STORAGE_KEY = 'oms_settings_v1';

const DEFAULT_SETTINGS = {
  companyName: '',
  orderIdPrefix: 'ORD',
  defaultOrderStatus: 'Received',
  ocrProvider: 'custom',
  autoMarkDispatchedOnPartial: true,
  autoMarkCompletedOnFullDelivery: true,
  overDeliveryRequiresAdminReview: true,
  blockDeleteWhenUnderReview: true,
  defaultAdminMode: false,
  ordersPerPage: 25,
  currencySymbol: '₹',
  notesPlaceholder: 'Vehicle no., transporter, or delivery remarks...',
};

const ORDER_STATUSES = [
  'Received',
  'Under Review',
  'Confirmed',
  'In Process',
  'Dispatched',
  'Completed',
];

const CARD_CLASS =
  'bg-white dark:bg-[#151515] border border-slate-200 dark:border-white/10 rounded-xl p-5 shadow-sm';

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-slate-900 dark:text-white bg-white dark:bg-[#202020] border border-slate-300 dark:border-white/15 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-slate-600 dark:focus:border-white/40';

function pickSettingFields(raw = {}) {
  const cleanObj = {};

  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (raw[key] !== undefined) {
      cleanObj[key] = raw[key];
    }
  }

  return { ...DEFAULT_SETTINGS, ...cleanObj };
}

function loadLocalSettings() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);

    if (!raw) return { ...DEFAULT_SETTINGS };

    return pickSettingFields(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export default function Settings() {
  const { authFetch } = useAuth();

  const [form, setForm] = useState(() => loadLocalSettings());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [usingLocalFallback, setUsingLocalFallback] = useState(false);

  const [users, setUsers] = useState([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('staff');
  const [creatingUser, setCreatingUser] = useState(false);

  const fetchSettings = useCallback(
    async (signal) => {
      setLoading(true);

      try {
        const res = await authFetch('/api/settings', { signal });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(
            data.message || `Failed to load settings (${res.status})`
          );
        }

        const payload = data.settings || data || {};
        const merged = pickSettingFields(payload);

        setForm(merged);
        setUsingLocalFallback(false);

        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
      } catch (err) {
        if (err.name !== 'AbortError') {
          setUsingLocalFallback(true);
          setForm(loadLocalSettings());

          toast.error(err.message || 'Could not reach /api/settings');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authFetch]
  );

  const loadUsers = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/users');

      if (!res.ok) return;

      const data = await res.json();

      if (Array.isArray(data.users)) {
        setUsers(data.users);
      }
    } catch {
      // Ignore transient network error
    }
  }, [authFetch]);

  useEffect(() => {
    const controller = new AbortController();

    fetchSettings(controller.signal);
    loadUsers();

    return () => controller.abort();
  }, [fetchSettings, loadUsers]);

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);

    const normalized = {
      ...pickSettingFields(form),
      companyName: String(form.companyName || '').trim(),
      orderIdPrefix:
        String(form.orderIdPrefix || 'ORD')
          .trim()
          .toUpperCase() || 'ORD',
      ocrProvider: form.ocrProvider === 'gemini' ? 'gemini' : 'custom',
      ordersPerPage: Math.min(
        Math.max(Number(form.ordersPerPage) || 25, 10),
        200
      ),
      currencySymbol: String(form.currencySymbol || '₹').trim() || '₹',
      notesPlaceholder: String(form.notesPlaceholder || '').trim(),
    };

    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'admin',
        },
        body: JSON.stringify(normalized),
      });

      const saved = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(
          saved.message || `Failed to save settings (${res.status})`
        );
      }

      const finalSettings = pickSettingFields(
        saved.settings || saved || normalized
      );

      setForm(finalSettings);
      setUsingLocalFallback(false);

      localStorage.setItem(
        LOCAL_STORAGE_KEY,
        JSON.stringify(finalSettings)
      );

      localStorage.setItem(
        'oms_admin_mode',
        String(Boolean(finalSettings.defaultAdminMode))
      );

      toast.success(
        `Settings saved. Global OCR provider: ${
          finalSettings.ocrProvider === 'gemini' ? 'Gemini' : 'Custom'
        }`
      );
    } catch (err) {
      setUsingLocalFallback(true);

      toast.error(
        err.message ||
          'Could not save settings to the backend. Global OCR provider was not changed.'
      );
    } finally {
      setSaving(false);
    }
  }

  function handleResetDefaults() {
    setForm({ ...DEFAULT_SETTINGS });

    localStorage.setItem(
      LOCAL_STORAGE_KEY,
      JSON.stringify(DEFAULT_SETTINGS)
    );

    toast.info(
      'Reset form to default values. Click Save Settings to apply.'
    );
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreatingUser(true);

    try {
      const res = await authFetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to create user');
      }

      toast.success(`Created ${data.user.role} user: ${data.user.name}`);

      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('staff');

      loadUsers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleUserActive(targetUser) {
    try {
      const res = await authFetch(
        `/api/auth/users/${encodeURIComponent(targetUser.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: !targetUser.isActive }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to update user');
      }

      toast.success(
        `${data.user.name} is now ${
          data.user.isActive ? 'active' : 'inactive'
        }`
      );

      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="max-w-4xl p-4 mx-auto space-y-6 sm:p-6 text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Settings
          </h1>

          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Configure order workflow, OCR engine, delivery tracking, admin
            review rules, and users
          </p>
        </div>

        {usingLocalFallback && (
          <span className="px-2.5 py-1 text-xs font-medium bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20 rounded-full">
            Backend Unavailable — Showing Local Cache
          </span>
        )}
      </div>

      {loading ? (
        <div
          className={`${CARD_CLASS} p-8 text-center text-sm text-slate-500 dark:text-slate-400`}
        >
          Loading settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* General Settings */}
          <section className={`${CARD_CLASS} space-y-4`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              General & Order Defaults
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Business / Workspace Name
                </label>

                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) =>
                    handleChange('companyName', e.target.value)
                  }
                  placeholder="e.g. Foam & Mattress OMS"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Order ID Prefix
                </label>

                <input
                  type="text"
                  maxLength={10}
                  value={form.orderIdPrefix}
                  onChange={(e) =>
                    handleChange('orderIdPrefix', e.target.value.toUpperCase())
                  }
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Default New Order Status
                </label>

                <select
                  value={form.defaultOrderStatus}
                  onChange={(e) =>
                    handleChange('defaultOrderStatus', e.target.value)
                  }
                  className={INPUT_CLASS}
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Orders Per Page
                </label>

                <input
                  type="number"
                  min={10}
                  max={200}
                  value={form.ordersPerPage}
                  onChange={(e) =>
                    handleChange('ordersPerPage', e.target.value)
                  }
                  className={INPUT_CLASS}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Default Delivery Notes Placeholder
                </label>

                <input
                  type="text"
                  value={form.notesPlaceholder}
                  onChange={(e) =>
                    handleChange('notesPlaceholder', e.target.value)
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* Global OCR Settings */}
          <section className={`${CARD_CLASS} space-y-4`}>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                Global OCR Configuration
              </h2>

              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Select the OCR engine used to process order slips across all
                users and devices.
              </p>
            </div>

            <div>
              <label className="block mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Default OCR Provider
              </label>

              <select
                value={form.ocrProvider}
                onChange={(e) =>
                  handleChange('ocrProvider', e.target.value)
                }
                className={INPUT_CLASS}
              >
                <option value="gemini">Gemini AI</option>
                <option value="custom">Custom OCR (PaddleOCR + OpenCV)</option>
              </select>
            </div>

            <div className="p-3 text-xs leading-relaxed border rounded-lg border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
              {form.ocrProvider === 'gemini' ? (
                <>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Gemini AI selected
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    Order slip extraction will use the Gemini OCR pipeline
                    configured on your server.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Custom OCR selected
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    Order slip extraction will use your custom PaddleOCR and
                    OpenCV pipeline.
                  </p>
                </>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              This setting is stored centrally in MongoDB. Staff members
              cannot independently change the OCR provider from their
              devices.
            </p>
          </section>

          {/* Delivery Rules */}
          <section className={`${CARD_CLASS} space-y-4`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              Delivery & Admin Review Rules
            </h2>

            <div className="text-sm divide-y divide-slate-100 dark:divide-white/10">
              {[
                {
                  field: 'autoMarkDispatchedOnPartial',
                  title: 'Auto-set order status to Dispatched on partial delivery',
                  description:
                    'Updates status when sent quantity is greater than zero but below ordered quantity',
                },
                {
                  field: 'autoMarkCompletedOnFullDelivery',
                  title:
                    'Auto-set order status to Completed when all items are delivered',
                  description:
                    'Applies when every line item reaches its ordered quantity without over-delivery',
                },
                {
                  field: 'overDeliveryRequiresAdminReview',
                  title: 'Lock over-delivered orders Under Review for Admin only',
                  description:
                    'Prevents non-admin edits and status changes when sent quantity exceeds ordered quantity',
                },
                {
                  field: 'blockDeleteWhenUnderReview',
                  title: 'Block deletion of flagged / Under Review orders',
                  description:
                    'Stops orders flagged for admin review from moving to Recycle Bin or being deleted',
                },
                {
                  field: 'defaultAdminMode',
                  title: 'Start session with Admin Mode enabled',
                  description:
                    'Sets initial Admin Mode state in order views',
                },
              ].map((item) => (
                <label
                  key={item.field}
                  className="flex items-center justify-between gap-4 py-3 cursor-pointer"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.description}
                    </div>
                  </div>

                  <input
                    type="checkbox"
                    checked={Boolean(form[item.field])}
                    onChange={(e) =>
                      handleChange(item.field, e.target.checked)
                    }
                    className="w-4 h-4 rounded border-slate-300 dark:border-white/20 text-slate-900 dark:text-white focus:ring-slate-500 dark:focus:ring-white/30 shrink-0"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#202020] border border-slate-300 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-[#292929] rounded-lg transition cursor-pointer"
            >
              Reset Defaults
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-white dark:text-black hover:bg-slate-800 dark:hover:bg-slate-200 rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}

      {/* User Accounts */}
      <section className={`${CARD_CLASS} space-y-4`}>
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
            User Accounts (Admin & Staff)
          </h2>

          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Staff users can only access New Order, All Orders, Pending Orders,
            and Vendors.
          </p>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="grid grid-cols-1 gap-3 sm:grid-cols-5"
        >
          <input
            type="text"
            required
            placeholder="Name"
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            className={INPUT_CLASS}
          />

          <input
            type="email"
            required
            placeholder="Email"
            value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
            className={INPUT_CLASS}
          />

          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6)"
            value={newUserPassword}
            onChange={(e) => setNewUserPassword(e.target.value)}
            className={INPUT_CLASS}
          />

          <select
            value={newUserRole}
            onChange={(e) => setNewUserRole(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>

          <button
            type="submit"
            disabled={creatingUser}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-white dark:text-black hover:bg-slate-800 dark:hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer transition"
          >
            {creatingUser ? 'Adding...' : 'Add User'}
          </button>
        </form>

        <div className="text-sm border-t border-slate-100 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/10">
          {users.length === 0 ? (
            <div className="py-5 text-sm text-center text-slate-500 dark:text-slate-400">
              No users found.
            </div>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {u.name}{' '}
                    <span className="ml-1.5 px-2 py-0.5 text-[11px] uppercase rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                      {u.role}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {u.email}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleUserActive(u)}
                  className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition ${
                    u.isActive
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-white/10'
                  }`}
                >
                  {u.isActive ? 'Active' : 'Inactive'}
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}