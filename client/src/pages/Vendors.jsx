import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const API_BASE = import.meta.env.VITE_API_URL || '';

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
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

export default function Vendors() {
  const { isAdmin } = useAuth();

  const [vendors, setVendors] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const fetchVendors = useCallback(async (signal) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/vendors?limit=500`, { signal });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data.message || 'Failed to load vendors');
      }
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.vendors)
          ? data.vendors
          : Array.isArray(data?.items)
            ? data.items
            : [];
      setVendors(list);
    } catch (err) {
      if (err.name !== 'AbortError') {
        toast.error(err.message || 'Failed to load vendors');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchVendors(controller.signal);
    return () => controller.abort();
  }, [fetchVendors]);

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function startEdit(vendor) {
    setEditingId(vendor._id || vendor.vendorId);
    setForm({
      vendorId: vendor.vendorId || '',
      name: vendor.name || vendor.vendorName || '',
      phone: vendor.phone || '',
      email: vendor.email || '',
      address: vendor.address || '',
      gstNumber: vendor.gstNumber || '',
      notes: vendor.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedName = String(form.name || '').trim();
    if (!trimmedName) {
      toast.error('Vendor name is required');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        vendorId: String(form.vendorId || '').trim(),
        name: trimmedName,
        phone: String(form.phone || '').trim(),
        email: String(form.email || '').trim(),
        address: String(form.address || '').trim(),
        gstNumber: String(form.gstNumber || '').trim().toUpperCase(),
        notes: String(form.notes || '').trim(),
      };

      const url = editingId
        ? `${API_BASE}/api/vendors/${encodeURIComponent(editingId)}`
        : `${API_BASE}/api/vendors`;
      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save vendor');
      }

      toast.success(editingId ? 'Vendor updated' : 'Vendor added');
      cancelEdit();
      await fetchVendors();
    } catch (err) {
      toast.error(err.message || 'Failed to save vendor');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(vendor) {
    const keyId = vendor._id || vendor.vendorId;
    if (!keyId) {
      toast.error('Missing vendor ID');
      return;
    }

    const labelName = vendor.name || vendor.vendorName || keyId;
    const confirmed = window.confirm(
      `Delete vendor "${labelName}" (${vendor.vendorId || keyId})?`
    );
    if (!confirmed) return;

    setDeletingId(keyId);
    try {
      let res = await fetch(
        `${API_BASE}/api/vendors/${encodeURIComponent(keyId)}`,
        { method: 'DELETE' }
      );

      if (res.status === 404 && vendor.vendorId && vendor.vendorId !== keyId) {
        res = await fetch(
          `${API_BASE}/api/vendors/${encodeURIComponent(vendor.vendorId)}`,
          { method: 'DELETE' }
        );
      }

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          data.message || data.error || `Failed to delete vendor (${res.status})`
        );
      }

      toast.success(`Vendor "${labelName}" deleted`);
      if (editingId === keyId) cancelEdit();
      await fetchVendors();
    } catch (err) {
      toast.error(err.message || 'Failed to delete vendor');
    } finally {
      setDeletingId('');
    }
  }

  const filteredVendors = vendors.filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(v.name || v.vendorName || '').toLowerCase().includes(q) ||
      String(v.vendorId || '').toLowerCase().includes(q) ||
      String(v.phone || '').toLowerCase().includes(q) ||
      String(v.address || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5 sm:space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">
            Vendors
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage supplier profiles, contact details, and order reference IDs
          </p>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search vendor name, ID, phone..."
          className="w-full sm:w-72 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
        />
      </div>

      {/* Add / Edit Vendor Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-semibold text-slate-900 uppercase tracking-wider">
            {editingId ? 'Edit Vendor' : 'Add New Vendor'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vendor Name *
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="e.g. Akash Bhai Factory"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vendor Code / ID
            </label>
            <input
              type="text"
              value={form.vendorId}
              onChange={(e) => handleChange('vendorId', e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Phone
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => handleChange('phone', e.target.value)}
              placeholder="Phone / WhatsApp number"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => handleChange('email', e.target.value)}
              placeholder="vendor@example.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              GST Number
            </label>
            <input
              type="text"
              value={form.gstNumber}
              onChange={(e) =>
                handleChange('gstNumber', e.target.value.toUpperCase())
              }
              placeholder="Optional GSTIN"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Address / City
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => handleChange('address', e.target.value)}
              placeholder="City or delivery address"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              placeholder="Special terms or remarks"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? 'Saving...'
              : editingId
                ? 'Update Vendor'
                : 'Add Vendor'}
          </button>
        </div>
      </form>

      {/* Vendors List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-12 text-center text-sm text-slate-500">
          Loading vendors...
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-12 text-center text-sm text-slate-500">
          No vendors found.
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-3">
            {filteredVendors.map((v) => {
              const keyId = v._id || v.vendorId;
              const isDeleting = deletingId === keyId;
              const displayName = v.name || v.vendorName || 'Unnamed Vendor';

              return (
                <div
                  key={keyId}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {displayName}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {v.vendorId || 'No ID'}
                      </div>
                    </div>
                  </div>

                  {(v.phone || v.email || v.gstNumber) && (
                    <div className="text-xs text-slate-700 space-y-0.5">
                      {v.phone && <div>Phone: {v.phone}</div>}
                      {v.email && <div className="truncate">Email: {v.email}</div>}
                      {v.gstNumber && (
                        <div className="font-mono text-slate-500">
                          GST: {v.gstNumber}
                        </div>
                      )}
                    </div>
                  )}

                  {(v.address || v.notes) && (
                    <div className="text-xs text-slate-600 space-y-0.5">
                      {v.address && <div>{v.address}</div>}
                      {v.notes && <div className="text-slate-500">{v.notes}</div>}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(v)}
                      className="flex-1 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      Edit
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDelete(v)}
                        className="flex-1 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {isDeleting ? 'Deleting...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVendors.map((v) => {
                    const keyId = v._id || v.vendorId;
                    const isDeleting = deletingId === keyId;
                    const displayName = v.name || v.vendorName || 'Unnamed Vendor';

                    return (
                      <tr key={keyId} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {v.vendorId || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {displayName}
                          </div>
                          {v.gstNumber && (
                            <div className="text-xs font-mono text-slate-500">
                              GST: {v.gstNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <div>{v.phone || '—'}</div>
                          {v.email && (
                            <div className="text-xs text-slate-500">
                              {v.email}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          <div>{v.address || '—'}</div>
                          {v.notes && (
                            <div className="text-xs text-slate-500">
                              {v.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => startEdit(v)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                          >
                            Edit
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleDelete(v)}
                              className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md disabled:opacity-50 cursor-pointer"
                            >
                              {isDeleting ? 'Deleting...' : 'Delete'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}