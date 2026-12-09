import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const ORDER_STATUSES = [
  'Received',
  'Under Review',
  'Confirmed',
  'In Process',
  'Dispatched',
  'Completed',
  'Cancelled',
];

const CATEGORY_OPTIONS = ['Foam', 'Mattress', 'Pillow', 'Cover', 'Other'];

const STATUS_STYLES = {
  Received:
    'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  'Under Review':
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  Confirmed:
    'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  'In Process':
    'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900',
  Dispatched:
    'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900',
  Completed:
    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  Cancelled:
    'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-slate-500 dark:focus:ring-slate-800';

const CARD_CLASS =
  'rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

const TABLE_HEAD_CLASS =
  'border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400';

const TABLE_ROW_CLASS =
  'border-b border-slate-100 transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50';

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

function formatCurrency(val) {
  const num = Number(val) || 0;

  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(value) {
  const str =
    value === null || value === undefined ? '' : String(value);

  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

function MetricCard({
  label,
  value,
  description,
  valueClass = 'text-slate-900 dark:text-white',
  loading,
}) {
  return (
    <div className={`${CARD_CLASS} p-4`}>
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </div>

      <div className={`mt-2 text-2xl font-semibold ${valueClass}`}>
        {loading ? '—' : value}
      </div>

      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {description}
      </div>
    </div>
  );
}

export default function Reports() {
  const { authFetch } = useAuth();

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [activeTab, setActiveTab] = useState('vendors');

  const [orders, setOrders] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let ignore = false;

    async function loadVendors() {
      try {
        const res = await authFetch('/api/vendors?limit=500');

        if (!res.ok) return;

        const data = await res.json();

        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.vendors)
            ? data.vendors
            : Array.isArray(data?.items)
              ? data.items
              : [];

        if (!ignore) {
          setVendors(list);
        }
      } catch {
        // Non-blocking filter load
      }
    }

    loadVendors();

    return () => {
      ignore = true;
    };
  }, [authFetch]);

  const fetchReportOrders = useCallback(
    async (signal) => {
      setLoading(true);

      try {
        const params = new URLSearchParams();

        params.set('page', '1');
        params.set('limit', '200');

        if (vendorId) params.set('vendorId', vendorId);
        if (category) params.set('category', category);
        if (status) params.set('status', status);
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);

        const res = await authFetch(
          `/api/orders?${params.toString()}`,
          { signal }
        );

        const data = await res.json();

        if (!res.ok) {
          throw new Error(
            data.message || 'Failed to load report data'
          );
        }

        setOrders(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if (err.name !== 'AbortError') {
          toast.error(
            err.message || 'Failed to load report data'
          );
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [authFetch, vendorId, category, status, fromDate, toDate]
  );

  useEffect(() => {
    const controller = new AbortController();

    fetchReportOrders(controller.signal);

    return () => controller.abort();
  }, [fetchReportOrders]);

  const report = useMemo(() => {
    let activeOrders = 0;
    let cancelledOrders = 0;
    let completedOrders = 0;
    let underReviewOrders = 0;
    let totalOrderedQty = 0;
    let totalSentQty = 0;
    let totalPendingQty = 0;
    let totalOverSentQty = 0;
    let totalValue = 0;

    const byVendor = new Map();
    const byCategory = new Map();
    const itemLines = [];

    for (const order of orders) {
      const st = order.status || 'Received';
      const isCancelled = st === 'Cancelled';

      if (isCancelled) {
        cancelledOrders += 1;
      } else {
        activeOrders += 1;
      }

      if (st === 'Completed') completedOrders += 1;

      const products = Array.isArray(order.products)
        ? order.products
        : [];

      let orderHasOver = st === 'Under Review';
      let orderOrdered = 0;
      let orderSent = 0;
      let orderVal = 0;

      for (const p of products) {
        if (category && (p.category || 'Other') !== category) {
          continue;
        }

        const ordered = Number(p.quantity) || 0;
        const sent = Number(p.dispatchedQty) || 0;
        const lineVal = Number(p.totalPrice) || 0;

        const diff = sent - ordered;
        const overQty =
          ordered > 0 && diff > 0 ? diff : 0;
        const pendingQty =
          ordered > 0 && diff < 0 ? Math.abs(diff) : 0;

        if (overQty > 0) orderHasOver = true;

        if (!isCancelled) {
          orderOrdered += ordered;
          orderSent += sent;
          orderVal += lineVal;

          totalOrderedQty += ordered;
          totalSentQty += sent;
          totalPendingQty += pendingQty;
          totalOverSentQty += overQty;
          totalValue += lineVal;
        }

        const catKey = p.category || 'Uncategorized';

        const catEntry = byCategory.get(catKey) || {
          category: catKey,
          lineCount: 0,
          orderedQty: 0,
          sentQty: 0,
          pendingQty: 0,
          overQty: 0,
          value: 0,
        };

        catEntry.lineCount += 1;

        if (!isCancelled) {
          catEntry.orderedQty += ordered;
          catEntry.sentQty += sent;
          catEntry.pendingQty += pendingQty;
          catEntry.overQty += overQty;
          catEntry.value += lineVal;
        }

        byCategory.set(catKey, catEntry);

        itemLines.push({
          orderId: order.orderId,
          orderDate: order.orderDate,
          vendorId: order.vendorId,
          vendorName: order.vendorName,
          status: st,
          description: p.description || '',
          category: p.category || '',
          size: p.size || '',
          density: p.density || '',
          ordered,
          sent,
          pendingQty,
          overQty,
          unit: p.unit || '',
          rate: p.rate,
          totalPrice: p.totalPrice,
        });
      }

      if (orderHasOver && !isCancelled) {
        underReviewOrders += 1;
      }

      const vKey =
        order.vendorId || order.vendorName || 'UNKNOWN';

      const vEntry = byVendor.get(vKey) || {
        vendorId: order.vendorId || '—',
        vendorName: order.vendorName || 'Unknown Vendor',
        orderCount: 0,
        completedCount: 0,
        flaggedCount: 0,
        orderedQty: 0,
        sentQty: 0,
        value: 0,
      };

      vEntry.orderCount += 1;

      if (st === 'Completed') {
        vEntry.completedCount += 1;
      }

      if (orderHasOver && !isCancelled) {
        vEntry.flaggedCount += 1;
      }

      if (!isCancelled) {
        vEntry.orderedQty += orderOrdered;
        vEntry.sentQty += orderSent;
        vEntry.value += orderVal;
      }

      byVendor.set(vKey, vEntry);
    }

    const vendorRows = Array.from(byVendor.values()).sort(
      (a, b) =>
        b.value - a.value || b.orderCount - a.orderCount
    );

    const categoryRows = Array.from(byCategory.values()).sort(
      (a, b) => b.orderedQty - a.orderedQty
    );

    const fulfillmentRate =
      totalOrderedQty > 0
        ? Math.min(
            100,
            Math.round(
              (totalSentQty / totalOrderedQty) * 100
            )
          )
        : 0;

    return {
      activeOrders,
      cancelledOrders,
      completedOrders,
      underReviewOrders,
      totalOrderedQty,
      totalSentQty,
      totalPendingQty,
      totalOverSentQty,
      totalValue,
      fulfillmentRate,
      vendorRows,
      categoryRows,
      itemLines,
    };
  }, [orders, category]);

  function resetFilters() {
    setFromDate('');
    setToDate('');
    setVendorId('');
    setCategory('');
    setStatus('');
  }

  function handleExportCsv() {
    if (report.itemLines.length === 0) {
      toast.info(
        'No order lines to export for the current filters'
      );
      return;
    }

    const headers = [
      'Order ID',
      'Order Date',
      'Vendor ID',
      'Vendor Name',
      'Order Status',
      'Product Description',
      'Category',
      'Size',
      'Density',
      'Ordered Qty',
      'Dispatched Qty',
      'Pending Qty',
      'Over-Sent Qty',
      'Unit',
      'Rate',
      'Total Price',
    ];

    const rows = report.itemLines.map((line) => [
      line.orderId,
      formatDate(line.orderDate),
      line.vendorId,
      line.vendorName,
      line.status,
      line.description,
      line.category,
      line.size,
      line.density,
      line.ordered,
      line.sent,
      line.pendingQty,
      line.overQty,
      line.unit,
      line.rate ?? '',
      line.totalPrice ?? '',
    ]);

    const csvContent = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) =>
        r.map(escapeCsvCell).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);

    link.href = url;
    link.download = `oms-report-${stamp}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(
      `Exported ${report.itemLines.length} line item(s) to CSV`
    );
  }

  const tabs = [
    {
      id: 'vendors',
      label: `Vendor Summary (${report.vendorRows.length})`,
    },
    {
      id: 'categories',
      label: `Category Summary (${report.categoryRows.length})`,
    },
    {
      id: 'items',
      label: `Line-Item Ledger (${report.itemLines.length})`,
    },
  ];

  const hasFilters =
    fromDate || toDate || vendorId || category || status;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 text-slate-900 dark:text-slate-100 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Reports
          </h1>

          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Vendor performance, category dispatch summary, and
            item-level reconciliation
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={
            loading || report.itemLines.length === 0
          }
          className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          Export CSV ({report.itemLines.length} rows)
        </button>
      </div>

      {/* Filters */}
      <div className={`${CARD_CLASS} space-y-4 p-4`}>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Report Filters
          </h2>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="cursor-pointer text-xs font-semibold text-slate-600 hover:text-slate-950 hover:underline dark:text-slate-400 dark:hover:text-white"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              From Date
            </label>

            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              To Date
            </label>

            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Vendor
            </label>

            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">All Vendors</option>

              {vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.name} ({v.vendorId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Category
            </label>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">All Categories</option>

              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Status
            </label>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">All Statuses</option>

              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Billed Value"
          value={formatCurrency(report.totalValue)}
          description={`${report.activeOrders} active order${report.activeOrders === 1 ? '' : 's'}${report.cancelledOrders > 0 ? ` · ${report.cancelledOrders} cancelled` : ''}`}
          loading={loading}
        />

        <MetricCard
          label="Fulfillment Rate"
          value={`${report.fulfillmentRate}%`}
          description={`Sent ${report.totalSentQty} / ${report.totalOrderedQty} ordered units`}
          valueClass="text-emerald-700 dark:text-emerald-400"
          loading={loading}
        />

        <MetricCard
          label="Pending Dispatch Units"
          value={report.totalPendingQty}
          description={`${report.completedOrders} completed order${report.completedOrders === 1 ? '' : 's'}`}
          valueClass="text-indigo-700 dark:text-indigo-400"
          loading={loading}
        />

        <MetricCard
          label="Over-Sent / Under Review"
          value={`${report.totalOverSentQty} units`}
          description={`Across ${report.underReviewOrders} flagged order${report.underReviewOrders === 1 ? '' : 's'}`}
          valueClass={
            report.underReviewOrders > 0 ||
            report.totalOverSentQty > 0
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }
          loading={loading}
        />
      </div>

      {/* Report Tables */}
      <div className={`${CARD_CLASS} overflow-hidden`}>
        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-3 pt-3 dark:border-slate-800 dark:bg-slate-950/70 sm:px-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`cursor-pointer rounded-t-lg border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'border-slate-900 bg-white text-slate-900 dark:border-white dark:bg-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
            <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900 dark:border-slate-700 dark:border-t-white" />
            Generating report...
          </div>
        ) : activeTab === 'vendors' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className={TABLE_HEAD_CLASS}>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Completed</th>
                  <th className="px-4 py-3 text-right">Flagged</th>
                  <th className="px-4 py-3 text-right">Ordered Qty</th>
                  <th className="px-4 py-3 text-right">Sent Qty</th>
                  <th className="px-4 py-3 text-right">Total Value</th>
                </tr>
              </thead>

              <tbody>
                {report.vendorRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-slate-500 dark:text-slate-400"
                    >
                      No vendor records for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.vendorRows.map((row) => (
                    <tr
                      key={row.vendorId + row.vendorName}
                      className={TABLE_ROW_CLASS}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {row.vendorName}
                        </div>

                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {row.vendorId}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {row.orderCount}
                      </td>

                      <td className="px-4 py-3 text-right font-medium text-emerald-700 dark:text-emerald-400">
                        {row.completedCount}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {row.flaggedCount > 0 ? (
                          <span className="rounded-md bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                            {row.flaggedCount}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">
                            0
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {row.orderedQty}
                      </td>

                      <td className="px-4 py-3 text-right font-medium text-slate-900 dark:text-white">
                        {row.sentQty}
                      </td>

                      <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(row.value)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'categories' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className={TABLE_HEAD_CLASS}>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Line Items</th>
                  <th className="px-4 py-3 text-right">Ordered Qty</th>
                  <th className="px-4 py-3 text-right">Sent Qty</th>
                  <th className="px-4 py-3 text-right">Pending Qty</th>
                  <th className="px-4 py-3 text-right">Over-Sent Qty</th>
                  <th className="px-4 py-3 text-right">Total Value</th>
                </tr>
              </thead>

              <tbody>
                {report.categoryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-slate-500 dark:text-slate-400"
                    >
                      No category data for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.categoryRows.map((row) => (
                    <tr
                      key={row.category}
                      className={TABLE_ROW_CLASS}
                    >
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {row.category}
                      </td>

                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {row.lineCount}
                      </td>

                      <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                        {row.orderedQty}
                      </td>

                      <td className="px-4 py-3 text-right font-medium text-slate-900 dark:text-white">
                        {row.sentQty}
                      </td>

                      <td className="px-4 py-3 text-right text-indigo-700 dark:text-indigo-400">
                        {row.pendingQty}
                      </td>

                      <td className="px-4 py-3 text-right">
                        {row.overQty > 0 ? (
                          <span className="rounded-md bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                            +{row.overQty}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">
                            0
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(row.value)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className={TABLE_HEAD_CLASS}>
                  <th className="px-3 py-3">Order ID</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Vendor</th>
                  <th className="px-3 py-3">Item</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3 text-right">Ordered</th>
                  <th className="px-3 py-3 text-right">Sent</th>
                  <th className="px-3 py-3 text-right">Variance</th>
                  <th className="px-3 py-3 text-right">Value</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>

              <tbody>
                {report.itemLines.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No line items for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.itemLines.map((line, idx) => (
                    <tr
                      key={`${line.orderId}-${idx}`}
                      className={
                        line.overQty > 0
                          ? 'border-b border-rose-100 bg-rose-50/70 dark:border-rose-950 dark:bg-rose-950/20'
                          : TABLE_ROW_CLASS
                      }
                    >
                      <td className="whitespace-nowrap px-3 py-3 font-mono font-medium text-slate-900 dark:text-white">
                        {line.orderId}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-400">
                        {formatDate(line.orderDate)}
                      </td>

                      <td className="px-3 py-3 text-slate-800 dark:text-slate-300">
                        {line.vendorName}
                      </td>

                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {line.description}
                        </div>

                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {[line.size, line.density]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                        {line.category || '—'}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right text-slate-700 dark:text-slate-300">
                        {line.ordered} {line.unit}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-slate-900 dark:text-white">
                        {line.sent} {line.unit}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        {line.overQty > 0 ? (
                          <span className="font-semibold text-rose-700 dark:text-rose-400">
                            +{line.overQty}
                          </span>
                        ) : line.pendingQty > 0 ? (
                          <span className="text-indigo-700 dark:text-indigo-400">
                            -{line.pendingQty}
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            0
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-slate-900 dark:text-white">
                        {formatCurrency(line.totalPrice)}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-medium ${
                            STATUS_STYLES[line.status] ||
                            STATUS_STYLES.Received
                          }`}
                        >
                          {line.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Showing {report.itemLines.length} line item(s)
        </span>

        <span>
          Report values exclude cancelled orders.
        </span>
      </div>
    </div>
  );
}