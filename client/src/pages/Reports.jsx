import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

const API_BASE = import.meta.env.VITE_API_URL || '';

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
  Received: 'bg-slate-100 text-slate-800 border-slate-200',
  'Under Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-blue-50 text-blue-800 border-blue-200',
  'In Process': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Dispatched: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
};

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
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function Reports() {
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
        const res = await fetch(`${API_BASE}/api/vendors`);
        if (!res.ok) return;
        const data = await res.json();
        if (!ignore && Array.isArray(data)) setVendors(data);
      } catch {
        // Non-blocking filter load
      }
    }
    loadVendors();
    return () => {
      ignore = true;
    };
  }, []);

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

        const res = await fetch(`${API_BASE}/api/orders?${params.toString()}`, {
          signal,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.message || 'Failed to load report data');
        }
        setOrders(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if (err.name !== 'AbortError') {
          toast.error(err.message || 'Failed to load report data');
        }
      } finally {
        setLoading(false);
      }
    },
    [vendorId, category, status, fromDate, toDate]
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

      const products = Array.isArray(order.products) ? order.products : [];
      let orderHasOver = st === 'Under Review';
      let orderOrdered = 0;
      let orderSent = 0;
      let orderVal = 0;

      for (const p of products) {
        if (category && (p.category || 'Other') !== category) continue;

        const ordered = Number(p.quantity) || 0;
        const sent = Number(p.dispatchedQty) || 0;
        const lineVal = Number(p.totalPrice) || 0;
        const diff = sent - ordered;
        const overQty = ordered > 0 && diff > 0 ? diff : 0;
        const pendingQty = ordered > 0 && diff < 0 ? Math.abs(diff) : 0;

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

      const vKey = order.vendorId || order.vendorName || 'UNKNOWN';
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
      if (st === 'Completed') vEntry.completedCount += 1;
      if (orderHasOver && !isCancelled) vEntry.flaggedCount += 1;
      if (!isCancelled) {
        vEntry.orderedQty += orderOrdered;
        vEntry.sentQty += orderSent;
        vEntry.value += orderVal;
      }
      byVendor.set(vKey, vEntry);
    }

    const vendorRows = Array.from(byVendor.values()).sort(
      (a, b) => b.value - a.value || b.orderCount - a.orderCount
    );
    const categoryRows = Array.from(byCategory.values()).sort(
      (a, b) => b.orderedQty - a.orderedQty
    );

    const fulfillmentRate =
      totalOrderedQty > 0
        ? Math.min(100, Math.round((totalSentQty / totalOrderedQty) * 100))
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
      toast.info('No order lines to export for the current filters');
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
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `oms-report-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${report.itemLines.length} line item(s) to CSV`);
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Vendor performance, category dispatch summary, and item-level reconciliation
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={loading || report.itemLines.length === 0}
          className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 cursor-pointer"
        >
          Export CSV ({report.itemLines.length} rows)
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Vendor
            </label>
            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
            <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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

        {(fromDate || toDate || vendorId || category || status) && (
          <div className="flex justify-end text-xs">
            <button
              type="button"
              onClick={resetFilters}
              className="text-slate-700 font-medium hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Billed Value
          </div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5">
            {loading ? '—' : formatCurrency(report.totalValue)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {report.activeOrders} active order{report.activeOrders === 1 ? '' : 's'}
            {report.cancelledOrders > 0 ? ` · ${report.cancelledOrders} cancelled` : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Fulfillment Rate
          </div>
          <div className="text-2xl font-semibold text-emerald-700 mt-1.5">
            {loading ? '—' : `${report.fulfillmentRate}%`}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Sent {report.totalSentQty} / {report.totalOrderedQty} ordered units
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Pending Dispatch Units
          </div>
          <div className="text-2xl font-semibold text-indigo-700 mt-1.5">
            {loading ? '—' : report.totalPendingQty}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {report.completedOrders} completed order{report.completedOrders === 1 ? '' : 's'}
          </div>
        </div>

        <div
          className={`border rounded-xl p-4 shadow-2xs ${
            report.underReviewOrders > 0 || report.totalOverSentQty > 0
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Over-Sent / Under Review
          </div>
          <div
            className={`text-2xl font-semibold mt-1.5 ${
              report.underReviewOrders > 0 || report.totalOverSentQty > 0
                ? 'text-rose-700'
                : 'text-slate-900'
            }`}
          >
            {loading ? '—' : `${report.totalOverSentQty} units`}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Across {report.underReviewOrders} flagged order
            {report.underReviewOrders === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-slate-50/70">
          {[
            { id: 'vendors', label: `Vendor Summary (${report.vendorRows.length})` },
            { id: 'categories', label: `Category Summary (${report.categoryRows.length})` },
            { id: 'items', label: `Line-Item Ledger (${report.itemLines.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer ${
                activeTab === tab.id
                  ? 'border-slate-900 text-slate-900 bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Generating report...
          </div>
        ) : activeTab === 'vendors' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Completed</th>
                  <th className="py-3 px-4 text-right">Flagged</th>
                  <th className="py-3 px-4 text-right">Ordered Qty</th>
                  <th className="py-3 px-4 text-right">Sent Qty</th>
                  <th className="py-3 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.vendorRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No vendor records for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.vendorRows.map((row) => (
                    <tr key={row.vendorId + row.vendorName} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.vendorName}</div>
                        <div className="text-xs font-mono text-slate-500">{row.vendorId}</div>
                      </td>
                      <td className="py-3 px-4 text-right text-slate-800">{row.orderCount}</td>
                      <td className="py-3 px-4 text-right text-emerald-700 font-medium">
                        {row.completedCount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {row.flaggedCount > 0 ? (
                          <span className="px-2 py-0.5 text-xs font-semibold bg-rose-100 text-rose-800 rounded">
                            {row.flaggedCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700">{row.orderedQty}</td>
                      <td className="py-3 px-4 text-right font-medium text-slate-900">
                        {row.sentQty}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900">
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
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Line Items</th>
                  <th className="py-3 px-4 text-right">Ordered Qty</th>
                  <th className="py-3 px-4 text-right">Sent Qty</th>
                  <th className="py-3 px-4 text-right">Pending Qty</th>
                  <th className="py-3 px-4 text-right">Over-Sent Qty</th>
                  <th className="py-3 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.categoryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No category data for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.categoryRows.map((row) => (
                    <tr key={row.category} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900">{row.category}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{row.lineCount}</td>
                      <td className="py-3 px-4 text-right text-slate-700">{row.orderedQty}</td>
                      <td className="py-3 px-4 text-right font-medium text-slate-900">
                        {row.sentQty}
                      </td>
                      <td className="py-3 px-4 text-right text-indigo-700">{row.pendingQty}</td>
                      <td className="py-3 px-4 text-right">
                        {row.overQty > 0 ? (
                          <span className="px-2 py-0.5 text-xs font-semibold bg-rose-100 text-rose-800 rounded">
                            +{row.overQty}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900">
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
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Order ID</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Vendor</th>
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Ordered</th>
                  <th className="py-2.5 px-3 text-right">Sent</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.itemLines.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-500 text-sm">
                      No line items for selected filters.
                    </td>
                  </tr>
                ) : (
                  report.itemLines.map((line, idx) => (
                    <tr
                      key={`${line.orderId}-${idx}`}
                      className={line.overQty > 0 ? 'bg-rose-50/70' : 'hover:bg-slate-50'}
                    >
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {line.orderId}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {formatDate(line.orderDate)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{line.vendorName}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{line.description}</div>
                        <div className="text-[11px] text-slate-500">
                          {[line.size, line.density].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{line.category || '—'}</td>
                      <td className="py-2.5 px-3 text-right text-slate-700 whitespace-nowrap">
                        {line.ordered} {line.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        {line.sent} {line.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {line.overQty > 0 ? (
                          <span className="font-semibold text-rose-700">+{line.overQty}</span>
                        ) : line.pendingQty > 0 ? (
                          <span className="text-indigo-700">-{line.pendingQty}</span>
                        ) : (
                          <span className="text-emerald-700">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatCurrency(line.totalPrice)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border font-medium ${
                            STATUS_STYLES[line.status] ||
                            'bg-slate-100 text-slate-800 border-slate-200'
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
    </div>
  );
}