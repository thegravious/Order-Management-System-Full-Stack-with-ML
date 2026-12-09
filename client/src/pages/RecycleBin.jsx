
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-toastify';
import {
  Search,
  RefreshCw,
  RotateCcw,
  Trash2,
  Recycle,
  Loader2,
  PackageX,
} from 'lucide-react';

export default function RecycleBin() {
  const { authFetch, isAdmin } = useAuth();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        view: 'recycle-bin',
        page: '1',
        limit: '100',
        search: search.trim(),
      });

      // Same orders endpoint used by AllOrders.jsx.
      const response = await authFetch(`/api/orders?${params.toString()}`);

      if (!response.ok) {
        throw new Error('Unable to fetch deleted orders');
      }

      const data = await response.json();

      // Same response structure used by AllOrders.
      setOrders(Array.isArray(data.items) ? data.items : []);
    } catch (error) {
      console.error('Recycle Bin error:', error);
      toast.error(error.message || 'Failed to load deleted orders');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [authFetch, search]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  async function handleRestore(order) {
    const id = order._id || order.orderId;

    if (!id || processingId) return;

    try {
      setProcessingId(id);

      const response = await authFetch(
        `/api/orders/${encodeURIComponent(id)}/restore`,
        { method: 'POST' }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Could not restore order');
      }

      toast.success(`Order ${order.orderId || id} restored successfully`);
      await fetchOrders();
    } catch (error) {
      console.error('Restore error:', error);
      toast.error(error.message || 'Failed to restore order');
    } finally {
      setProcessingId(null);
    }
  }

  async function handlePermanentDelete() {
    if (!confirmDelete || processingId) return;

    const order = confirmDelete;
    const id = order._id || order.orderId;

    if (!id) return;

    try {
      setProcessingId(id);

      const response = await authFetch(
        `/api/orders/${encodeURIComponent(id)}/permanent`,
        { method: 'DELETE' }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Could not permanently delete order');
      }

      toast.success(`Order ${order.orderId || id} permanently deleted`);
      setConfirmDelete(null);
      await fetchOrders();
    } catch (error) {
      console.error('Permanent delete error:', error);
      toast.error(error.message || 'Failed to permanently delete order');
    } finally {
      setProcessingId(null);
    }
  }

  function getVendorName(order) {
    return (
      order.vendorName ||
      order.vendor?.name ||
      order.vendor?.vendorName ||
      '—'
    );
  }

  function getProductCount(order) {
    return Array.isArray(order.products) ? order.products.length : 0;
  }

  function getOrderDate(order) {
    const date = order.orderDate || order.createdAt;

    if (!date) return '—';

    return new Date(date).toLocaleDateString('en-IN');
  }

  if (!isAdmin) {
    return (
      <div className="p-6 text-center text-red-600 dark:text-red-400">
        You do not have permission to access the Recycle Bin.
      </div>
    );
  }

  return (
    <div className="min-h-full space-y-6 bg-slate-50 p-4 text-slate-900 transition-colors dark:bg-slate-950 dark:text-white sm:p-6">

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-3">
            <Recycle className="h-7 w-7 text-slate-700 dark:text-slate-300" />

            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Recycle Bin
            </h1>
          </div>

          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Restore deleted orders or permanently remove them.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchOrders}
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Search and count */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />

          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search order..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-slate-500"
          />
        </div>

        <div className="text-sm text-slate-500 dark:text-slate-400">
          {orders.length} deleted order(s)
        </div>
      </div>

      {/* Orders */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading deleted orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <PackageX className="mb-3 h-12 w-12 text-slate-300 dark:text-slate-700" />

            <h3 className="font-semibold text-slate-700 dark:text-slate-200">
              No deleted orders found
            </h3>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Deleted orders will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left text-sm">
              <thead className="bg-slate-100 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-4">Order ID</th>
                  <th className="px-5 py-4">Vendor</th>
                  <th className="px-5 py-4">Order Date</th>
                  <th className="px-5 py-4">Products</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orders.map((order) => {
                  const id = order._id || order.orderId;
                  const busy = processingId === id;

                  return (
                    <tr
                      key={id}
                      className="transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <td className="px-5 py-4 font-semibold text-slate-800 dark:text-slate-100">
                        {order.orderId || id}
                      </td>

                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {getVendorName(order)}
                      </td>

                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {getOrderDate(order)}
                      </td>

                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {getProductCount(order)}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {order.status || '—'}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestore(order)}
                            disabled={busy}
                            title="Restore order"
                            className="flex items-center gap-1.5 rounded-lg border border-green-200 px-3 py-2 text-xs font-medium text-green-700 transition hover:bg-green-50 disabled:opacity-50 dark:border-green-900 dark:text-green-400 dark:hover:bg-green-950"
                          >
                            <RotateCcw className="h-4 w-4" />
                            Restore
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDelete(order)}
                            disabled={busy}
                            title="Permanently delete"
                            className="rounded-lg border border-red-200 p-2 text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Permanent delete confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-4 flex items-center gap-3">
              <div className="rounded-full bg-red-100 p-3 dark:bg-red-950">
                <Trash2 className="h-6 w-6 text-red-600 dark:text-red-400" />
              </div>

              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Permanently delete?
              </h2>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to permanently delete order{' '}
              <strong className="text-slate-900 dark:text-white">
                {confirmDelete.orderId || confirmDelete._id}
              </strong>
              ? This action cannot be undone.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={processingId !== null}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handlePermanentDelete}
                disabled={processingId !== null}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {processingId !== null && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
