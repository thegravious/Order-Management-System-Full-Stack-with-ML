import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const EMPTY_FORM = {
  vendorId: '',
  name: '',
  phone: '',
  email: '',
  address: '',
  gstNumber: '',
  notes: '',
};

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="10" cy="7" r="4" />
        <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6" />
        <path d="M10 11v5m4-5v5" />
      </>
    ),
    close: <path d="m18 6-12 12M6 6l12 12" />,
    refresh: (
      <>
        <path d="M20 7v5h-5" />
        <path d="M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
      </>
    ),
    phone: (
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.35 1.9.69 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.84.57 2.8.69A2 2 0 0 1 22 16.92Z" />
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    map: (
      <>
        <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
        <path d="M9 3v15m6-12v15" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function SummaryCard({ label, value, description, icon }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-700 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {label}
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">{description}</p>
        </div>

        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <Icon name={icon} />
        </div>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-slate-400 focus:ring-4 focus:ring-slate-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-500';

const labelClass =
  'mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';

export default function Vendors() {
  const { isAdmin, authFetch } = useAuth();

  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState({});

  const fetchVendors = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        const res = await authFetch('/api/vendors?limit=500');
        const data = await parseJsonSafe(res);

        if (!res.ok) {
          throw new Error(data.message || 'Failed to load vendors.');
        }

        const list = Array.isArray(data)
          ? data
          : Array.isArray(data.vendors)
            ? data.vendors
            : Array.isArray(data.items)
              ? data.items
              : [];

        setVendors(list);
      } catch (err) {
        toast.error(err.message || 'Unable to load vendors.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authFetch]
  );

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const filteredVendors = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return vendors;

    return vendors.filter((vendor) => {
      const searchable = [
        vendor.name,
        vendor.vendorName,
        vendor.vendorId,
        vendor.phone,
        vendor.email,
        vendor.address,
        vendor.gstNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [vendors, search]);

  function openAddForm() {
    setEditingVendor(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEditForm(vendor) {
    setEditingVendor(vendor);

    setForm({
      vendorId: vendor.vendorId || '',
      name: vendor.name || vendor.vendorName || '',
      phone: vendor.phone || '',
      email: vendor.email || '',
      address: vendor.address || '',
      gstNumber: vendor.gstNumber || '',
      notes: vendor.notes || '',
    });

    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingVendor(null);
    setForm(EMPTY_FORM);
  }

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!form.name.trim()) {
      toast.error('Vendor name is required.');
      return;
    }

    if (!form.vendorId.trim() && !editingVendor) {
      toast.error('Vendor ID is required.');
      return;
    }

    try {
      setSaving(true);

      const isEditing = Boolean(editingVendor);
      const vendorKey = editingVendor?._id || editingVendor?.id;

      const path = isEditing
        ? `/api/vendors/${encodeURIComponent(vendorKey)}`
        : '/api/vendors';

      const res = await authFetch(path, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          vendorId: form.vendorId.trim(),
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          address: form.address.trim(),
          gstNumber: form.gstNumber.trim(),
          notes: form.notes.trim(),
        }),
      });

      const data = await parseJsonSafe(res);

      if (!res.ok) {
        throw new Error(
          data.message ||
            `Failed to ${isEditing ? 'update' : 'add'} vendor.`
        );
      }

      toast.success(
        isEditing
          ? 'Vendor updated successfully.'
          : 'Vendor added successfully.'
      );

      closeForm();
      await fetchVendors(true);
    } catch (err) {
      toast.error(err.message || 'Unable to save vendor.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(vendor) {
    const vendorName = vendor.name || vendor.vendorName || 'this vendor';

    if (!window.confirm(`Are you sure you want to delete ${vendorName}?`)) {
      return;
    }

    const id = vendor._id || vendor.id || vendor.vendorId;
    const primaryKey = vendor._id || vendor.id;

    try {
      setDeleting((prev) => ({ ...prev, [id]: true }));

      let res = primaryKey
        ? await authFetch(`/api/vendors/${encodeURIComponent(primaryKey)}`, {
            method: 'DELETE',
          })
        : null;

      if ((!res || res.status === 404) && vendor.vendorId) {
        res = await authFetch(
          `/api/vendors/${encodeURIComponent(vendor.vendorId)}`,
          { method: 'DELETE' }
        );
      }

      const data = res ? await parseJsonSafe(res) : {};

      if (!res || !res.ok) {
        throw new Error(data.message || 'Failed to delete vendor.');
      }

      toast.success('Vendor deleted successfully.');
      await fetchVendors(true);
    } catch (err) {
      toast.error(err.message || 'Unable to delete vendor.');
    } finally {
      setDeleting((prev) => ({ ...prev, [id]: false }));
    }
  }

  const totalVendors = vendors.length;
  const withPhone = vendors.filter((vendor) => vendor.phone).length;
  const withEmail = vendors.filter((vendor) => vendor.email).length;

  return (
    <div className="min-h-full bg-slate-50 p-3.5 text-slate-900 dark:bg-[#080d18] dark:text-slate-100 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* HEADER */}
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-6 text-white shadow-xl sm:px-7 sm:py-8">
          <div className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full bg-indigo-600/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 right-1/3 h-64 w-64 rounded-full bg-blue-600/20 blur-3xl" />

          <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Vendor Management
              </div>

              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
                Vendors
              </h1>

              <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-400 sm:text-sm">
                Manage vendor information, contact details, and business
                records from one place.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                  {totalVendors} total vendors
                </span>
                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                  {withPhone} with phone
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fetchVendors(true)}
                disabled={refreshing || loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon
                  name="refresh"
                  className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>

              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-slate-900 transition hover:bg-slate-200"
              >
                <Icon name="plus" className="h-4 w-4" />
                Add Vendor
              </button>
            </div>
          </div>
        </section>

        {/* SUMMARY */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryCard
            label="Total Vendors"
            value={totalVendors}
            icon="users"
            description="All registered vendors"
          />
          <SummaryCard
            label="Phone Records"
            value={withPhone}
            icon="phone"
            description="Vendors with contact numbers"
          />
          <SummaryCard
            label="Email Records"
            value={withEmail}
            icon="mail"
            description="Vendors with email addresses"
          />
        </section>

        {/* SEARCH */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                Vendor Directory
              </h2>
              <p className="mt-1 text-[10px] text-slate-400">
                Search by vendor name, ID, phone, email, address, or GST number.
              </p>
            </div>

            <div className="relative w-full sm:max-w-sm">
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search vendors..."
                className={inputClass}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                <Icon name="search" className="h-4 w-4" />
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="text-[10px] text-slate-400">
              Showing{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {filteredVendors.length}
              </span>{' '}
              of {totalVendors} vendors
            </p>

            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                Clear search
              </button>
            )}
          </div>
        </section>

        {/* VENDOR LIST */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center dark:border-slate-800 dark:bg-slate-950">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900 dark:border-slate-700 dark:border-t-white" />
            <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Loading vendors...
            </p>
          </div>
        ) : filteredVendors.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-16 text-center dark:border-slate-800 dark:bg-slate-950">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-900">
              <Icon name="users" className="h-7 w-7" />
            </div>

            <h3 className="mt-4 text-sm font-black text-slate-900 dark:text-white">
              {search ? 'No vendors found' : 'No vendors added yet'}
            </h3>

            <p className="mt-1 text-xs text-slate-400">
              {search
                ? 'Try another search term.'
                : 'Add your first vendor to get started.'}
            </p>

            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                Clear search
              </button>
            ) : (
              <button
                type="button"
                onClick={openAddForm}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <Icon name="plus" className="h-4 w-4" />
                Add Vendor
              </button>
            )}
          </div>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
            {/* DESKTOP TABLE */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[950px] text-left">
                <thead className="border-b border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60">
                  <tr className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-4">Vendor</th>
                    <th className="px-4 py-4">Vendor ID</th>
                    <th className="px-4 py-4">Contact</th>
                    <th className="px-4 py-4">Email</th>
                    <th className="px-4 py-4">GST Number</th>
                    <th className="px-4 py-4">Address</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredVendors.map((vendor) => {
                    const id = vendor._id || vendor.id || vendor.vendorId;
                    const name = vendor.name || vendor.vendorName || 'Unnamed Vendor';

                    return (
                      <tr
                        key={id}
                        className="transition hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                              <Icon name="users" className="h-4 w-4" />
                            </div>
                            <span className="max-w-48 break-words text-xs font-bold text-slate-800 dark:text-slate-200">
                              {name}
                            </span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {vendor.vendorId || '—'}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                          {vendor.phone || '—'}
                        </td>

                        <td className="max-w-48 break-all px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                          {vendor.email || '—'}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                          {vendor.gstNumber || '—'}
                        </td>

                        <td className="max-w-52 px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                          <span className="line-clamp-2">
                            {vendor.address || '—'}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditForm(vendor)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                            >
                              <Icon name="edit" className="h-3.5 w-3.5" />
                              Edit
                            </button>

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDelete(vendor)}
                                disabled={Boolean(deleting[id])}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-[10px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                              >
                                <Icon name="trash" className="h-3.5 w-3.5" />
                                {deleting[id] ? 'Deleting...' : 'Delete'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MOBILE CARDS */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {filteredVendors.map((vendor) => {
                const id = vendor._id || vendor.id || vendor.vendorId;
                const name = vendor.name || vendor.vendorName || 'Unnamed Vendor';

                return (
                  <div key={id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                          <Icon name="users" />
                        </div>

                        <div className="min-w-0">
                          <h3 className="break-words text-sm font-black text-slate-900 dark:text-white">
                            {name}
                          </h3>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            ID: {vendor.vendorId || '—'}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[9px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                        Vendor
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <Icon name="phone" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="break-all">{vendor.phone || 'No phone number'}</span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <Icon name="mail" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="break-all">{vendor.email || 'No email address'}</span>
                      </div>

                      <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <Icon name="map" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="break-words">{vendor.address || 'No address added'}</span>
                      </div>

                      {vendor.gstNumber && (
                        <div className="border-t border-slate-200 pt-2 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          GST: <span className="font-bold text-slate-700 dark:text-slate-200">{vendor.gstNumber}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(vendor)}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                      >
                        <Icon name="edit" className="h-3.5 w-3.5" />
                        Edit Vendor
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDelete(vendor)}
                          disabled={Boolean(deleting[id])}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-[10px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                        >
                          <Icon name="trash" className="h-3.5 w-3.5" />
                          {deleting[id] ? 'Deleting...' : 'Delete'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* ADD / EDIT MODAL */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              closeForm();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-form-title"
            className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-950"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h2
                  id="vendor-form-title"
                  className="text-base font-black text-slate-900 dark:text-white"
                >
                  {editingVendor ? 'Edit Vendor' : 'Add New Vendor'}
                </h2>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Enter the vendor details below.
                </p>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={closeForm}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-900"
                aria-label="Close form"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Vendor ID *</label>
                  <input
                    name="vendorId"
                    value={form.vendorId}
                    onChange={handleChange}
                    placeholder="Enter vendor ID"
                    required={!editingVendor}
                    disabled={saving || Boolean(editingVendor)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Vendor Name *</label>
                  <input
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Enter vendor name"
                    required
                    disabled={saving}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Phone Number</label>
                  <input
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="Enter phone number"
                    disabled={saving}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Email Address</label>
                  <input
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="Enter email address"
                    disabled={saving}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>GST Number</label>
                  <input
                    name="gstNumber"
                    value={form.gstNumber}
                    onChange={handleChange}
                    placeholder="Enter GST number"
                    disabled={saving}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Address</label>
                  <input
                    name="address"
                    value={form.address}
                    onChange={handleChange}
                    placeholder="Enter vendor address"
                    disabled={saving}
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>Notes</label>
                  <textarea
                    name="notes"
                    value={form.notes}
                    onChange={handleChange}
                    placeholder="Additional vendor notes..."
                    rows={3}
                    disabled={saving}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/50 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-xs font-bold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-xs font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  {saving ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white dark:border-slate-400 dark:border-t-slate-900" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Icon name="check" className="h-4 w-4" />
                      {editingVendor ? 'Update Vendor' : 'Save Vendor'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}