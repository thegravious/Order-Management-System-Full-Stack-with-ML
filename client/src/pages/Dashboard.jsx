import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

const API_BASE = import.meta.env.VITE_API_URL || '';

const STATUS_STYLES = {
  Received: 'bg-slate-100 text-slate-800 border-slate-200',
  'Under Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-blue-50 text-blue-800 border-blue-200',
  'In Process': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Dispatched: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
};

const ALL_STATUSES = [
  'Received',
  'Under Review',
  'Confirmed',
  'In Process',
  'Dispatched',
  'Completed',
  'Cancelled',
];

async function parseJsonSafe(res) {
  if (!res) return {};
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function formatDate(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return String(dateVal);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCurrency(val) {
  const num = Number(val) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function isOrderFlagged(order) {
  if (!order) return false;
  if (order.status === 'Under Review') return true;
  const products = Array.isArray(order.products) ? order.products : [];
  return products.some((p) => {
    const ordered = Number(p.quantity);
    const sent = Number(p.dispatchedQty);
    return (
      Number.isFinite(ordered) &&
      ordered > 0 &&
      Number.isFinite(sent) &&
      sent > ordered
    );
  });
}

export default function Dashboard() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [totalOrdersCount, setTotalOrdersCount] = useState(0);
  const [vendorsCount, setVendorsCount] = useState(0);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);
    try {
      const [ordersRes, vendorsRes, activityRes] = await Promise.all([
        fetch(`${API_BASE}/api/orders?page=1&limit=200`, { signal }),
        fetch(`${API_BASE}/api/vendors?limit=500`, { signal }).catch(() => null),
        fetch(`${API_BASE}/api/activity?limit=8`, { signal }).catch(() => null),
      ]);

      const ordersData = await parseJsonSafe(ordersRes);
      if (!ordersRes.ok) {
        throw new Error(ordersData.message || 'Failed to load dashboard orders');
      }

      const items = Array.isArray(ordersData?.items)
        ? ordersData.items
        : Array.isArray(ordersData?.orders)
        ? ordersData.orders
        : Array.isArray(ordersData)
        ? ordersData
        : [];
      setOrders(items);
      setTotalOrdersCount(Number(ordersData?.total) || items.length);

      if (vendorsRes && vendorsRes.ok) {
        const vendorsData = await parseJsonSafe(vendorsRes);
        const vendorList = Array.isArray(vendorsData)
          ? vendorsData
          : Array.isArray(vendorsData?.vendors)
          ? vendorsData.vendors
          : Array.isArray(vendorsData?.items)
          ? vendorsData.items
          : [];
        setVendorsCount(
          vendorList.filter((v) => v.status === 'Active').length ||
            vendorList.length
        );
      }

      if (activityRes && activityRes.ok) {
        const actData = await parseJsonSafe(activityRes);
        const list = Array.isArray(actData)
          ? actData
          : Array.isArray(actData?.activities)
          ? actData.activities
          : Array.isArray(actData?.items)
          ? actData.items
          : [];
        setActivities(list.slice(0, 8));
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        toast.error(err?.message || 'Failed to load dashboard');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    const pendingStatuses = new Set([
      'Received',
      'Under Review',
      'Confirmed',
      'In Process',
    ]);

    let pendingCount = 0;
    let completedCount = 0;
    let dispatchedCount = 0;
    let totalValue = 0;
    let totalOrderedQty = 0;
    let totalSentQty = 0;

    const statusCounts = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0]));
    const flagged = [];
    const vendorMap = new Map();

    for (const o of orders) {
      const st = o.status || 'Received';
      if (statusCounts[st] !== undefined) statusCounts[st] += 1;
      if (pendingStatuses.has(st)) pendingCount += 1;
      if (st === 'Completed') completedCount += 1;
      if (st === 'Dispatched') dispatchedCount += 1;
      if (st !== 'Cancelled') {
        totalValue += Number(o.orderValue) || 0;
      }

      totalOrderedQty += Number(o.totalQuantity) || 0;
      totalSentQty += Number(o.totalDispatchedQuantity) || 0;

      if (isOrderFlagged(o)) {
        flagged.push(o);
      }

      const vKey = o.vendorId || o.vendorName || 'UNKNOWN';
      const existing = vendorMap.get(vKey) || {
        vendorId: o.vendorId,
        vendorName: o.vendorName || o.vendorId,
        orderCount: 0,
        value: 0,
      };
      existing.orderCount += 1;
      if (st !== 'Cancelled') {
        existing.value += Number(o.orderValue) || 0;
      }
      vendorMap.set(vKey, existing);
    }

    const topVendors = Array.from(vendorMap.values())
      .sort((a, b) => b.orderCount - a.orderCount)
      .slice(0, 5);

    const dispatchPct =
      totalOrderedQty > 0
        ? Math.min(100, Math.round((totalSentQty / totalOrderedQty) * 100))
        : 0;

    return {
      pendingCount,
      completedCount,
      dispatchedCount,
      totalValue,
      totalOrderedQty,
      totalSentQty,
      dispatchPct,
      statusCounts,
      flagged,
      topVendors,
    };
  }, [orders]);

  const recentOrders = useMemo(() => orders.slice(0, 8), [orders]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 sm:space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">
            Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Live order, dispatch, and admin review overview
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/pending')}
            className="px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition cursor-pointer"
          >
            Pending Orders
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition cursor-pointer"
          >
            All Orders
          </button>
          <button
            type="button"
            onClick={() => navigate('/new-order')}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition cursor-pointer"
          >
            + New Order
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div
          onClick={() => navigate('/orders')}
          className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs hover:border-slate-300 cursor-pointer transition"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Active Orders
          </div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5">
            {loading ? '—' : totalOrdersCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {vendorsCount} active vendor{vendorsCount === 1 ? '' : 's'}
          </div>
        </div>

        <div
          onClick={() => navigate('/pending')}
          className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs hover:border-slate-300 cursor-pointer transition"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Pending Fulfillment
          </div>
          <div className="text-2xl font-semibold text-indigo-700 mt-1.5">
            {loading ? '—' : metrics.pendingCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.dispatchedCount} dispatched · {metrics.completedCount}{' '}
            completed
          </div>
        </div>

        <div
          onClick={() => navigate('/orders')}
          className={`border rounded-xl p-4 shadow-2xs cursor-pointer transition ${
            metrics.flagged.length > 0
              ? 'bg-rose-50/70 border-rose-200 hover:border-rose-300'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Flagged / Under Review
          </div>
          <div
            className={`text-2xl font-semibold mt-1.5 ${
              metrics.flagged.length > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {loading ? '—' : metrics.flagged.length}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            {metrics.flagged.length > 0
              ? 'Over-sent items awaiting admin review'
              : 'No over-delivery flags'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Order Value & Dispatch
          </div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5">
            {loading ? '—' : formatCurrency(metrics.totalValue)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Sent {metrics.totalSentQty} / {metrics.totalOrderedQty} units (
            {metrics.dispatchPct}%)
          </div>
        </div>
      </div>

      {!loading && metrics.flagged.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-rose-900">
                Admin Review Required ({metrics.flagged.length})
              </h2>
              <p className="text-xs text-rose-700">
                These orders have sent quantities exceeding ordered quantities
                or are marked Under Review.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
            >
              Review in All Orders
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {metrics.flagged.slice(0, 6).map((o) => (
              <div
                key={o._id || o.orderId}
                onClick={() => navigate('/orders')}
                className="bg-white border border-rose-200 rounded-lg p-3 flex items-center justify-between gap-2 hover:bg-rose-50/40 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                    {o.orderId}
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {o.vendorName} · {formatDate(o.orderDate)}
                  </div>
                </div>
                <span className="shrink-0 px-2 py-0.5 text-[11px] font-semibold bg-rose-100 text-rose-800 rounded">
                  Under Review
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Orders by Status
          </h2>
          <div className="space-y-2.5">
            {ALL_STATUSES.map((st) => {
              const count = metrics.statusCounts[st] || 0;
              const pct =
                orders.length > 0 ? Math.round((count / orders.length) * 100) : 0;
              return (
                <div key={st} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{st}</span>
                    <span className="text-slate-500">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Top Vendors
            </h2>
            <button
              type="button"
              onClick={() => navigate('/vendors')}
              className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>

          {metrics.topVendors.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No vendor order data yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topVendors.map((v) => (
                <div
                  key={v.vendorId || v.vendorName}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {v.vendorName}
                    </div>
                    <div className="text-slate-500 truncate">
                      {v.vendorId} · {v.orderCount} order
                      {v.orderCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="shrink-0 font-semibold text-slate-800">
                    {formatCurrency(v.value)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => navigate('/activity')}
              className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
            >
              View all →
            </button>
          </div>

          {activities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No recent activity logged.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activities.map((act, idx) => (
                <div
                  key={act._id || act.id || idx}
                  className="py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 truncate">
                      {act.title}
                    </span>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {formatTimestamp(act.createdAt)}
                    </span>
                  </div>
                  {act.details ? (
                    <div className="text-slate-500 truncate">{act.details}</div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Orders
          </h2>
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
          >
            Open All Orders →
          </button>
        </div>

        {/* Mobile Recent Orders (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Loading recent orders...
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No orders yet. Tap <strong>+ New Order</strong> to create one.
            </div>
          ) : (
            recentOrders.map((order) => (
              <div
                key={order._id || order.orderId}
                onClick={() => navigate('/orders')}
                className="p-3.5 space-y-1.5 active:bg-slate-50 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {order.orderId}
                  </span>
                  <span
                    className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                      STATUS_STYLES[order.status] ||
                      'bg-slate-100 text-slate-800 border-slate-200'
                    }`}
                  >
                    {order.status || 'Received'}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-800 truncate">
                  {order.vendorName} · {formatDate(order.orderDate)}
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Sent <strong>{order.totalDispatchedQuantity ?? 0}</strong> /{' '}
                    {order.totalQuantity ?? '—'}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrency(order.orderValue)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Recent Orders (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4">Order ID</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Vendor</th>
                <th className="py-2.5 px-4">Sent / Ordered</th>
                <th className="py-2.5 px-4 text-right">Value</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Loading recent orders...
                  </td>
                </tr>
              ) : recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No orders yet. Click <strong>+ New Order</strong> to create
                    one.
                  </td>
                </tr>
              ) : (
                recentOrders.map((order) => (
                  <tr
                    key={order._id || order.orderId}
                    onClick={() => navigate('/orders')}
                    className="hover:bg-slate-50 cursor-pointer transition"
                  >
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {order.orderId}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {formatDate(order.orderDate)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900">
                      {order.vendorName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      <strong>{order.totalDispatchedQuantity ?? 0}</strong> /{' '}
                      {order.totalQuantity ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(order.orderValue)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                          STATUS_STYLES[order.status] ||
                          'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        {order.status || 'Received'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}