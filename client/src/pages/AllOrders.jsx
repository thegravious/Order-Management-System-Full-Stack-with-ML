import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import AuthenticatedImage from '../components/AuthenticatedImage';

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
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'Under Review':
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  Confirmed:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  'In Process':
    'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900',
  Dispatched:
    'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900',
  Completed:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  Cancelled:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
};

const STAFF_FULFILLMENT_STYLES = {
  Dispatched:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  'Partial Delivered':
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  Pending:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const DELIVERY_STYLES = {
  'Not Delivered':
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Partial:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  Delivered:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-500';

const labelClass =
  'mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';

const panelClass =
  'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950';

function formatDate(dateVal) {
  if (!dateVal) return '—';

  const date = new Date(dateVal);

  if (Number.isNaN(date.getTime())) return String(dateVal);

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCurrency(val) {
  if (val === null || val === undefined || val === '') return '—';

  const num = Number(val);

  if (!Number.isFinite(num)) return '—';

  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function isItemOverDelivered(quantity, dispatchedQty) {
  const ordered = Number(quantity);
  const sent = Number(dispatchedQty);

  return (
    Number.isFinite(ordered) &&
    ordered > 0 &&
    Number.isFinite(sent) &&
    sent > ordered
  );
}

function orderHasOverDelivery(order) {
  const products = Array.isArray(order?.products) ? order.products : [];

  return products.some((product) =>
    isItemOverDelivered(product.quantity, product.dispatchedQty)
  );
}

function isOrderFlaggedOrReview(order) {
  if (!order) return false;

  return order.status === 'Under Review' || orderHasOverDelivery(order);
}

function computeDeliveryStatus(quantity, dispatchedQty) {
  const ordered = Number(quantity);
  const sent = Number(dispatchedQty) || 0;

  if (Number.isFinite(ordered) && ordered > 0 && sent >= ordered) {
    return 'Delivered';
  }

  if (sent > 0) return 'Partial';

  return 'Not Delivered';
}

function getStaffFulfillmentLabel(order, overrideProducts = null) {
  const products = Array.isArray(overrideProducts)
    ? overrideProducts
    : Array.isArray(order?.products)
      ? order.products
      : [];

  if (products.length === 0) return 'Pending';

  const allItemsDelivered = products.every((product) => {
    const ordered = Number(product.quantity);
    const sent = Number(product.dispatchedQty) || 0;

    return Number.isFinite(ordered) && ordered > 0 && sent >= ordered;
  });

  if (allItemsDelivered) return 'Dispatched';

  const anyDispatched = products.some(
    (product) => (Number(product.dispatchedQty) || 0) > 0
  );

  return anyDispatched ? 'Partial Delivered' : 'Pending';
}

function getSlipImageUrl(img, apiBase = '') {
  if (!img) return '';

  const base = String(apiBase || '').trim().replace(/\/+$/, '');

  if (typeof img === 'string') {
    if (
      img.startsWith('http://') ||
      img.startsWith('https://') ||
      img.startsWith('data:')
    ) {
      return img;
    }

    return `${base}${img.startsWith('/') ? '' : '/'}${img}`;
  }

  const raw =
    img.url ||
    img.path ||
    img.filename ||
    img.fileName ||
    img.name ||
    '';

  if (!raw) return '';

  if (
    String(raw).startsWith('http://') ||
    String(raw).startsWith('https://') ||
    String(raw).startsWith('data:')
  ) {
    return String(raw);
  }

  if (String(raw).startsWith('/api/')) {
    return `${base}${raw}`;
  }

  const normalized = String(raw).replace(/\\/g, '/').replace(/^\/+/, '');

  const cleanName = normalized.startsWith('api/uploads/')
    ? normalized.slice('api/uploads/'.length)
    : normalized.startsWith('uploads/')
      ? normalized.slice('uploads/'.length)
      : normalized;

  const encodedPath = cleanName
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  return `${base}/api/uploads/${encodedPath}`;
}

function normalizeDraftProducts(products = []) {
  return products.map((product, index) => {
    const dispatchedQty = product.dispatchedQty ?? 0;

    return {
      _key: product._id || `line-${index}`,
      description: product.description ?? '',
      category: product.category ?? '',
      size: product.size ?? '',
      density: product.density ?? '',
      quantity: product.quantity ?? null,
      dispatchedQty,
      deliveryStatus: computeDeliveryStatus(
        product.quantity,
        dispatchedQty
      ),
      deliveryRemarks: product.deliveryRemarks ?? '',
      unit: product.unit ?? '',
      rate: product.rate ?? null,
      rateSource: product.rateSource ?? 'none',
      rateRef: product.rateRef ?? null,
      totalPrice: product.totalPrice ?? null,
      imageId: product.imageId ?? null,
      ocr: product.ocr ?? undefined,
    };
  });
}

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5" />
        <path d="M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    package: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="M3 8v9l9 5 9-5V8M12 13v9" />
      </>
    ),
    close: <path d="m18 6-12 12M6 6l12 12" />,
    eye: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    chevronLeft: <path d="m15 18-6-6 6-6" />,
    chevronRight: <path d="m9 18 6-6-6-6" />,
    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="m21 15-5-5L5 21" />
      </>
    ),
    alert: (
      <>
        <path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="m19 6-1 14H6L5 6" />
        <path d="M10 11v5M14 11v5" />
      </>
    ),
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

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold ${
        STATUS_STYLES[status] || STATUS_STYLES.Received
      }`}
    >
      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
      {status || 'Received'}
    </span>
  );
}

function StatCard({ label, value, description, icon, accent }) {
  const accents = {
    indigo:
      'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400',
    emerald:
      'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400',
    amber:
      'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
    rose:
      'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400',
  };

  return (
    <div className={`${panelClass} p-4 sm:p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>

          <p className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>

          <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
            {description}
          </p>
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accents[accent]}`}
        >
          <Icon name={icon} />
        </div>
      </div>
    </div>
  );
}

export default function AllOrders({ view = 'all' }) {
  const navigate = useNavigate();
  const { isAdmin, authFetch, apiBase = '' } = useAuth();

  // Normalize the view name so different naming styles work.
  const normalizedView = String(view)
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[_\s]/g, '-');

  const isPendingView = normalizedView === 'pending';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const limit = 25;

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deleteOrderConfirm, setDeleteOrderConfirm] = useState(null);
  const [deletingOrderId, setDeletingOrderId] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [draftNotes, setDraftNotes] = useState('');
  const [draftProducts, setDraftProducts] = useState([]);
  const [activeImageUrl, setActiveImageUrl] = useState('');
  const [imageLoadError, setImageLoadError] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
    }, 0);

    return () => clearTimeout(timer);
  }, [view]);

  useEffect(() => {
    let ignore = false;

    async function loadVendors() {
      try {
        const response = await authFetch('/api/vendors?limit=500');

        if (!response.ok) return;

        const data = await response.json();

        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.vendors)
            ? data.vendors
            : Array.isArray(data?.items)
              ? data.items
              : [];

        if (!ignore) setVendors(list);
      } catch {
        // Vendor filter is non-blocking.
      }
    }

    loadVendors();

    return () => {
      ignore = true;
    };
  }, [authFetch]);

  const fetchOrders = useCallback(
    async (signal) => {
      setLoading(true);

      try {
        const params = new URLSearchParams();

        params.set('page', String(page));
        params.set('limit', String(limit));

        if (search) params.set('search', search);
        if (vendorId) params.set('vendorId', vendorId);
        if (status) params.set('status', status);
        if (category) params.set('category', category);
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);

        const response = await authFetch(
          `/api/orders?${params.toString()}`,
          { signal }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Failed to load orders');
        }

        setOrders(Array.isArray(data.items) ? data.items : []);
        setTotal(Number(data.total) || 0);
        setPages(
          Math.max(Number(data.pages) || Number(data.totalPages) || 1, 1)
        );
      } catch (error) {
        if (error.name !== 'AbortError') {
          toast.error(error.message || 'Failed to load orders');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [
      authFetch,
      page,
      limit,
      search,
      vendorId,
      status,
      category,
      fromDate,
      toDate,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();

    fetchOrders(controller.signal);

    return () => controller.abort();
  }, [fetchOrders]);

  const openOrderInDrawer = useCallback(
    (orderData) => {
      setSelectedOrder(orderData);
      setDraftNotes(orderData.notes || '');
      setDraftProducts(normalizeDraftProducts(orderData.products || []));
      setImageLoadError(false);

      const firstImage = Array.isArray(orderData.images)
        ? orderData.images[0]
        : null;

      setActiveImageUrl(getSlipImageUrl(firstImage, apiBase));
    },
    [apiBase]
  );

  async function handleViewOrder(order) {
    openOrderInDrawer(order);
    setDetailLoading(true);

    try {
      const response = await authFetch(
        `/api/orders/${encodeURIComponent(
          order._id || order.orderId
        )}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load order details');
      }

      openOrderInDrawer(data);
    } catch (error) {
      toast.error(error.message || 'Failed to load order details');
    } finally {
      setDetailLoading(false);
    }
  }

  const selectedOrderLocked =
    isOrderFlaggedOrReview(selectedOrder) && !isAdmin;

  function handleSentQtyChange(index, rawValue) {
    if (selectedOrderLocked) return;

    setDraftProducts((previous) =>
      previous.map((item, itemIndex) => {
        if (itemIndex !== index) return item;

        return {
          ...item,
          dispatchedQty: rawValue,
          deliveryStatus: computeDeliveryStatus(item.quantity, rawValue),
        };
      })
    );
  }

  function handleRemarksChange(index, value) {
    if (selectedOrderLocked) return;

    setDraftProducts((previous) =>
      previous.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, deliveryRemarks: value }
          : item
      )
    );
  }

  async function handleSaveOrderEdits(event) {
    event.preventDefault();

    if (!selectedOrder) return;

    if (selectedOrderLocked) {
      toast.error(
        'This order is flagged and Under Review. Only an Admin can edit it.'
      );
      return;
    }

    const id = selectedOrder._id || selectedOrder.orderId;
    const labelId = selectedOrder.orderId || id;

    setSavingOrder(true);

    try {
      const payloadProducts = draftProducts.map(({ _key, ...rest }) => {
        const sent =
          rest.dispatchedQty === '' ? 0 : Number(rest.dispatchedQty);

        return {
          ...rest,
          dispatchedQty: sent,
          deliveryStatus: computeDeliveryStatus(rest.quantity, sent),
        };
      });

      const response = await authFetch(
        `/api/orders/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            notes: draftNotes,
            products: payloadProducts,
            adminOverride: isAdmin,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || 'Failed to save delivery quantities'
        );
      }

      openOrderInDrawer(data);

      const overCount = (data.products || []).filter((product) =>
        isItemOverDelivered(product.quantity, product.dispatchedQty)
      ).length;

      if (overCount > 0) {
        toast.warn(
          isAdmin
            ? `Admin Alert: ${overCount} item(s) in ${labelId} exceed ordered quantity. Order is now Under Review.`
            : `${overCount} item(s) in ${labelId} exceed ordered quantity. Order sent for Admin Review.`
        );
      } else {
        toast.success(
          isAdmin
            ? `Delivery updated for ${labelId} (${data.status})`
            : `Delivery updated for ${labelId} (${getStaffFulfillmentLabel(data)})`
        );
      }

      await fetchOrders();
    } catch (error) {
      toast.error(error.message || 'Failed to save delivery quantities');
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleStatusChange(order, nextStatus) {
    if (!isAdmin) return;

    const id = order._id || order.orderId;
    const labelId = order.orderId || id;

    setBusyId(id);

    try {
      const response = await authFetch(
        `/api/orders/${encodeURIComponent(id)}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: nextStatus,
            adminOverride: isAdmin,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to update status');
      }

      setOrders((previous) =>
        previous.map((item) =>
          (item._id || item.orderId) === id
            ? { ...item, status: data.status }
            : item
        )
      );

      if (
        selectedOrder &&
        (selectedOrder._id || selectedOrder.orderId) === id
      ) {
        setSelectedOrder((previous) => ({
          ...previous,
          status: data.status,
        }));
      }

      toast.success(`Order ${labelId} marked ${data.status}`);
    } catch (error) {
      toast.error(error.message || 'Failed to update status');
    } finally {
      setBusyId('');
    }
  }

  async function handleDeleteOrder() {
    if (!isAdmin || !deleteOrderConfirm || deletingOrderId) return;

    const id = deleteOrderConfirm._id || deleteOrderConfirm.orderId;
    const labelId = deleteOrderConfirm.orderId || id;

    if (!id) {
      toast.error('Order ID not found.');
      return;
    }

    setDeletingOrderId(id);

    try {
      // Soft delete: the order is moved to the Recycle Bin, not erased.
      const response = await authFetch(
        `/api/orders/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );

      let data = {};

      try {
        data = await response.json();
      } catch {
        // The endpoint may return an empty response body.
      }

      if (!response.ok) {
        throw new Error(
          data.message || 'Failed to move order to Recycle Bin'
        );
      }

      if (
        selectedOrder &&
        (selectedOrder._id || selectedOrder.orderId) === id
      ) {
        setSelectedOrder(null);
      }

      setDeleteOrderConfirm(null);
      toast.success(`Order ${labelId} moved to Recycle Bin.`);
      await fetchOrders();
    } catch (error) {
      toast.error(error.message || 'Failed to move order to Recycle Bin');
    } finally {
      setDeletingOrderId('');
    }
  }

  function resetFilters() {
    setSearchInput('');
    setSearch('');
    setVendorId('');
    setStatus('');
    setCategory('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    search || vendorId || status || category || fromDate || toDate
  );

  const overDeliveredCountInDraft = draftProducts.filter((item) =>
    isItemOverDelivered(item.quantity, item.dispatchedQty)
  ).length;

  const previewOrderStatus = (() => {
    if (!selectedOrder) return 'Received';
    if (selectedOrder.status === 'Cancelled') return 'Cancelled';
    if (overDeliveredCountInDraft > 0) return 'Under Review';

    if (selectedOrder.status === 'Under Review' && !isAdmin) {
      return 'Under Review';
    }

    const allDelivered =
      draftProducts.length > 0 &&
      draftProducts.every((item) => {
        const ordered = Number(item.quantity);
        const sent = Number(item.dispatchedQty) || 0;

        return (
          Number.isFinite(ordered) &&
          ordered > 0 &&
          sent >= ordered
        );
      });

    const anyDispatched = draftProducts.some(
      (item) => (Number(item.dispatchedQty) || 0) > 0
    );

    if (allDelivered) return 'Completed';
    if (anyDispatched) return 'Dispatched';

    return selectedOrder.status || 'Received';
  })();

  const previewStaffStatus = getStaffFulfillmentLabel(
    selectedOrder,
    draftProducts
  );

  // Pending orders have at least one product with outstanding quantity.
  const displayedOrders = useMemo(() => {
    if (!isPendingView) return orders;

    return orders.filter((order) => {
      if (['Completed', 'Cancelled'].includes(order.status)) {
        return false;
      }

      const products = Array.isArray(order.products)
        ? order.products
        : [];

      return products.some((product) => {
        const ordered = Number(product.quantity) || 0;
        const dispatched = Number(product.dispatchedQty) || 0;

        return ordered > dispatched;
      });
    });
  }, [orders, isPendingView]);

  const stats = useMemo(() => {
    const activeCount = displayedOrders.filter(
      (order) =>
        !['Completed', 'Cancelled'].includes(order.status)
    ).length;

    const completedCount = displayedOrders.filter(
      (order) => order.status === 'Completed'
    ).length;

    const reviewCount = displayedOrders.filter(isOrderFlaggedOrReview).length;

    return {
      activeCount,
      completedCount,
      reviewCount,
    };
  }, [displayedOrders]);

  const totalDraftQuantity = draftProducts.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0
  );

  const totalDraftDispatched = draftProducts.reduce(
    (sum, item) => sum + (Number(item.dispatchedQty) || 0),
    0
  );

  const totalDraftValue = draftProducts.reduce(
    (sum, item) => sum + (Number(item.totalPrice) || 0),
    0
  );

  function renderOrderStatus(order, isBusy) {
    const staffStatus = getStaffFulfillmentLabel(order);

    if (isAdmin) {
      return (
        <select
          value={order.status || 'Received'}
          disabled={isBusy}
          onChange={(event) =>
            handleStatusChange(order, event.target.value)
          }
          onClick={(event) => event.stopPropagation()}
          className={`max-w-full cursor-pointer rounded-full border px-2.5 py-1.5 text-[11px] font-bold outline-none disabled:opacity-50 ${
            STATUS_STYLES[order.status] || STATUS_STYLES.Received
          }`}
        >
          {ORDER_STATUSES.map((item) => (
            <option
              key={item}
              value={item}
              className="bg-white text-slate-900"
            >
              {item}
            </option>
          ))}
        </select>
      );
    }

    return (
      <span
        className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${
          STAFF_FULFILLMENT_STYLES[staffStatus]
        }`}
      >
        {staffStatus}
      </span>
    );
  }

  function renderOrderActions(order, compact = false) {
    const actionBtnClass =
      'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50';

    return (
      <div
        className={`flex flex-wrap items-center gap-2 ${
          compact ? 'justify-end' : ''
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => handleViewOrder(order)}
          className={`${actionBtnClass} bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950`}
        >
          <Icon name="eye" className="h-3.5 w-3.5" />
          View
        </button>

        {isOrderFlaggedOrReview(order) && (
          <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[10px] font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            Review Only
          </span>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={() => setDeleteOrderConfirm(order)}
            className={`${actionBtnClass} border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950`}
            aria-label={`Move order ${order.orderId || ''} to Recycle Bin`}
          >
            <Icon name="trash" className="h-3.5 w-3.5" />
            Delete
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-full bg-slate-50 p-3.5 text-slate-900 dark:bg-[#080d18] dark:text-slate-100 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Page Header */}
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-6 text-white shadow-xl sm:px-7 sm:py-8">
          <div className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full bg-indigo-600/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 right-1/3 h-64 w-64 rounded-full bg-blue-600/20 blur-3xl" />

          <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-200">
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                Order Management
              </div>

              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
                {isPendingView ? 'Pending Orders' : 'All Orders'}
              </h1>

              <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-400 sm:text-sm">
                {isPendingView
                  ? 'Track orders with outstanding quantities and monitor pending deliveries.'
                  : 'Manage orders, monitor fulfillment, and keep track of every delivery.'}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5">
                  {isPendingView
                    ? `${displayedOrders.length} pending on this page`
                    : `${total.toLocaleString('en-IN')} total records`}
                </span>

                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5">
                  {isAdmin ? 'Administrator access' : 'Staff access'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fetchOrders()}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/15 disabled:opacity-50"
              >
                <Icon name="refresh" className="h-4 w-4" />
                Refresh
              </button>

              <button
                type="button"
                onClick={() => navigate('/new-order')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-500"
              >
                <Icon name="plus" className="h-4 w-4" />
                Create Order
              </button>
            </div>
          </div>
        </section>

        {/* Overview Cards */}
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard
            label={isPendingView ? 'Pending Orders' : 'Total Orders'}
            value={
              isPendingView
                ? displayedOrders.length
                : total.toLocaleString('en-IN')
            }
            description="Matching current filters"
            icon="package"
            accent="indigo"
          />

          <StatCard
            label="Active Orders"
            value={stats.activeCount}
            description="On the current page"
            icon="refresh"
            accent="amber"
          />

          <StatCard
            label="Completed"
            value={stats.completedCount}
            description="On the current page"
            icon="package"
            accent="emerald"
          />

          <StatCard
            label="Needs Review"
            value={stats.reviewCount}
            description="Flagged or under review"
            icon="alert"
            accent="rose"
          />
        </section>

        {/* Search and Filters */}
        <section className={`${panelClass} p-4 sm:p-5`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search order ID, vendor, or product..."
                className={`${inputClass} pl-10 pr-10`}
              />

              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <div>
              <label className={labelClass}>Vendor</label>
              <select
                value={vendorId}
                onChange={(event) => {
                  setVendorId(event.target.value);
                  setPage(1);
                }}
                className={inputClass}
              >
                <option value="">All Vendors</option>

                {vendors.map((vendor, index) => {
                  const value =
                    vendor.vendorId ||
                    vendor._id ||
                    `vendor-${index}`;

                  const name =
                    vendor.name || vendor.vendorName || value;

                  return (
                    <option
                      key={value}
                      value={vendor.vendorId || vendor._id || name}
                    >
                      {name}
                      {vendor.vendorId ? ` (${vendor.vendorId})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className={labelClass}>Order Status</label>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                className={inputClass}
              >
                <option value="">All Statuses</option>
                <option value="Received,Under Review,Confirmed,In Process">
                  Active / In Progress
                </option>

                {ORDER_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Category</label>
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setPage(1);
                }}
                className={inputClass}
              >
                <option value="">All Categories</option>

                {CATEGORY_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setPage(1);
                }}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setPage(1);
                }}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Results Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              {isPendingView ? 'Pending Order Records' : 'Order Records'}
            </h2>

            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Showing {displayedOrders.length} records on this page
            </p>
          </div>

          <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            Page {page} of {pages}
          </span>
        </div>

        {/* Mobile Order Cards */}
        <section className="space-y-3 md:hidden">
          {loading ? (
            <div className={`${panelClass} py-14 text-center`}>
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
              <p className="mt-3 text-xs font-semibold text-slate-500">
                Loading orders...
              </p>
            </div>
          ) : displayedOrders.length === 0 ? (
            <div className={`${panelClass} px-5 py-14 text-center`}>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-900">
                <Icon name="package" className="h-6 w-6" />
              </div>

              <p className="mt-4 text-sm font-bold text-slate-800 dark:text-white">
                {isPendingView
                  ? 'No pending orders found'
                  : 'No orders found'}
              </p>

              <p className="mt-1 text-xs text-slate-400">
                Try changing your search or filters.
              </p>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            displayedOrders.map((order) => {
              const products = Array.isArray(order.products)
                ? order.products
                : [];

              const flagged = isOrderFlaggedOrReview(order);

              const totalQty =
                order.totalQuantity ??
                products.reduce(
                  (sum, product) =>
                    sum + (Number(product.quantity) || 0),
                  0
                );

              const sentQty =
                order.totalDispatchedQuantity ??
                products.reduce(
                  (sum, product) =>
                    sum + (Number(product.dispatchedQty) || 0),
                  0
                );

              const value =
                order.orderValue ??
                order.totalAmount ??
                products.reduce(
                  (sum, product) =>
                    sum + (Number(product.totalPrice) || 0),
                  0
                );

              return (
                <article
                  key={order._id || order.orderId}
                  onClick={() => handleViewOrder(order)}
                  className={`${panelClass} cursor-pointer overflow-hidden transition hover:border-indigo-200 dark:hover:border-indigo-900 ${
                    flagged
                      ? 'border-l-4 border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/10'
                      : ''
                  }`}
                >
                  <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-black text-slate-900 dark:text-white">
                          {order.orderId}
                        </p>

                        <p className="mt-1 truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {order.vendorName || 'Unknown Vendor'}
                        </p>

                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {order.vendorId} · {formatDate(order.orderDate)}
                        </p>
                      </div>

                      <div onClick={(event) => event.stopPropagation()}>
                        {renderOrderStatus(
                          order,
                          busyId === (order._id || order.orderId)
                        )}
                      </div>
                    </div>

                    {flagged && (
                      <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[10px] font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                        <Icon name="alert" className="h-3.5 w-3.5" />
                        Flagged for Admin Review
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          Items
                        </p>
                        <p className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                          {order.productCount ?? products.length}
                        </p>
                      </div>

                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          Sent / Total
                        </p>
                        <p className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                          {sentQty} / {totalQty || '—'}
                        </p>
                      </div>

                      {isAdmin && (
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                            Value
                          </p>
                          <p className="mt-1 text-sm font-black text-slate-900 dark:text-white">
                            {formatCurrency(value)}
                          </p>
                        </div>
                      )}
                    </div>

                    {products.length > 0 && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {products
                          .map((product) => product.description)
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    )}

                    {order.imageCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                        <Icon name="image" className="h-3.5 w-3.5" />
                        {order.imageCount} slip
                        {order.imageCount > 1 ? 's' : ''}
                      </span>
                    )}

                    <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                      {renderOrderActions(order, true)}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Desktop Orders Table */}
        <section className={`${panelClass} hidden overflow-hidden md:block`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70">
                  {[
                    'Order',
                    'Date',
                    'Vendor',
                    'Products & Quantity',
                    ...(isAdmin ? ['Order Value'] : []),
                    'Status',
                    'Actions',
                  ].map((heading) => (
                    <th
                      key={heading}
                      className={`px-4 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 ${
                        heading === 'Order Value' ? 'text-right' : ''
                      }`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 7 : 6}
                      className="py-16 text-center"
                    >
                      <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
                      <p className="mt-3 text-xs font-semibold text-slate-500">
                        Loading orders...
                      </p>
                    </td>
                  </tr>
                ) : displayedOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 7 : 6}
                      className="py-16 text-center"
                    >
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-900">
                        <Icon name="package" className="h-6 w-6" />
                      </div>

                      <p className="mt-3 text-sm font-bold text-slate-800 dark:text-white">
                        {isPendingView
                          ? 'No pending orders found'
                          : 'No orders found'}
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        Try adjusting your filters.
                      </p>
                    </td>
                  </tr>
                ) : (
                  displayedOrders.map((order) => {
                    const products = Array.isArray(order.products)
                      ? order.products
                      : [];

                    const flagged = isOrderFlaggedOrReview(order);

                    const totalQty =
                      order.totalQuantity ??
                      products.reduce(
                        (sum, product) =>
                          sum + (Number(product.quantity) || 0),
                        0
                      );

                    const sentQty =
                      order.totalDispatchedQuantity ??
                      products.reduce(
                        (sum, product) =>
                          sum + (Number(product.dispatchedQty) || 0),
                        0
                      );

                    const value =
                      order.orderValue ??
                      order.totalAmount ??
                      products.reduce(
                        (sum, product) =>
                          sum + (Number(product.totalPrice) || 0),
                        0
                      );

                    return (
                      <tr
                        key={order._id || order.orderId}
                        onClick={() => handleViewOrder(order)}
                        className={`cursor-pointer transition hover:bg-indigo-50/40 dark:hover:bg-indigo-950/10 ${
                          flagged ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''
                        }`}
                      >
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-black text-slate-900 dark:text-white">
                              {order.orderId}
                            </span>

                            {flagged && (
                              <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                REVIEW
                              </span>
                            )}
                          </div>

                          {order.imageCount > 0 && (
                            <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                              <Icon name="image" className="h-3 w-3" />
                              {order.imageCount} slip(s)
                            </p>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs font-medium text-slate-500 dark:text-slate-400">
                          {formatDate(order.orderDate)}
                        </td>

                        <td className="max-w-48 px-4 py-4">
                          <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                            {order.vendorName || 'Unknown Vendor'}
                          </p>
                          <p className="mt-1 truncate text-[10px] text-slate-400">
                            {order.vendorId || '—'}
                          </p>
                        </td>

                        <td className="max-w-64 px-4 py-4">
                          <p className="whitespace-nowrap text-xs font-bold text-slate-800 dark:text-slate-200">
                            {order.productCount ?? products.length} item(s)
                            <span className="ml-1.5 font-medium text-slate-400">
                              · Sent {sentQty} / {totalQty || '—'}
                            </span>
                          </p>

                          <p className="mt-1 truncate text-[10px] text-slate-400">
                            {products
                              .slice(0, 2)
                              .map((product) => product.description)
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </td>

                        {isAdmin && (
                          <td className="whitespace-nowrap px-4 py-4 text-right text-xs font-black text-slate-900 dark:text-white">
                            {formatCurrency(value)}
                          </td>
                        )}

                        <td
                          className="whitespace-nowrap px-4 py-4"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {renderOrderStatus(
                            order,
                            busyId === (order._id || order.orderId)
                          )}
                        </td>

                        <td className="px-4 py-4">
                          {renderOrderActions(order)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3.5 dark:border-slate-800">
            <p className="text-[11px] text-slate-400">
              Displaying {displayedOrders.length} of {total} records
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage((current) => Math.max(1, current - 1))
                }
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                <Icon name="chevronLeft" className="h-3.5 w-3.5" />
                Previous
              </button>

              <span className="px-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {page} / {pages}
              </span>

              <button
                type="button"
                disabled={page >= pages || loading}
                onClick={() =>
                  setPage((current) => Math.min(pages, current + 1))
                }
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                Next
                <Icon name="chevronRight" className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Mobile Pagination */}
        {pages > 1 && (
          <div
            className={`${panelClass} flex items-center justify-between p-3 md:hidden`}
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() =>
                setPage((current) => Math.max(1, current - 1))
              }
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
            >
              Previous
            </button>

            <span className="text-xs font-bold text-slate-500">
              {page} / {pages}
            </span>

            <button
              type="button"
              disabled={page >= pages || loading}
              onClick={() =>
                setPage((current) => Math.min(pages, current + 1))
              }
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Order Details Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm"
          onClick={() => setSelectedOrder(null)}
        >
          <form
            onSubmit={handleSaveOrderEdits}
            onClick={(event) => event.stopPropagation()}
            className="flex h-full w-full max-w-5xl flex-col overflow-hidden border-l border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-[#080d18]"
          >
            {/* Drawer Header */}
            <div className="relative shrink-0 overflow-hidden border-b border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-950 sm:px-6">
              <div className="pointer-events-none absolute -right-16 -top-24 h-48 w-48 rounded-full bg-indigo-500/10 blur-3xl" />

              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Order Details
                    </span>

                    {isAdmin ? (
                      <StatusBadge status={previewOrderStatus} />
                    ) : (
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                          STAFF_FULFILLMENT_STYLES[previewStaffStatus]
                        }`}
                      >
                        {previewStaffStatus}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-1 truncate font-mono text-lg font-black text-slate-900 dark:text-white sm:text-xl">
                    {selectedOrder.orderId}
                  </h2>

                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                    {selectedOrder.vendorName} ({selectedOrder.vendorId}) ·{' '}
                    {formatDate(selectedOrder.orderDate)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!selectedOrderLocked && (
                    <button
                      type="submit"
                      disabled={savingOrder || detailLoading}
                      className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingOrder ? 'Saving...' : 'Save Delivery'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white"
                    aria-label="Close order details"
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {selectedOrderLocked && (
                <div className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                  <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-xs font-black">
                      Locked for Admin Review
                    </p>
                    <p className="mt-1 text-xs leading-relaxed">
                      This order is flagged and Under Review. Changes are
                      restricted to Admin users.
                    </p>
                  </div>
                </div>
              )}

              {detailLoading ? (
                <div className={`${panelClass} py-14 text-center`}>
                  <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
                  <p className="mt-3 text-xs font-semibold text-slate-500">
                    Loading order details...
                  </p>
                </div>
              ) : (
                <>
                  {/* Order Summary */}
                  <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      {
                        label: 'Line Items',
                        value: draftProducts.length,
                      },
                      {
                        label: 'Ordered Qty',
                        value: totalDraftQuantity,
                      },
                      {
                        label: 'Sent Qty',
                        value: totalDraftDispatched,
                      },
                      {
                        label: 'Order Value',
                        value: isAdmin
                          ? formatCurrency(totalDraftValue)
                          : '—',
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className={`${panelClass} p-3.5`}
                      >
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          {item.label}
                        </p>
                        <p className="mt-1.5 text-lg font-black text-slate-900 dark:text-white">
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </section>

                  {/* Order Slip Images */}
                  <section className={`${panelClass} overflow-hidden`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
                      <div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">
                          Order Slip Images
                        </h3>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {selectedOrder.images?.length || 0} attachment(s)
                        </p>
                      </div>

                      {activeImageUrl && !imageLoadError && (
                        <a
                          href={activeImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300"
                        >
                          Open Full Size ↗
                        </a>
                      )}
                    </div>

                    <div className="space-y-3 p-4">
                      {Array.isArray(selectedOrder.images) &&
                      selectedOrder.images.length > 0 ? (
                        <>
                          {selectedOrder.images.length > 1 && (
                            <div className="flex flex-wrap gap-2">
                              {selectedOrder.images.map((image, index) => {
                                const url = getSlipImageUrl(image, apiBase);
                                const active = activeImageUrl === url;

                                return (
                                  <button
                                    key={
                                      image?._id ||
                                      image?.filename ||
                                      image?.path ||
                                      index
                                    }
                                    type="button"
                                    onClick={() => {
                                      setImageLoadError(false);
                                      setActiveImageUrl(url);
                                    }}
                                    className={`max-w-full truncate rounded-lg border px-3 py-2 text-[10px] font-bold transition ${
                                      active
                                        ? 'border-indigo-600 bg-indigo-600 text-white'
                                        : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                    }`}
                                  >
                                    {image?.originalName ||
                                      image?.filename ||
                                      `Slip ${index + 1}`}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex min-h-48 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                            {activeImageUrl && !imageLoadError ? (
                              <AuthenticatedImage
                                src={activeImageUrl}
                                alt="Order slip"
                                onLoad={() => setImageLoadError(false)}
                                onError={() => setImageLoadError(true)}
                                className="max-h-[420px] w-auto max-w-full rounded-lg object-contain"
                              />
                            ) : (
                              <div className="py-8 text-center">
                                <Icon
                                  name="image"
                                  className="mx-auto h-8 w-8 text-slate-300"
                                />
                                <p className="mt-3 text-xs text-slate-500">
                                  Unable to load slip image preview.
                                </p>
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="py-8 text-center">
                          <Icon
                            name="image"
                            className="mx-auto h-8 w-8 text-slate-300"
                          />
                          <p className="mt-2 text-xs text-slate-400">
                            No slip image attached to this order.
                          </p>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Order Notes */}
                  <section className={`${panelClass} p-4`}>
                    <label className={labelClass}>Order Notes</label>
                    <input
                      type="text"
                      value={draftNotes}
                      disabled={selectedOrderLocked}
                      onChange={(event) => setDraftNotes(event.target.value)}
                      placeholder="General delivery or order notes..."
                      className={`${inputClass} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-900`}
                    />
                  </section>

                  {/* Line Items */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white">
                          Line Items & Delivery
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Update sent quantities and delivery remarks.
                        </p>
                      </div>

                      {overDeliveredCountInDraft > 0 && (
                        <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[10px] font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                          {overDeliveredCountInDraft} item(s) require review
                        </span>
                      )}
                    </div>

                    {/* Mobile Product Cards */}
                    <div className="space-y-3 md:hidden">
                      {draftProducts.map((item, index) => {
                        const overDelivered = isItemOverDelivered(
                          item.quantity,
                          item.dispatchedQty
                        );

                        return (
                          <div
                            key={item._key}
                            className={`rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-950 ${
                              overDelivered
                                ? 'border-rose-300 dark:border-rose-900'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Item {index + 1}
                                </p>
                                <h4 className="mt-1 break-words text-sm font-black text-slate-900 dark:text-white">
                                  {item.description || 'Unnamed Product'}
                                </h4>
                                <p className="mt-1 text-[10px] text-slate-500">
                                  {[
                                    item.category,
                                    item.size,
                                    item.density,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || '—'}
                                </p>
                              </div>

                              <span
                                className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-bold ${
                                  overDelivered
                                    ? 'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300'
                                    : DELIVERY_STYLES[item.deliveryStatus]
                                }`}
                              >
                                {overDelivered
                                  ? 'Over Sent'
                                  : item.deliveryStatus}
                              </span>
                            </div>

                            {overDelivered && (
                              <div className="mt-3 rounded-lg bg-rose-50 p-2 text-[10px] font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                                Sent quantity exceeds ordered quantity. Admin
                                review required.
                              </div>
                            )}

                            <div className="mt-4 grid grid-cols-2 gap-3">
                              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                  Ordered Qty
                                </p>
                                <p className="mt-1 text-base font-black text-slate-900 dark:text-white">
                                  {item.quantity ?? '—'}{' '}
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    {item.unit}
                                  </span>
                                </p>
                              </div>

                              <div>
                                <label className={labelClass}>Sent Qty</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.dispatchedQty}
                                  disabled={selectedOrderLocked}
                                  onChange={(event) =>
                                    handleSentQtyChange(
                                      index,
                                      event.target.value
                                    )
                                  }
                                  className={`${inputClass} text-right font-bold ${
                                    overDelivered
                                      ? 'border-rose-400 text-rose-700 dark:border-rose-700 dark:text-rose-300'
                                      : ''
                                  }`}
                                />
                              </div>
                            </div>

                            <div className="mt-3">
                              <label className={labelClass}>
                                Delivery / Shortfall Remarks
                              </label>
                              <input
                                type="text"
                                value={item.deliveryRemarks}
                                disabled={selectedOrderLocked}
                                placeholder="Enter remarks..."
                                onChange={(event) =>
                                  handleRemarksChange(
                                    index,
                                    event.target.value
                                  )
                                }
                                className={inputClass}
                              />
                            </div>

                            {isAdmin && (
                              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] dark:border-slate-800">
                                <span className="text-slate-500">
                                  Rate: {formatCurrency(item.rate)}
                                </span>
                                <span className="font-black text-slate-900 dark:text-white">
                                  Total: {formatCurrency(item.totalPrice)}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Product Table */}
                    <div
                      className={`${panelClass} hidden overflow-hidden md:block`}
                    >
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
                              {[
                                '#',
                                'Product',
                                'Ordered',
                                'Sent Qty',
                                'Delivery Status',
                                'Remarks',
                                ...(isAdmin ? ['Rate', 'Total'] : []),
                              ].map((heading) => (
                                <th
                                  key={heading}
                                  className={`px-3 py-3 text-[9px] font-black uppercase tracking-wider text-slate-400 ${
                                    [
                                      'Ordered',
                                      'Sent Qty',
                                      'Rate',
                                      'Total',
                                    ].includes(heading)
                                      ? 'text-right'
                                      : ''
                                  }`}
                                >
                                  {heading}
                                </th>
                              ))}
                            </tr>
                          </thead>

                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {draftProducts.map((item, index) => {
                              const overDelivered = isItemOverDelivered(
                                item.quantity,
                                item.dispatchedQty
                              );

                              return (
                                <tr
                                  key={item._key}
                                  className={
                                    overDelivered
                                      ? 'bg-rose-50/60 dark:bg-rose-950/10'
                                      : ''
                                  }
                                >
                                  <td className="px-3 py-3 text-slate-400">
                                    {index + 1}
                                  </td>

                                  <td className="max-w-56 px-3 py-3">
                                    <p className="break-words font-bold text-slate-800 dark:text-slate-200">
                                      {item.description}
                                    </p>
                                    <p className="mt-1 text-[10px] text-slate-400">
                                      {[
                                        item.category,
                                        item.size,
                                        item.density,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || '—'}
                                    </p>
                                    {overDelivered && (
                                      <p className="mt-1 text-[9px] font-bold text-rose-600 dark:text-rose-400">
                                        Exceeds ordered quantity
                                      </p>
                                    )}
                                  </td>

                                  <td className="whitespace-nowrap px-3 py-3 text-right font-bold text-slate-700 dark:text-slate-300">
                                    {item.quantity ?? '—'} {item.unit}
                                  </td>

                                  <td className="px-3 py-3 text-right">
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={item.dispatchedQty}
                                      disabled={selectedOrderLocked}
                                      onChange={(event) =>
                                        handleSentQtyChange(
                                          index,
                                          event.target.value
                                        )
                                      }
                                      className={`w-24 rounded-lg border bg-white px-2.5 py-2 text-right font-bold text-slate-900 outline-none focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-100 disabled:text-slate-400 dark:bg-slate-900 dark:text-white dark:disabled:bg-slate-900 ${
                                        overDelivered
                                          ? 'border-rose-400 focus:border-rose-500'
                                          : 'border-slate-200 focus:border-indigo-400 dark:border-slate-700'
                                      }`}
                                    />
                                  </td>

                                  <td className="whitespace-nowrap px-3 py-3">
                                    <span
                                      className={`inline-flex rounded-full border px-2 py-1 text-[9px] font-bold ${
                                        overDelivered
                                          ? 'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300'
                                          : DELIVERY_STYLES[item.deliveryStatus]
                                      }`}
                                    >
                                      {overDelivered
                                        ? 'Over Sent'
                                        : item.deliveryStatus}
                                    </span>
                                  </td>

                                  <td className="px-3 py-3">
                                    <input
                                      type="text"
                                      value={item.deliveryRemarks}
                                      disabled={selectedOrderLocked}
                                      placeholder="Add remarks..."
                                      onChange={(event) =>
                                        handleRemarksChange(
                                          index,
                                          event.target.value
                                        )
                                      }
                                      className="w-full min-w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:disabled:bg-slate-900"
                                    />
                                  </td>

                                  {isAdmin && (
                                    <>
                                      <td className="whitespace-nowrap px-3 py-3 text-right text-slate-500">
                                        {formatCurrency(item.rate)}
                                      </td>
                                      <td className="whitespace-nowrap px-3 py-3 text-right font-black text-slate-900 dark:text-white">
                                        {formatCurrency(item.totalPrice)}
                                      </td>
                                    </>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>

            {/* Drawer Footer */}
            {!detailLoading && (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950 sm:px-6">
                <p className="text-[10px] text-slate-400">
                  {draftProducts.length} line item(s) · {totalDraftDispatched}{' '}
                  / {totalDraftQuantity} quantity sent
                </p>

                <div className="flex items-center gap-2">
                  {!selectedOrderLocked && (
                    <button
                      type="submit"
                      disabled={savingOrder}
                      className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingOrder ? 'Saving...' : 'Save Changes'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Move to Recycle Bin Confirmation */}
      {deleteOrderConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!deletingOrderId) setDeleteOrderConfirm(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-order-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-950 sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                <Icon name="trash" className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <h2
                  id="delete-order-title"
                  className="text-base font-black text-slate-900 dark:text-white"
                >
                  Move this order to Recycle Bin?
                </h2>

                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Order{' '}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {deleteOrderConfirm.orderId ||
                      deleteOrderConfirm._id ||
                      'this order'}
                  </span>{' '}
                  will be moved to the Recycle Bin. You can restore it from
                  there at any time.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={Boolean(deletingOrderId)}
                onClick={() => setDeleteOrderConfirm(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={Boolean(deletingOrderId)}
                onClick={handleDeleteOrder}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
                {deletingOrderId ? 'Moving...' : 'Move to Recycle Bin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}