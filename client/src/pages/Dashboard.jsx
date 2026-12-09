import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const STATUS_COLORS = {
  Pending: '#f59e0b',
  Partial: '#3b82f6',
  Completed: '#10b981',
  Cancelled: '#f43f5e',
  'Under Review': '#f97316',
  Received: '#94a3b8',
  Confirmed: '#6366f1',
  'In Process': '#8b5cf6',
  Dispatched: '#06b6d4',
};

const numberFormat = new Intl.NumberFormat('en-IN');

function number(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function formatNumber(value) {
  return numberFormat.format(number(value));
}

function formatCurrency(value) {
  return `₹${number(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getOrderDate(order) {
  const value = order?.orderDate || order?.createdAt || order?.date;
  if (!value) return '';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : localDateString(date);
}

function formatDate(value) {
  if (!value) return '—';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleDateString('en-IN', {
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

async function parseJsonSafe(response) {
  if (!response) return {};

  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function getProducts(order) {
  return Array.isArray(order?.products) ? order.products : [];
}

function getOrderQuantities(order) {
  const products = getProducts(order);

  const productOrdered = products.reduce(
    (sum, product) => sum + number(product.quantity),
    0
  );

  const productDispatched = products.reduce(
    (sum, product) => sum + number(product.dispatchedQty),
    0
  );

  const ordered = number(order?.totalQuantity) || productOrdered;
  const dispatched =
    number(order?.totalDispatchedQuantity) || productDispatched;

  return {
    ordered,
    dispatched,
    pending: Math.max(0, ordered - dispatched),
  };
}

function getOrderLineCount(order) {
  const products = getProducts(order);
  return products.length || number(order?.lineCount) || 1;
}

function getOrderPendingAmount(order) {
  const directAmount =
    order?.pendingAmount ??
    order?.pendingValue ??
    order?.balanceAmount ??
    order?.totalPendingAmount;

  if (directAmount !== undefined && directAmount !== null) {
    return number(directAmount);
  }

  const { ordered, pending } = getOrderQuantities(order);
  const orderValue = number(order?.orderValue);

  if (ordered > 0 && pending > 0 && orderValue > 0) {
    return (orderValue / ordered) * pending;
  }

  return 0;
}

function getBusinessStatus(order) {
  const { ordered, dispatched, pending } = getOrderQuantities(order);
  const originalStatus = String(order?.status || '').toLowerCase();

  if (originalStatus === 'cancelled') return 'Cancelled';
  if (ordered > 0 && pending <= 0) return 'Completed';
  if (dispatched > 0 && pending > 0) return 'Partial';
  if (originalStatus === 'completed') return 'Completed';

  return 'Pending';
}

function hasMissingRate(order) {
  return getProducts(order).filter((product) => {
    if (
      product.rateNotFound === true ||
      product.isRateMissing === true ||
      product.rateStatus === 'Not Found'
    ) {
      return true;
    }

    const rate =
      product.rate ??
      product.unitRate ??
      product.pricePerUnit ??
      product.purchaseRate;

    return rate !== undefined && rate !== null && number(rate) <= 0;
  }).length;
}

function getVendorName(order) {
  return (
    order?.vendorName ||
    order?.vendor?.name ||
    order?.vendor?.vendorName ||
    'Unknown vendor'
  );
}

function getVendorCode(order) {
  return (
    order?.vendorCode ||
    order?.vendor?.vendorCode ||
    order?.vendorId ||
    '—'
  );
}

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    orders: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    pending: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    partial: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 1 0 18" />
      </>
    ),
    completed: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </>
    ),
    money: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="12" cy="12" r="3" />
        <path d="M7 9h.01M17 15h.01" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3" />
      </>
    ),
    plus: <path d="M12 5v14m-7-7h14" />,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    alert: (
      <>
        <path d="M10.3 4.3 2.7 18a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    truck: (
      <>
        <path d="M3 6h11v12H3zM14 10h4l3 3v5h-7z" />
        <circle cx="7.5" cy="18" r="1.5" />
        <circle cx="17.5" cy="18" r="1.5" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" />
      </>
    ),
    activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
    search: (
      <>
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="m16 16 5 5" />
      </>
    ),
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name] || null}
    </svg>
  );
}

function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <section
      className={`min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          )}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone = 'slate',
  onClick,
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  };

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm dark:border-slate-800 dark:bg-slate-900 ${
        onClick ? 'w-full transition hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-3 break-words text-2xl font-semibold tracking-tight text-slate-950 dark:text-white sm:text-[28px]">
            {value}
          </p>
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
          <Icon name={icon} className="h-[18px] w-[18px]" />
        </span>
      </div>
      {detail && (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {detail}
        </p>
      )}
    </Wrapper>
  );
}

function MiniMetric({ label, value, tone = 'slate' }) {
  const tones = {
    slate: 'text-slate-900 dark:text-white',
    amber: 'text-amber-600 dark:text-amber-400',
    blue: 'text-blue-600 dark:text-blue-400',
    green: 'text-emerald-600 dark:text-emerald-400',
    rose: 'text-rose-600 dark:text-rose-400',
  };

  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/70">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className={`mt-1.5 text-lg font-semibold tabular-nums ${tones[tone]}`}>
        {value}
      </p>
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
    Partial: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
    Completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    Cancelled: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${styles[status] || 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
      {status}
    </span>
  );
}

function OrdersTrendChart({ data }) {
  const width = 680;
  const height = 230;
  const left = 38;
  const right = 14;
  const top = 18;
  const bottom = 35;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const maxValue = Math.max(...data.map((item) => item.ordered), 1);
  const points = data.map((item, index) => {
    const x = left + (data.length <= 1 ? 0 : (index / (data.length - 1)) * plotWidth);
    const y = top + plotHeight - (item.ordered / maxValue) * plotHeight;
    return { x, y, ...item };
  });

  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = `${left},${top + plotHeight} ${line} ${left + plotWidth},${top + plotHeight}`;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs">
        <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full bg-blue-500" />
          Ordered quantity
        </span>
        <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Dispatched quantity
        </span>
        <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          Pending quantity
        </span>
      </div>

      {data.length === 0 ? (
        <p className="py-12 text-center text-xs text-slate-500">No date-wise data available.</p>
      ) : (
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[560px] w-full" role="img" aria-label="Fourteen day order quantity trend">
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = top + plotHeight * ratio;
              return (
                <g key={ratio}>
                  <line x1={left} x2={width - right} y1={y} y2={y} stroke="currentColor" opacity="0.10" strokeDasharray="4 5" />
                  <text x={left - 8} y={y + 4} fill="currentColor" opacity="0.55" fontSize="10" textAnchor="end">
                    {formatNumber(Math.round(maxValue * (1 - ratio)))}
                  </text>
                </g>
              );
            })}

            <polygon points={area} fill="#3b82f6" opacity="0.08" />
            <polyline points={line} fill="none" stroke="#3b82f6" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />

            {points.map((point, index) => {
              const dispatchedY = top + plotHeight - (point.dispatched / maxValue) * plotHeight;
              return (
                <g key={point.date}>
                  <circle cx={point.x} cy={point.y} r="3.5" fill="#3b82f6" />
                  <circle cx={point.x} cy={dispatchedY} r="3" fill="#10b981" />
                  {(index % 2 === 0 || index === points.length - 1) && (
                    <text x={point.x} y={height - 9} fill="currentColor" opacity="0.6" fontSize="10" textAnchor="middle">
                      {point.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

function QuantityComparisonChart({ ordered, dispatched, pending }) {
  const max = Math.max(ordered, dispatched, pending, 1);
  const rows = [
    { label: 'Ordered quantity', value: ordered, color: '#3b82f6' },
    { label: 'Dispatched quantity', value: dispatched, color: '#10b981' },
    { label: 'Pending quantity', value: pending, color: '#f59e0b' },
  ];

  return (
    <div className="space-y-6">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{row.label}</span>
            <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-white">{formatNumber(row.value)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full"
              style={{ width: `${(row.value / max) * 100}%`, backgroundColor: row.color }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusDistribution({ counts, total }) {
  const statuses = ['Pending', 'Partial', 'Completed'];
  const safeTotal = Math.max(total, 1);
  const colors = statuses.map((status) => STATUS_COLORS[status]);

  let offset = 0;
  const circumference = 2 * Math.PI * 48;

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-around">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r="48" fill="none" stroke="currentColor" opacity="0.08" strokeWidth="13" />
          {statuses.map((status, index) => {
            const value = counts[status] || 0;
            const length = (value / safeTotal) * circumference;
            const currentOffset = offset;
            offset += length;

            return (
              <circle
                key={status}
                cx="60"
                cy="60"
                r="48"
                fill="none"
                stroke={colors[index]}
                strokeWidth="13"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-currentOffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold text-slate-950 dark:text-white">{formatNumber(total)}</span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">Orders</span>
        </div>
      </div>

      <div className="w-full space-y-3">
        {statuses.map((status) => {
          const count = counts[status] || 0;
          const percentage = total ? (count / total) * 100 : 0;

          return (
            <div key={status} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
                <span className="text-xs text-slate-600 dark:text-slate-300">{status}</span>
              </div>
              <div className="text-right">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">{formatNumber(count)}</span>
                <span className="ml-2 text-[10px] text-slate-400">{percentage.toFixed(1)}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VendorBars({ vendors }) {
  const max = Math.max(...vendors.map((vendor) => vendor.pending), 1);

  if (!vendors.length) {
    return <p className="py-8 text-center text-xs text-slate-500">No vendor data available.</p>;
  }

  return (
    <div className="space-y-4">
      {vendors.slice(0, 8).map((vendor, index) => (
        <div key={vendor.code + vendor.name}>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{index + 1}. {vendor.name}</p>
              <p className="text-[10px] text-slate-400">{vendor.code}</p>
            </div>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-900 dark:text-white">{formatNumber(vendor.pending)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full bg-amber-500" style={{ width: `${(vendor.pending / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ children }) {
  return <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">{children}</p>;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useOutletContext();
  const { authFetch } = useAuth();

  const [orders, setOrders] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [activities, setActivities] = useState([]);
  const [totalOrdersCount, setTotalOrdersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(localDateString());
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorSort, setVendorSort] = useState('pendingAmount');

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);

    try {
      const [ordersResponse, vendorsResponse, activityResponse] = await Promise.all([
        authFetch('/api/orders?page=1&limit=200', { signal }),
        authFetch('/api/vendors?limit=500', { signal }).catch(() => null),
        authFetch('/api/activity?limit=8', { signal }).catch(() => null),
      ]);

      const ordersData = await parseJsonSafe(ordersResponse);

      if (!ordersResponse.ok) {
        throw new Error(ordersData.message || 'Failed to load dashboard orders');
      }

      const orderList = Array.isArray(ordersData?.items)
        ? ordersData.items
        : Array.isArray(ordersData?.orders)
          ? ordersData.orders
          : Array.isArray(ordersData)
            ? ordersData
            : [];

      setOrders(orderList);
      setTotalOrdersCount(number(ordersData?.total) || orderList.length);

      if (vendorsResponse?.ok) {
        const vendorsData = await parseJsonSafe(vendorsResponse);
        const vendorList = Array.isArray(vendorsData)
          ? vendorsData
          : Array.isArray(vendorsData?.vendors)
            ? vendorsData.vendors
            : Array.isArray(vendorsData?.items)
              ? vendorsData.items
              : [];

        setVendors(vendorList);
      }

      if (activityResponse?.ok) {
        const activityData = await parseJsonSafe(activityResponse);
        const activityList = Array.isArray(activityData)
          ? activityData
          : Array.isArray(activityData?.activities)
            ? activityData.activities
            : Array.isArray(activityData?.items)
              ? activityData.items
              : [];

        setActivities(activityList.slice(0, 8));
      }
    } catch (error) {
      if (error?.name !== 'AbortError') {
        toast.error(error?.message || 'Failed to load dashboard');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const allMetrics = useMemo(() => {
    const result = {
      orderCount: 0,
      lineCount: 0,
      ordered: 0,
      dispatched: 0,
      pending: 0,
      pendingOrders: 0,
      partialOrders: 0,
      completedOrders: 0,
      pendingAmount: 0,
      statusCounts: { Pending: 0, Partial: 0, Completed: 0 },
      vendorMap: new Map(),
      missingRateLines: 0,
    };

    orders.forEach((order) => {
      if (String(order.status || '').toLowerCase() === 'cancelled') return;

      const quantities = getOrderQuantities(order);
      const status = getBusinessStatus(order);
      const vendorCode = getVendorCode(order);
      const vendorName = getVendorName(order);
      const key = `${vendorCode}-${vendorName}`;

      result.orderCount += 1;
      result.lineCount += getOrderLineCount(order);
      result.ordered += quantities.ordered;
      result.dispatched += quantities.dispatched;
      result.pending += quantities.pending;
      result.pendingAmount += getOrderPendingAmount(order);
      result.missingRateLines += hasMissingRate(order);

      if (status === 'Pending') result.pendingOrders += 1;
      if (status === 'Partial') result.partialOrders += 1;
      if (status === 'Completed') result.completedOrders += 1;

      result.statusCounts[status] = (result.statusCounts[status] || 0) + 1;

      const vendor = result.vendorMap.get(key) || {
        code: vendorCode,
        name: vendorName,
        lines: 0,
        ordered: 0,
        dispatched: 0,
        pending: 0,
        pendingAmount: 0,
        missingRate: 0,
      };

      vendor.lines += getOrderLineCount(order);
      vendor.ordered += quantities.ordered;
      vendor.dispatched += quantities.dispatched;
      vendor.pending += quantities.pending;
      vendor.pendingAmount += getOrderPendingAmount(order);
      vendor.missingRate += hasMissingRate(order);

      result.vendorMap.set(key, vendor);
    });

    return result;
  }, [orders]);

  const selectedMetrics = useMemo(() => {
    const result = {
      orderCount: 0,
      lineCount: 0,
      ordered: 0,
      dispatched: 0,
      pending: 0,
      pendingOrders: 0,
      partialOrders: 0,
      completedOrders: 0,
      pendingAmount: 0,
      statusCounts: { Pending: 0, Partial: 0, Completed: 0 },
    };

    orders.forEach((order) => {
      if (getOrderDate(order) !== selectedDate) return;
      if (String(order.status || '').toLowerCase() === 'cancelled') return;

      const quantities = getOrderQuantities(order);
      const status = getBusinessStatus(order);

      result.orderCount += 1;
      result.lineCount += getOrderLineCount(order);
      result.ordered += quantities.ordered;
      result.dispatched += quantities.dispatched;
      result.pending += quantities.pending;
      result.pendingAmount += getOrderPendingAmount(order);

      if (status === 'Pending') result.pendingOrders += 1;
      if (status === 'Partial') result.partialOrders += 1;
      if (status === 'Completed') result.completedOrders += 1;

      result.statusCounts[status] = (result.statusCounts[status] || 0) + 1;
    });

    return result;
  }, [orders, selectedDate]);

  const dateWiseData = useMemo(() => {
    const selected = new Date(`${selectedDate}T00:00:00`);
    if (Number.isNaN(selected.getTime())) return [];

    const days = [];

    for (let offset = 13; offset >= 0; offset -= 1) {
      const date = new Date(selected);
      date.setDate(date.getDate() - offset);

      const key = localDateString(date);
      const row = {
        date: key,
        label: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        orderLines: 0,
        ordered: 0,
        dispatched: 0,
        pending: 0,
      };

      orders.forEach((order) => {
        if (getOrderDate(order) !== key) return;
        if (String(order.status || '').toLowerCase() === 'cancelled') return;

        const quantities = getOrderQuantities(order);
        row.orderLines += getOrderLineCount(order);
        row.ordered += quantities.ordered;
        row.dispatched += quantities.dispatched;
        row.pending += quantities.pending;
      });

      days.push(row);
    }

    return days;
  }, [orders, selectedDate]);

  const vendorRows = useMemo(() => {
    const map = new Map();

    vendors.forEach((vendor) => {
      const code = vendor.vendorCode || vendor.code || vendor._id || '—';
      const name = vendor.vendorName || vendor.name || 'Unknown vendor';
      const key = `${code}-${name}`;

      map.set(key, {
        code,
        name,
        lines: 0,
        ordered: 0,
        dispatched: 0,
        pending: 0,
        pendingAmount: 0,
        missingRate: 0,
      });
    });

    allMetrics.vendorMap.forEach((vendor) => {
      const key = `${vendor.code}-${vendor.name}`;
      const existing = map.get(key) || {
        code: vendor.code,
        name: vendor.name,
        lines: 0,
        ordered: 0,
        dispatched: 0,
        pending: 0,
        pendingAmount: 0,
        missingRate: 0,
      };

      existing.ordered = vendor.ordered;
      existing.dispatched = vendor.dispatched;
      existing.pending = vendor.pending;
      existing.pendingAmount = vendor.pendingAmount;
      existing.missingRate = vendor.missingRate;
      map.set(key, existing);
    });

    const selectedLines = new Map();

    orders.forEach((order) => {
      if (getOrderDate(order) !== selectedDate) return;

      const key = `${getVendorCode(order)}-${getVendorName(order)}`;
      selectedLines.set(
        key,
        (selectedLines.get(key) || 0) + getOrderLineCount(order)
      );
    });

    const rows = Array.from(map.values()).map((vendor) => ({
      ...vendor,
      selectedLines: selectedLines.get(`${vendor.code}-${vendor.name}`) || 0,
    }));

    const filtered = rows.filter((vendor) => {
      const search = vendorSearch.trim().toLowerCase();
      return !search ||
        vendor.name.toLowerCase().includes(search) ||
        String(vendor.code).toLowerCase().includes(search);
    });

    const sorters = {
      pendingAmount: (a, b) => b.pendingAmount - a.pendingAmount,
      pending: (a, b) => b.pending - a.pending,
      ordered: (a, b) => b.ordered - a.ordered,
      selectedLines: (a, b) => b.selectedLines - a.selectedLines,
      missingRate: (a, b) => b.missingRate - a.missingRate,
    };

    return filtered.sort(sorters[vendorSort] || sorters.pendingAmount).slice(0, 25);
  }, [vendors, allMetrics, orders, selectedDate, vendorSearch, vendorSort]);

  const topVendors = useMemo(
    () => [...vendorRows].sort((a, b) => b.pending - a.pending).slice(0, 6),
    [vendorRows]
  );

  const recentOrders = useMemo(
    () => [...orders]
      .sort((a, b) => new Date(b.orderDate || b.createdAt || 0) - new Date(a.orderDate || a.createdAt || 0))
      .slice(0, 7),
    [orders]
  );

  const dispatchPercentage = selectedMetrics.ordered > 0
    ? Math.min(100, (selectedMetrics.dispatched / selectedMetrics.ordered) * 100)
    : 0;

  const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <div className="min-h-screen bg-[#f5f7fb] text-slate-900 dark:bg-[#080b12] dark:text-white">
      <main className="mx-auto max-w-[1800px] space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">

        {/* Header */}
        <header className="flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                Operations control center
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              Order Management
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
              Business performance, order movement and vendor analysis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-900">
              <Icon name="calendar" className="h-4 w-4 text-slate-400" />
              <span className="hidden text-xs text-slate-500 sm:inline">Dashboard date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
                className="w-[125px] bg-transparent text-xs font-semibold text-slate-800 outline-none dark:text-white"
              />
            </label>

            <button
              type="button"
              onClick={toggleTheme}
              className={buttonClass}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              <span className="text-base">{theme === 'dark' ? '☀' : '☾'}</span>
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const controller = new AbortController();
                loadDashboard(controller.signal);
              }}
              disabled={loading}
              className={buttonClass}
            >
              <Icon name="refresh" className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/new-order')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
            >
              <Icon name="plus" className="h-4 w-4" />
              New Order
            </button>
          </div>
        </header>

        {/* Business summary */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Business summary
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Selected date · {formatDate(selectedDate)}
              </p>
            </div>
            <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
              {loading ? 'Updating data' : `Live from ${formatNumber(totalOrdersCount || allMetrics.orderCount)} orders`}
            </span>
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 dark:divide-slate-800 md:grid-cols-4 md:divide-y-0">
            <div className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Order lines</p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950 dark:text-white">{loading ? '—' : formatNumber(selectedMetrics.lineCount)}</p>
              <p className="mt-1 text-[10px] text-slate-400">{formatNumber(selectedMetrics.orderCount)} orders</p>
            </div>
            <div className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Ordered quantity</p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950 dark:text-white">{loading ? '—' : formatNumber(selectedMetrics.ordered)}</p>
              <p className="mt-1 text-[10px] text-slate-400">Selected date</p>
            </div>
            <div className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Dispatched quantity</p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{loading ? '—' : formatNumber(selectedMetrics.dispatched)}</p>
              <p className="mt-1 text-[10px] text-slate-400">{dispatchPercentage.toFixed(1)}% dispatched</p>
            </div>
            <div className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pending quantity</p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{loading ? '—' : formatNumber(selectedMetrics.pending)}</p>
              <p className="mt-1 text-[10px] text-slate-400">Remaining to dispatch</p>
            </div>
          </div>
        </section>

        {/* KPI cards */}
        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Order position</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Order status and outstanding amount for selected date</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Pending orders"
              value={loading ? '—' : formatNumber(selectedMetrics.pendingOrders)}
              detail="No dispatch recorded yet"
              icon="pending"
              tone="amber"
              onClick={() => navigate('/pending')}
            />
            <MetricCard
              label="Partial orders"
              value={loading ? '—' : formatNumber(selectedMetrics.partialOrders)}
              detail="Partially dispatched"
              icon="partial"
              tone="blue"
              onClick={() => navigate('/orders')}
            />
            <MetricCard
              label="Completed orders"
              value={loading ? '—' : formatNumber(selectedMetrics.completedOrders)}
              detail="Fully dispatched"
              icon="completed"
              tone="green"
              onClick={() => navigate('/orders')}
            />
            <MetricCard
              label="Pending amount"
              value={loading ? '—' : formatCurrency(selectedMetrics.pendingAmount)}
              detail="Calculated from available order values"
              icon="money"
              tone="violet"
            />
          </div>
        </section>

        {/* Dispatch summary */}
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                <Icon name="truck" />
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Dispatch performance</p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Selected date quantity progress</p>
              </div>
            </div>

            <div className="flex items-center gap-5">
              <div className="text-right">
                <p className="text-lg font-bold tabular-nums text-slate-950 dark:text-white">{dispatchPercentage.toFixed(1)}%</p>
                <p className="text-[10px] text-slate-400">Dispatched</p>
              </div>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 sm:w-44">
                <div className="h-full rounded-full bg-blue-600" style={{ width: `${dispatchPercentage}%` }} />
              </div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
            <span>Ordered: <strong className="text-slate-800 dark:text-slate-200">{formatNumber(selectedMetrics.ordered)}</strong></span>
            <span>Dispatched: <strong className="text-emerald-600 dark:text-emerald-400">{formatNumber(selectedMetrics.dispatched)}</strong></span>
            <span>Pending: <strong className="text-amber-600 dark:text-amber-400">{formatNumber(selectedMetrics.pending)}</strong></span>
          </div>
        </section>

        {/* Status summary */}
        <Panel
          title="Order status summary"
          subtitle="Selected date compared with all available loaded records"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 px-4 text-right">Selected date</th>
                  <th className="pb-3 px-4 text-right">All dates</th>
                  <th className="pb-3 pl-4 text-right">Pending qty · all dates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {['Pending', 'Partial', 'Completed'].map((status) => (
                  <tr key={status}>
                    <td className="py-3 pr-4">
                      <span className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatNumber(selectedMetrics.statusCounts[status])}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatNumber(allMetrics.statusCounts[status])}
                    </td>
                    <td className="py-3 pl-4 text-right text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {status === 'Completed' ? '0' : formatNumber(
                        orders.filter((order) => getBusinessStatus(order) === status)
                          .reduce((sum, order) => sum + getOrderQuantities(order).pending, 0)
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50/80 dark:bg-slate-800/40">
                  <td className="py-3 pr-4 text-xs font-bold text-slate-900 dark:text-white">Total</td>
                  <td className="px-4 py-3 text-right text-xs font-bold tabular-nums text-slate-900 dark:text-white">{formatNumber(selectedMetrics.orderCount)}</td>
                  <td className="px-4 py-3 text-right text-xs font-bold tabular-nums text-slate-900 dark:text-white">{formatNumber(allMetrics.orderCount)}</td>
                  <td className="py-3 pl-4 text-right text-xs font-bold tabular-nums text-slate-900 dark:text-slate-white">{formatNumber(allMetrics.pending)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Analytics */}
        <section>
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Business analytics</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Trends and comparisons for the 14 days ending on the selected date</p>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel
              title="Date-wise order trend"
              subtitle="Ordered and dispatched quantities · 14 days"
            >
              <OrdersTrendChart data={dateWiseData} />
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <MiniMetric label="Order lines" value={formatNumber(dateWiseData.reduce((sum, day) => sum + day.orderLines, 0))} />
                <MiniMetric label="Ordered" value={formatNumber(dateWiseData.reduce((sum, day) => sum + day.ordered, 0))} tone="blue" />
                <MiniMetric label="Dispatched" value={formatNumber(dateWiseData.reduce((sum, day) => sum + day.dispatched, 0))} tone="green" />
              </div>
            </Panel>

            <Panel
              title="Quantity breakdown"
              subtitle="Selected date · ordered vs dispatched vs pending"
            >
              <QuantityComparisonChart
                ordered={selectedMetrics.ordered}
                dispatched={selectedMetrics.dispatched}
                pending={selectedMetrics.pending}
              />
              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <MiniMetric label="Ordered" value={formatNumber(selectedMetrics.ordered)} tone="blue" />
                <MiniMetric label="Dispatched" value={formatNumber(selectedMetrics.dispatched)} tone="green" />
                <MiniMetric label="Pending" value={formatNumber(selectedMetrics.pending)} tone="amber" />
              </div>
            </Panel>

            <Panel
              title="Order status distribution"
              subtitle="Available loaded orders"
            >
              <StatusDistribution
                counts={allMetrics.statusCounts}
                total={allMetrics.orderCount}
              />
            </Panel>

            <Panel
              title="Vendor pending quantity"
              subtitle="Vendors with the highest pending quantity"
              action={
                <button type="button" onClick={() => navigate('/vendors')} className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400">
                  Manage vendors →
                </button>
              }
            >
              <VendorBars vendors={topVendors} />
            </Panel>
          </div>
        </section>

        {/* Vendor summary */}
        <Panel
          title="Vendor-wise summary"
          subtitle="Vendor performance and outstanding quantities"
          action={
            <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              First 25 vendors
            </span>
          }
        >
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex h-10 w-full max-w-sm items-center gap-2 rounded-xl border border-slate-200 px-3 dark:border-slate-700">
              <Icon name="search" className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={vendorSearch}
                onChange={(event) => setVendorSearch(event.target.value)}
                placeholder="Search vendor name or code..."
                className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-white"
              />
            </label>

            <select
              value={vendorSort}
              onChange={(event) => setVendorSort(event.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="pendingAmount">Sort: Pending amount</option>
              <option value="pending">Sort: Pending quantity</option>
              <option value="ordered">Sort: Ordered quantity</option>
              <option value="selectedLines">Sort: Selected date lines</option>
              <option value="missingRate">Sort: Missing rates</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <th className="pb-3 pr-4">Vendor code</th>
                  <th className="pb-3 px-3">Vendor name</th>
                  <th className="pb-3 px-3 text-right">Lines · selected</th>
                  <th className="pb-3 px-3 text-right">Ordered · all</th>
                  <th className="pb-3 px-3 text-right">Dispatched · all</th>
                  <th className="pb-3 px-3 text-right">Pending · all</th>
                  <th className="pb-3 px-3 text-right">Pending amount</th>
                  <th className="pb-3 pl-3 text-right">Rate not found</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {vendorRows.length === 0 ? (
                  <tr>
                    <td colSpan="8"><EmptyState>No vendors match your search.</EmptyState></td>
                  </tr>
                ) : (
                  vendorRows.map((vendor) => (
                    <tr key={`${vendor.code}-${vendor.name}`} className="transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 pr-4 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">{vendor.code}</td>
                      <td className="px-3 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200">{vendor.name}</td>
                      <td className="px-3 py-3 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300">{formatNumber(vendor.selectedLines)}</td>
                      <td className="px-3 py-3 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300">{formatNumber(vendor.ordered)}</td>
                      <td className="px-3 py-3 text-right text-xs tabular-nums text-emerald-600 dark:text-emerald-400">{formatNumber(vendor.dispatched)}</td>
                      <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">{formatNumber(vendor.pending)}</td>
                      <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-slate-900 dark:text-white">{formatCurrency(vendor.pendingAmount)}</td>
                      <td className="py-3 pl-3 text-right">
                        {vendor.missingRate > 0 ? (
                          <span className="rounded-md bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{formatNumber(vendor.missingRate)}</span>
                        ) : (
                          <span className="text-xs text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[10px] text-slate-400">
            Vendor figures currently use the records returned by the existing orders API. Full historical totals and rate-missing counts will be connected through the backend summary.
          </p>
        </Panel>

        {/* Recent activity and orders */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel
            title="Recent activity"
            subtitle="Latest changes in your system"
            action={
              <button type="button" onClick={() => navigate('/activity')} className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                View all →
              </button>
            }
          >
            {activities.length === 0 ? (
              <EmptyState>No recent activity logged.</EmptyState>
            ) : (
              <div className="space-y-4">
                {activities.map((activity, index) => (
                  <div key={activity._id || activity.id || index} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <Icon name="activity" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{activity.title || 'Activity update'}</p>
                        <span className="text-[10px] text-slate-400">{formatTimestamp(activity.createdAt)}</span>
                      </div>
                      {activity.details && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{activity.details}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            title="Recent orders"
            subtitle="Latest orders received"
            action={
              <button type="button" onClick={() => navigate('/orders')} className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                View all →
              </button>
            }
          >
            {loading ? (
              <EmptyState>Loading recent orders...</EmptyState>
            ) : recentOrders.length === 0 ? (
              <EmptyState>No orders available.</EmptyState>
            ) : (
              <div className="space-y-2">
                {recentOrders.map((order) => {
                  const quantities = getOrderQuantities(order);
                  return (
                    <button
                      key={order._id || order.orderId}
                      type="button"
                      onClick={() => navigate('/orders')}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-left transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">{order.orderId || 'Order'}</p>
                        <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{getVendorName(order)} · {formatDate(order.orderDate)}</p>
                        <p className="mt-1 text-[10px] text-slate-400">Qty: {formatNumber(quantities.ordered)} · Dispatched: {formatNumber(quantities.dispatched)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{formatCurrency(order.orderValue)}</p>
                        <div className="mt-1.5"><StatusBadge status={getBusinessStatus(order)} /></div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <footer className="flex flex-col justify-between gap-2 border-t border-slate-200 pt-4 text-[10px] text-slate-400 dark:border-slate-800 sm:flex-row">
          <span>Order Management System</span>
          <span>Dashboard date: {formatDate(selectedDate)}</span>
        </footer>
      </main>
    </div>
  );
}