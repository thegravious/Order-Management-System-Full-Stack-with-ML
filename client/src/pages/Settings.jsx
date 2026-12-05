import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';

const API_BASE = import.meta.env.VITE_API_URL || '';
const LOCAL_STORAGE_KEY = 'oms_settings_v1';

const DEFAULT_SETTINGS = {
  companyName: '',
  orderIdPrefix: 'ORD',
  defaultOrderStatus: 'Received',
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

  const fetchSettings = useCallback(async (signal) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/settings`, { signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || `Failed to load settings (${res.status})`);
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
      setLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/users`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.users)) {
        setUsers(data.users);
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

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
      ordersPerPage: Math.min(Math.max(Number(form.ordersPerPage) || 25, 10), 200),
      currencySymbol: String(form.currencySymbol || '₹').trim() || '₹',
      notesPlaceholder: String(form.notesPlaceholder || '').trim(),
    };

    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
      localStorage.setItem(
        'oms_admin_mode',
        String(Boolean(normalized.defaultAdminMode))
      );

      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': 'admin',
        },
        body: JSON.stringify(normalized),
      });

      const saved = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(saved.message || `Failed to save settings (${res.status})`);
      }

      const finalSettings = pickSettingFields(saved.settings || saved || normalized);
      setForm(finalSettings);
      setUsingLocalFallback(false);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(finalSettings));
      toast.success('Settings saved');
    } catch (err) {
      setUsingLocalFallback(true);
      toast.error(err.message || 'Saved locally only — backend /api/settings failed');
    } finally {
      setSaving(false);
    }
  }

  function handleResetDefaults() {
    setForm({ ...DEFAULT_SETTINGS });
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
    toast.info('Reset form to default values (click Save Settings to apply)');
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/users`, {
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
      const res = await fetch(`${API_BASE}/api/auth/users/${targetUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !targetUser.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to update user');
      }
      toast.success(
        `${data.user.name} is now ${data.user.isActive ? 'active' : 'inactive'}`
      );
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure order workflow, delivery tracking, admin review rules, and users
          </p>
        </div>

        {usingLocalFallback && (
          <span className="px-2.5 py-1 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-full">
            Local Browser Storage
          </span>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
              General & Order Defaults
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Business / Workspace Name
                </label>
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) => handleChange('companyName', e.target.value)}
                  placeholder="e.g. Foam & Mattress OMS"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Order ID Prefix
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={form.orderIdPrefix}
                  onChange={(e) =>
                    handleChange('orderIdPrefix', e.target.value.toUpperCase())
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default New Order Status
                </label>
                <select
                  value={form.defaultOrderStatus}
                  onChange={(e) =>
                    handleChange('defaultOrderStatus', e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Orders Per Page
                </label>
                <input
                  type="number"
                  min={10}
                  max={200}
                  value={form.ordersPerPage}
                  onChange={(e) => handleChange('ordersPerPage', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Delivery Notes Placeholder
                </label>
                <input
                  type="text"
                  value={form.notesPlaceholder}
                  onChange={(e) =>
                    handleChange('notesPlaceholder', e.target.value)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
              Delivery & Admin Review Rules
            </h2>

            <div className="divide-y divide-slate-100 text-sm">
              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-medium text-slate-900">
                    Auto-set order status to Dispatched on partial delivery
                  </div>
                  <div className="text-xs text-slate-500">
                    Updates status when sent quantity is greater than zero but below ordered quantity
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.autoMarkDispatchedOnPartial)}
                  onChange={(e) =>
                    handleChange('autoMarkDispatchedOnPartial', e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
              </label>

              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-medium text-slate-900">
                    Auto-set order status to Completed when all items are delivered
                  </div>
                  <div className="text-xs text-slate-500">
                    Applies when every line item reaches its ordered quantity without over-delivery
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.autoMarkCompletedOnFullDelivery)}
                  onChange={(e) =>
                    handleChange(
                      'autoMarkCompletedOnFullDelivery',
                      e.target.checked
                    )
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
              </label>

              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-medium text-slate-900">
                    Lock over-delivered orders Under Review for Admin only
                  </div>
                  <div className="text-xs text-slate-500">
                    Prevents non-admin edits and status changes when sent quantity exceeds ordered quantity
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.overDeliveryRequiresAdminReview)}
                  onChange={(e) =>
                    handleChange(
                      'overDeliveryRequiresAdminReview',
                      e.target.checked
                    )
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
              </label>

              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-medium text-slate-900">
                    Block deletion of flagged / Under Review orders
                  </div>
                  <div className="text-xs text-slate-500">
                    Stops orders flagged for admin review from moving to Recycle Bin or being deleted
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.blockDeleteWhenUnderReview)}
                  onChange={(e) =>
                    handleChange('blockDeleteWhenUnderReview', e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
              </label>

              <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="font-medium text-slate-900">
                    Start session with Admin Mode enabled
                  </div>
                  <div className="text-xs text-slate-500">
                    Sets initial Admin Mode state in order views
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(form.defaultAdminMode)}
                  onChange={(e) =>
                    handleChange('defaultAdminMode', e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
              </label>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition cursor-pointer"
            >
              Reset Defaults
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
            User Accounts (Admin & Staff)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Staff users can only access New Order, All Orders, Pending Orders, and Vendors.
          </p>
        </div>

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Name"
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            required
            placeholder="Email"
            value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6)"
            value={newUserPassword}
            onChange={(e) => setNewUserPassword(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select
            value={newUserRole}
            onChange={(e) => setNewUserRole(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={creatingUser}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
          >
            {creatingUser ? 'Adding...' : 'Add User'}
          </button>
        </form>

        <div className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {users.map((u) => (
            <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-slate-900">
                  {u.name}{' '}
                  <span className="ml-1.5 px-2 py-0.5 text-[11px] uppercase rounded bg-slate-100 text-slate-700">
                    {u.role}
                  </span>
                </div>
                <div className="text-xs text-slate-500">{u.email}</div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleUserActive(u)}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                  u.isActive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {u.isActive ? 'Active' : 'Inactive'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}