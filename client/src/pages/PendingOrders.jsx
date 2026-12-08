
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const API_BASE = import.meta.env.VITE_API_URL || '';

export default function PendingOrder() {
  const { token } = useAuth();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('Pending');

  const getHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }), [token]);

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);

      const response = await fetch(`${API_BASE}/api/orders`, {
        headers: getHeaders(),
      });

      if (!response.ok) {
        throw new Error('Unable to fetch orders');
      }

      const result = await response.json();

      const data = Array.isArray(result)
        ? result
        : result.orders || result.data || [];

      setOrders(data);
    } catch (error) {
      console.error('Pending orders error:', error);
      toast.error(error.message || 'Failed to load pending orders');
    } finally {
      setLoading(false);
    }
  }, [getHeaders]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const getItems = (order) => {
    if (Array.isArray(order.items)) return order.items;
    if (Array.isArray(order.products)) return order.products;
    return [];
  };

  const getQuantity = (item, fields) => {
    for (const field of fields) {
      const value = Number(item[field]);
      if (Number.isFinite(value)) return value;
    }
    return 0;
  };

  const getPending = (item) => {
    const ordered = getQuantity(item, [
      'orderedQty',
      'orderedQuantity',
      'quantity',
      'qty',
    ]);

    const dispatched = getQuantity(item, [
      'dispatchedQty',
      'dispatchedQuantity',
      'deliveredQty',
    ]);

    return Math.max(0, ordered - dispatched);
  };

  const pendingOrders = useMemo(() => {
    return orders
      .map((order) => {
        const items = getItems(order);

        const pendingItems = items
          .map((item) => ({
            ...item,
            pendingQty: getPending(item),
          }))
          .filter((item) => item.pendingQty > 0);

        return {
          ...order,
          pendingItems,
          totalPending: pendingItems.reduce(
            (sum, item) => sum + item.pendingQty,
            0
          ),
        };
      })
      .filter((order) => order.pendingItems.length > 0);
  }, [orders]);

  const vendors = useMemo(() => {
    return [...new Set(
      pendingOrders.map((order) =>
        order.vendor?.name ||
        order.vendorName ||
        order.vendor ||
        'Unknown Vendor'
      )
    )];
  }, [pendingOrders]);

  const categories = useMemo(() => {
    return [...new Set(
      pendingOrders.flatMap((order) =>
        order.pendingItems.map((item) =>
          item.category || item.materialType || item.type || 'Other'
        )
      )
    )];
  }, [pendingOrders]);

  const filteredOrders = useMemo(() => {
    return pendingOrders.filter((order) => {
      const vendor =
        order.vendor?.name ||
        order.vendorName ||
        order.vendor ||
        'Unknown Vendor';

      const orderNumber =
        order.orderNumber ||
        order.orderId ||
        order._id ||
        '';

      const matchesSearch =
        !search ||
        `${orderNumber} ${vendor}`.toLowerCase().includes(search.toLowerCase()) ||
        order.pendingItems.some((item) =>
          `${item.productDescription || ''} ${item.description || ''}`
            .toLowerCase()
            .includes(search.toLowerCase())
        );

      const matchesVendor =
        !vendorFilter || vendor === vendorFilter;

      const matchesCategory =
        !categoryFilter ||
        order.pendingItems.some((item) =>
          (item.category || item.materialType || item.type || 'Other') === categoryFilter
        );

      const matchesStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Pending' && order.pendingItems.length > 0);

      return matchesSearch &&
        matchesVendor &&
        matchesCategory &&
        matchesStatus;
    });
  }, [
    pendingOrders,
    search,
    vendorFilter,
    categoryFilter,
    statusFilter,
  ]);

  const summary = useMemo(() => ({
    orders: pendingOrders.length,
    products: pendingOrders.reduce(
      (sum, order) => sum + order.pendingItems.length,
      0
    ),
    quantity: pendingOrders.reduce(
      (sum, order) => sum + order.totalPending,
      0
    ),
  }), [pendingOrders]);

  const formatDate = (date) => {
    if (!date) return '-';

    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#090909] text-gray-900 dark:text-white p-4 md:p-6">
      <div className="max-w-[1600px] mx-auto space-y-6">

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
              Pending Orders
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Track outstanding quantities across all orders.
            </p>
          </div>

          <button
            onClick={fetchOrders}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 text-sm font-medium disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : '↻ Refresh'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SummaryCard
            title="Pending Orders"
            value={summary.orders}
            description="Orders with outstanding items"
          />
          <SummaryCard
            title="Pending Products"
            value={summary.products}
            description="Product lines awaiting dispatch"
          />
          <SummaryCard
            title="Pending Quantity"
            value={summary.quantity}
            description="Total outstanding units"
          />
        </div>

        <div className="bg-white dark:bg-[#141414] border border-gray-200 dark:border-white/10 rounded-2xl p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">

            <input
              type="text"
              placeholder="Search order, vendor or product..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#090909] border border-gray-200 dark:border-white/10 outline-none focus:border-blue-500 text-sm"
            />

            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#090909] border border-gray-200 dark:border-white/10 outline-none text-sm"
            >
              <option value="">All Vendors</option>
              {vendors.map((vendor) => (
                <option key={vendor} value={vendor}>{vendor}</option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#090909] border border-gray-200 dark:border-white/10 outline-none text-sm"
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#090909] border border-gray-200 dark:border-white/10 outline-none text-sm"
            >
              <option value="Pending">Pending Only</option>
              <option value="All">All</option>
            </select>

          </div>
        </div>

        <div className="bg-white dark:bg-[#141414] border border-gray-200 dark:border-white/10 rounded-2xl overflow-hidden">

          <div className="p-4 border-b border-gray-200 dark:border-white/10 flex justify-between items-center">
            <h2 className="font-semibold">Outstanding Items</h2>
            <span className="text-xs text-gray-500">
              {filteredOrders.length} orders
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-gray-500">
              Loading pending orders...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-4xl mb-3">✓</div>
              <h3 className="font-semibold">No pending orders found</h3>
              <p className="text-sm text-gray-500 mt-1">
                There are no outstanding items matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 dark:bg-[#1b1b1b] text-gray-500 dark:text-gray-400">
                  <tr>
                    <th className="px-4 py-4 font-medium">Order ID</th>
                    <th className="px-4 py-4 font-medium">Date</th>
                    <th className="px-4 py-4 font-medium">Vendor</th>
                    <th className="px-4 py-4 font-medium">Product</th>
                    <th className="px-4 py-4 font-medium">Dimensions</th>
                    <th className="px-4 py-4 font-medium">Ordered</th>
                    <th className="px-4 py-4 font-medium">Dispatched</th>
                    <th className="px-4 py-4 font-medium">Pending</th>
                    <th className="px-4 py-4 font-medium">Unit</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                  {filteredOrders.map((order) =>
                    order.pendingItems.map((item, index) => (
                      <tr
                        key={`${order._id}-${item._id || index}`}
                        className="hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                      >
                        <td className="px-4 py-4 font-medium whitespace-nowrap">
                          {order.orderNumber || order.orderId || order._id?.slice(-8) || '-'}
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap text-gray-500">
                          {formatDate(order.orderDate || order.date || order.createdAt)}
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap">
                          {order.vendor?.name || order.vendorName || order.vendor || '-'}
                        </td>

                        <td className="px-4 py-4 min-w-[200px]">
                          {item.productDescription || item.description || item.name || '-'}
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap">
                          {item.dimensions || item.size || '-'}
                        </td>

                        <td className="px-4 py-4">
                          {getQuantity(item, ['orderedQty', 'orderedQuantity', 'quantity', 'qty'])}
                        </td>

                        <td className="px-4 py-4">
                          {getQuantity(item, ['dispatchedQty', 'dispatchedQuantity', 'deliveredQty'])}
                        </td>

                        <td className="px-4 py-4">
                          <span className="inline-flex px-2.5 py-1 rounded-lg bg-orange-100 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 font-semibold">
                            {item.pendingQty}
                          </span>
                        </td>

                        <td className="px-4 py-4 text-gray-500">
                          {item.unit || item.quantityUnit || item.productUnit || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

function SummaryCard({ title, value, description }) {
  return (
    <div className="bg-white dark:bg-[#141414] border border-gray-200 dark:border-white/10 rounded-2xl p-5">
      <p className="text-sm text-gray-500 dark:text-gray-400">{title}</p>
      <p className="text-3xl font-bold mt-2 tabular-nums">{value}</p>
      <p className="text-xs text-gray-400 mt-2">{description}</p>
    </div>
  );
}
