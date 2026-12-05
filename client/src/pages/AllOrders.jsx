import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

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
  'In Process': 'bg-indigo-50 text-indigo-800 border-slate-200',
  Dispatched: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
};

const STAFF_FULFILLMENT_STYLES = {
  Dispatched: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Partial Delivered': 'bg-amber-50 text-amber-800 border-amber-200',
  Pending: 'bg-slate-100 text-slate-700 border-slate-200',
};

const DELIVERY_STYLES = {
  'Not Delivered': 'bg-slate-100 text-slate-700 border-slate-200',
  Partial: 'bg-amber-50 text-amber-800 border-amber-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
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
  return products.some((p) => isItemOverDelivered(p.quantity, p.dispatchedQty));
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

  if (products.length === 0) {
    return 'Pending';
  }

  const allItemsDelivered = products.every((p) => {
    const ordered = Number(p.quantity);
    const sent = Number(p.dispatchedQty) || 0;
    return Number.isFinite(ordered) && ordered > 0 && sent >= ordered;
  });

  if (allItemsDelivered) {
    return 'Dispatched';
  }

  const anyDispatched = products.some((p) => (Number(p.dispatchedQty) || 0) > 0);
  if (anyDispatched) {
    return 'Partial Delivered';
  }

  return 'Pending';
}

function getSlipImageUrl(img) {
  if (!img) return '';
  if (typeof img === 'string') {
    if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('data:')) {
      return img;
    }
    return `${API_BASE}${img.startsWith('/') ? '' : '/'}${img}`;
  }
  const raw = img.url || img.path || img.filename || img.fileName || img.name || '';
  if (!raw) return '';
  if (
    String(raw).startsWith('http://') ||
    String(raw).startsWith('https://') ||
    String(raw).startsWith('data:')
  ) {
    return String(raw);
  }
  if (String(raw).startsWith('/api/')) {
    return `${API_BASE}${raw}`;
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
  return `${API_BASE}/api/uploads/${encodedPath}`;
}

function normalizeDraftProducts(products = []) {
  return products.map((p, idx) => {
    const dispatchedQty = p.dispatchedQty ?? 0;
    return {
      _key: p._id || `line-${idx}`,
      description: p.description ?? '',
      category: p.category ?? '',
      size: p.size ?? '',
      density: p.density ?? '',
      quantity: p.quantity ?? null,
      dispatchedQty,
      deliveryStatus: computeDeliveryStatus(p.quantity, dispatchedQty),
      deliveryRemarks: p.deliveryRemarks ?? '',
      unit: p.unit ?? '',
      rate: p.rate ?? null,
      rateSource: p.rateSource ?? 'none',
      rateRef: p.rateRef ?? null,
      totalPrice: p.totalPrice ?? null,
      imageId: p.imageId ?? null,
      ocr: p.ocr ?? undefined,
    };
  });
}

function confirmActionToast(message, confirmLabel, onConfirm) {
  let settled = false;
  const finish = (fn) => {
    if (settled) return;
    settled = true;
    fn?.();
  };

  toast.warn(
    ({ closeToast }) => (
      <div className="space-y-2.5">
        <p className="text-sm font-medium text-slate-900">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => finish(closeToast)}
            className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 rounded hover:bg-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              finish(() => {
                closeToast();
                onConfirm();
              })
            }
            className="px-2.5 py-1 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700 cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    ),
    {
      autoClose: false,
      closeOnClick: false,
      draggable: false,
      onClose: () => finish(null),
    }
  );
}

export default function AllOrders({ view = 'all' }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const isRecycleBin = view === 'recycle-bin';
  const isPendingView = view === 'pending';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [status, setStatus] = useState(
    isPendingView ? 'Received,Under Review,Confirmed,In Process' : ''
  );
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

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [draftNotes, setDraftNotes] = useState('');
  const [draftProducts, setDraftProducts] = useState([]);
  const [activeImageUrl, setActiveImageUrl] = useState('');
  const [imageLoadError, setImageLoadError] = useState(false);

  useEffect(() => {
    setSelectedOrder(null);
    setPage(1);
    if (isPendingView) {
      setStatus('Received,Under Review,Confirmed,In Process');
    } else if (isRecycleBin) {
      setStatus('');
    }
  }, [view, isPendingView, isRecycleBin]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let ignore = false;
    async function loadVendors() {
      try {
        const res = await fetch(`${API_BASE}/api/vendors?limit=500`);
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.vendors)
            ? data.vendors
            : Array.isArray(data?.items)
              ? data.items
              : [];
        if (!ignore) setVendors(list);
      } catch {
        // Non-blocking filter load
      }
    }
    loadVendors();
    return () => {
      ignore = true;
    };
  }, []);

  const fetchOrders = useCallback(
    async (signal) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('page', String(page));
        params.set('limit', String(limit));
        if (isRecycleBin) {
          params.set('view', 'recycle-bin');
          params.set('deleted', 'true');
        } else if (isPendingView) {
          params.set('view', 'pending');
        }
        if (search) params.set('search', search);
        if (vendorId) params.set('vendorId', vendorId);
        if (status && !isRecycleBin) params.set('status', status);
        if (category) params.set('category', category);
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);

        const res = await fetch(`${API_BASE}/api/orders?${params.toString()}`, {
          signal,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Failed to load orders');
        setOrders(Array.isArray(data.items) ? data.items : []);
        setTotal(Number(data.total) || 0);
        setPages(Math.max(Number(data.pages) || Number(data.totalPages) || 1, 1));
      } catch (err) {
        if (err.name !== 'AbortError') {
          toast.error(err.message || 'Failed to load orders');
        }
      } finally {
        setLoading(false);
      }
    },
    [page, limit, isRecycleBin, isPendingView, search, vendorId, status, category, fromDate, toDate]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchOrders(controller.signal);
    return () => controller.abort();
  }, [fetchOrders]);

  function openOrderInDrawer(orderData) {
    setSelectedOrder(orderData);
    setDraftNotes(orderData.notes || '');
    setDraftProducts(normalizeDraftProducts(orderData.products || []));
    setImageLoadError(false);
    const firstImg = Array.isArray(orderData.images) ? orderData.images[0] : null;
    setActiveImageUrl(getSlipImageUrl(firstImg));
  }

  async function handleViewOrder(order) {
    openOrderInDrawer(order);
    setDetailLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(order._id || order.orderId)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to load order details');
      }
      openOrderInDrawer(data);
    } catch (err) {
      toast.error(err.message || 'Failed to load order details');
    } finally {
      setDetailLoading(false);
    }
  }

  const selectedOrderLocked =
    isOrderFlaggedOrReview(selectedOrder) && !isAdmin;

  function handleSentQtyChange(index, rawValue) {
    if (selectedOrderLocked) return;
    setDraftProducts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const deliveryStatus = computeDeliveryStatus(item.quantity, rawValue);
        return {
          ...item,
          dispatchedQty: rawValue,
          deliveryStatus,
        };
      })
    );
  }

  function handleRemarksChange(index, value) {
    if (selectedOrderLocked) return;
    setDraftProducts((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, deliveryRemarks: value } : item
      )
    );
  }

  async function handleSaveOrderEdits(e) {
    e.preventDefault();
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
        const sent = rest.dispatchedQty === '' ? 0 : Number(rest.dispatchedQty);
        return {
          ...rest,
          dispatchedQty: sent,
          deliveryStatus: computeDeliveryStatus(rest.quantity, sent),
        };
      });

      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(id)}`,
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
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save delivery quantities');
      }

      openOrderInDrawer(data);

      const overCount = (data.products || []).filter((p) =>
        isItemOverDelivered(p.quantity, p.dispatchedQty)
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
    } catch (err) {
      toast.error(err.message || 'Failed to save delivery quantities');
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleStatusChange(order, nextStatus) {
    if (!isAdmin) return;
    const id = order._id || order.orderId;
    const labelId = order.orderId || id;
    if (isOrderFlaggedOrReview(order) && !isAdmin) {
      toast.error(
        `Order ${labelId} is flagged and Under Review. Only an Admin can change its status.`
      );
      return;
    }

    setBusyId(id);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(id)}/status`,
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update status');
      setOrders((prev) =>
        prev.map((item) =>
          (item._id || item.orderId) === id ? { ...item, status: data.status } : item
        )
      );
      if (selectedOrder && (selectedOrder._id || selectedOrder.orderId) === id) {
        setSelectedOrder((prev) => ({ ...prev, status: data.status }));
      }
      toast.success(`Order ${labelId} marked ${data.status}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    } finally {
      setBusyId('');
    }
  }

  async function executeMoveToBin(order) {
    if (!isAdmin) return;
    const id = order._id || order.orderId;
    const labelId = order.orderId || id;
    setBusyId(id);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to move order to Recycle Bin');
      }
      if (selectedOrder && (selectedOrder._id || selectedOrder.orderId) === id) {
        setSelectedOrder(null);
      }
      toast.info(`Order ${labelId} moved to Recycle Bin`);
      await fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Failed to move order to Recycle Bin');
    } finally {
      setBusyId('');
    }
  }

  function handleMoveToBin(order) {
    if (!isAdmin) return;
    const labelId = order.orderId || order._id;
    if (isOrderFlaggedOrReview(order)) {
      toast.warn(
        `Order ${labelId} is flagged / Under Review and cannot be deleted.`
      );
      return;
    }
    confirmActionToast(
      `Move order ${labelId} to Recycle Bin?`,
      'Move to Bin',
      () => executeMoveToBin(order)
    );
  }

  async function handleRestore(order) {
    if (!isAdmin) return;
    const id = order._id || order.orderId;
    const labelId = order.orderId || id;
    setBusyId(id);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(id)}/restore`,
        {
          method: 'POST',
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to restore order');
      if (selectedOrder && (selectedOrder._id || selectedOrder.orderId) === id) {
        setSelectedOrder(null);
      }
      toast.success(`Order ${labelId} restored`);
      await fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Failed to restore order');
    } finally {
      setBusyId('');
    }
  }

  async function executeDeletePermanent(order) {
    if (!isAdmin) return;
    const id = order._id || order.orderId;
    const labelId = order.orderId || id;
    setBusyId(id);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(id)}/permanent`,
        {
          method: 'DELETE',
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to delete permanently');
      if (selectedOrder && (selectedOrder._id || selectedOrder.orderId) === id) {
        setSelectedOrder(null);
      }
      toast.success(`Order ${labelId} permanently deleted`);
      await fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Failed to delete permanently');
    } finally {
      setBusyId('');
    }
  }

  function handleDeletePermanent(order) {
    if (!isAdmin) return;
    const labelId = order.orderId || order._id;
    if (isOrderFlaggedOrReview(order)) {
      toast.warn(
        `Order ${labelId} is flagged / Under Review and cannot be permanently deleted.`
      );
      return;
    }
    confirmActionToast(
      `Permanently delete order ${labelId}? This cannot be undone.`,
      'Delete Forever',
      () => executeDeletePermanent(order)
    );
  }

  function resetFilters() {
    setSearchInput('');
    setSearch('');
    setVendorId('');
    setStatus(isPendingView ? 'Received,Under Review,Confirmed,In Process' : '');
    setCategory('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  const pageTitle = isRecycleBin
    ? 'Recycle Bin'
    : isPendingView
    ? 'Pending Orders'
    : 'All Orders';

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
        return Number.isFinite(ordered) && ordered > 0 && sent >= ordered;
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

  const hasActiveFilters = Boolean(
    search || vendorId || status || category || fromDate || toDate
  );

  const mainTableColSpan = isAdmin ? 7 : 6;

  return (
    <div className="p-3.5 sm:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">
            {pageTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {total} {total === 1 ? 'order' : 'orders'} found
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/new-order')}
          className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition cursor-pointer"
        >
          + New Order
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400 text-sm">
              🔍
            </span>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Order ID, vendor, or item..."
              className="w-full pl-9 pr-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 bg-slate-50/70 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute inset-y-0 right-2.5 flex items-center text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="shrink-0 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-2.5">
          <select
            value={vendorId}
            onChange={(e) => {
              setVendorId(e.target.value);
              setPage(1);
            }}
            className="w-full lg:w-auto px-3 py-2 lg:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          >
            <option value="">All Vendors ({vendors.length})</option>
            {vendors.map((v, i) => {
              const val = v.vendorId || v._id || `vendor-${i}`;
              const label = v.name || v.vendorName || val;
              return (
                <option key={val} value={v.vendorId || v._id || label}>
                  {label}
                  {v.vendorId ? ` (${v.vendorId})` : ''}
                </option>
              );
            })}
          </select>

          {isAdmin && (
            <select
              value={status}
              disabled={isRecycleBin}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full lg:w-auto px-3 py-2 lg:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="">All Statuses</option>
              <option value="Received,Under Review,Confirmed,In Process">
                Active / Pending Fulfillment
              </option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="w-full lg:w-auto px-3 py-2 lg:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          >
            <option value="">All Categories</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 lg:ml-auto text-xs text-slate-500">
            <label className="flex flex-col sm:flex-row sm:items-center gap-1">
              <span>From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-auto px-2 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
              />
            </label>
            <label className="flex flex-col sm:flex-row sm:items-center gap-1">
              <span>To</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-auto px-2 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Mobile Card List (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl py-10 text-center text-sm text-slate-500">
            Loading orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl py-10 text-center text-sm text-slate-500">
            No orders found.
          </div>
        ) : (
          orders.map((order) => {
            const id = order._id || order.orderId;
            const isBusy = busyId === id;
            const products = Array.isArray(order.products) ? order.products : [];
            const flaggedOrReview = isOrderFlaggedOrReview(order);
            const rowLocked = flaggedOrReview && !isAdmin;
            const totalQty =
              order.totalQuantity ??
              products.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
            const sentQty =
              order.totalDispatchedQuantity ??
              products.reduce((s, p) => s + (Number(p.dispatchedQty) || 0), 0);
            const value =
              order.orderValue ??
              order.totalAmount ??
              products.reduce((s, p) => s + (Number(p.totalPrice) || 0), 0);
            const staffStatus = getStaffFulfillmentLabel(order);

            return (
              <div
                key={order._id || id}
                onClick={() => handleViewOrder(order)}
                className={`border rounded-xl p-4 space-y-3 shadow-2xs active:bg-slate-50 cursor-pointer ${
                  flaggedOrReview
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {order.orderId}
                      </span>
                      <span className="text-xs text-slate-500">
                        · {formatDate(order.orderDate)}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-800 truncate mt-1">
                      {order.vendorName}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({order.vendorId})
                      </span>
                    </div>
                  </div>

                  <div
                    className="shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isRecycleBin ? (
                      <span className="inline-flex px-2.5 py-0.5 text-[11px] font-medium rounded-full border bg-slate-100 text-slate-600 border-slate-200">
                        In Bin
                      </span>
                    ) : isAdmin ? (
                      <select
                        value={order.status || 'Received'}
                        disabled={isBusy}
                        onChange={(e) =>
                          handleStatusChange(order, e.target.value)
                        }
                        className={`px-2 py-1 text-[11px] font-medium rounded-full border cursor-pointer ${
                          STATUS_STYLES[order.status] ||
                          'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option
                            key={st}
                            value={st}
                            className="bg-white text-slate-900"
                          >
                            {st}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        className={`inline-flex px-2.5 py-0.5 text-[11px] font-medium rounded-full border ${
                          STAFF_FULFILLMENT_STYLES[staffStatus] ||
                          'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {staffStatus}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {order.productCount ?? products.length} item(s) · Sent{' '}
                    <strong className="text-slate-900">{sentQty}</strong> /{' '}
                    {totalQty || '—'}
                  </span>
                  {isAdmin && (
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(value)}
                    </span>
                  )}
                </div>

                {products.length > 0 && (
                  <p className="text-xs text-slate-500 line-clamp-1">
                    {products
                      .map((p) => p.description)
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}

                {(flaggedOrReview || order.imageCount > 0) && (
                  <div className="flex flex-wrap gap-1.5">
                    {flaggedOrReview && (
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200 rounded">
                        Flagged · Under Review
                      </span>
                    )}
                    {order.imageCount > 0 && (
                      <span className="inline-block px-2 py-0.5 text-[10px] bg-slate-100 text-slate-600 rounded">
                        {order.imageCount} slip{order.imageCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                )}

                <div
                  className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleViewOrder(order)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    {rowLocked ? 'View (Locked)' : 'View & Delivery'}
                  </button>

                  {!flaggedOrReview && isAdmin && !isRecycleBin && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleMoveToBin(order)}
                      className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg disabled:opacity-50"
                    >
                      {isBusy ? 'Moving...' : 'Move to Bin'}
                    </button>
                  )}

                  {!flaggedOrReview && isAdmin && isRecycleBin && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRestore(order)}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg disabled:opacity-50"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeletePermanent(order)}
                        className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg disabled:opacity-50"
                      >
                        Delete Forever
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-3">Order ID</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Vendor</th>
                <th className="py-3 px-3">Items & Sent Qty</th>
                {isAdmin && (
                  <th className="py-3 px-3 text-right">Order Value</th>
                )}
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={mainTableColSpan} className="py-12 text-center text-slate-500">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={mainTableColSpan} className="py-12 text-center text-slate-500">
                    No orders found.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const id = order._id || order.orderId;
                  const isBusy = busyId === id;
                  const products = Array.isArray(order.products) ? order.products : [];
                  const flaggedOrReview = isOrderFlaggedOrReview(order);
                  const rowLocked = flaggedOrReview && !isAdmin;
                  const totalQty =
                    order.totalQuantity ??
                    products.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
                  const sentQty =
                    order.totalDispatchedQuantity ??
                    products.reduce((s, p) => s + (Number(p.dispatchedQty) || 0), 0);
                  const value =
                    order.orderValue ??
                    order.totalAmount ??
                    products.reduce((s, p) => s + (Number(p.totalPrice) || 0), 0);
                  const staffStatus = getStaffFulfillmentLabel(order);

                  return (
                    <tr
                      key={order._id || id}
                      onClick={() => handleViewOrder(order)}
                      className={`cursor-pointer transition ${
                        flaggedOrReview
                          ? 'bg-rose-50/60 hover:bg-rose-50'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3.5 px-3 font-mono font-medium text-slate-900">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{order.orderId}</span>
                          {flaggedOrReview && (
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-rose-100 text-rose-800 border border-rose-200 rounded">
                              Flagged
                            </span>
                          )}
                          {order.imageCount > 0 && (
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-sans bg-slate-100 text-slate-600 rounded">
                              {order.imageCount} slip{order.imageCount > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {formatDate(order.orderDate)}
                      </td>
                      <td className="py-3.5 px-3 max-w-48">
                        <div className="font-medium text-slate-900 truncate">
                          {order.vendorName}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {order.vendorId}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 max-w-56">
                        <div className="text-slate-800 whitespace-nowrap">
                          {order.productCount ?? products.length} item(s) · Sent{' '}
                          <strong>{sentQty}</strong> / {totalQty || '—'}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {products
                            .slice(0, 2)
                            .map((p) => p.description)
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="py-3.5 px-3 text-right font-medium text-slate-900 whitespace-nowrap">
                          {formatCurrency(value)}
                        </td>
                      )}
                      <td
                        className="py-3.5 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isRecycleBin ? (
                          <span className="inline-flex px-2 py-0.5 text-xs font-medium rounded-full border bg-slate-100 text-slate-600 border-slate-200">
                            In Bin
                          </span>
                        ) : isAdmin ? (
                          <select
                            value={order.status || 'Received'}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleStatusChange(order, e.target.value)
                            }
                            className={`px-2 py-1 text-xs font-medium rounded-full border cursor-pointer ${
                              STATUS_STYLES[order.status] ||
                              'bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st} className="bg-white text-slate-900">
                                {st}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${
                              STAFF_FULFILLMENT_STYLES[staffStatus] ||
                              'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {staffStatus}
                          </span>
                        )}
                      </td>
                      <td
                        className="py-3.5 px-3 text-right whitespace-nowrap space-x-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleViewOrder(order)}
                          className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          {rowLocked ? 'View' : 'View & Delivery'}
                        </button>
                        {flaggedOrReview ? (
                          <span
                            title="Flagged / Under Review: deletion is blocked"
                            className="inline-flex px-2 py-1 text-xs font-medium text-rose-800 bg-rose-100 border border-rose-200 rounded-md"
                          >
                            Review Only
                          </span>
                        ) : !isRecycleBin ? (
                          isAdmin && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMoveToBin(order)}
                              className="px-2 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md disabled:opacity-50"
                            >
                              {isBusy ? 'Moving...' : 'Move to Bin'}
                            </button>
                          )
                        ) : (
                          isAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRestore(order)}
                                className="px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md disabled:opacity-50"
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeletePermanent(order)}
                                className="px-2 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md disabled:opacity-50"
                              >
                                Delete Forever
                              </button>
                            </>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pages > 1 && (
        <div className="bg-white border border-slate-200 rounded-xl flex items-center justify-between px-4 py-3 text-xs sm:text-sm">
          <span>
            Page <strong>{page}</strong> of <strong>{pages}</strong>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pages || loading}
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          onClick={() => setSelectedOrder(null)}
        >
          <form
            onSubmit={handleSaveOrderEdits}
            className="w-full max-w-5xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-semibold text-slate-900 font-mono">
                    {selectedOrder.orderId}
                  </h2>
                  {isAdmin ? (
                    <span
                      className={`px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                        STATUS_STYLES[previewOrderStatus] ||
                        'bg-slate-100 text-slate-800 border-slate-200'
                      }`}
                    >
                      {previewOrderStatus}
                    </span>
                  ) : (
                    <span
                      className={`px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                        STAFF_FULFILLMENT_STYLES[previewStaffStatus] ||
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {previewStaffStatus}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {selectedOrder.vendorName} ({selectedOrder.vendorId}) ·{' '}
                  {formatDate(selectedOrder.orderDate)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isRecycleBin && !selectedOrderLocked && (
                  <button
                    type="submit"
                    disabled={savingOrder}
                    className="px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                  >
                    {savingOrder ? 'Saving...' : 'Save Delivery'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-3 py-1.5 text-xs sm:text-sm text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 sm:space-y-6">
              {selectedOrderLocked && (
                <div className="p-3.5 text-sm text-rose-900 bg-rose-50 border border-rose-200 rounded-xl">
                  <strong>Locked for Admin Review:</strong> This order is flagged and
                  Under Review. Changes are restricted to Admin users.
                </div>
              )}

              {detailLoading ? (
                <p className="text-sm text-slate-500">Loading order details...</p>
              ) : (
                <>
                  <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Order Slip Images ({selectedOrder.images?.length || 0})
                      </h3>
                      {activeImageUrl && !imageLoadError && (
                        <a
                          href={activeImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-slate-700 hover:underline"
                        >
                          Open full size ↗
                        </a>
                      )}
                    </div>

                    {Array.isArray(selectedOrder.images) &&
                    selectedOrder.images.length > 0 ? (
                      <div className="space-y-3">
                        {selectedOrder.images.length > 1 && (
                          <div className="flex flex-wrap gap-2">
                            {selectedOrder.images.map((img, i) => {
                              const url = getSlipImageUrl(img);
                              const active = activeImageUrl === url;
                              return (
                                <button
                                  key={img?._id || img?.filename || img?.path || i}
                                  type="button"
                                  onClick={() => {
                                    setImageLoadError(false);
                                    setActiveImageUrl(url);
                                  }}
                                  className={`px-2.5 py-1 text-xs rounded-md border ${
                                    active
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-white text-slate-700 border-slate-300'
                                  }`}
                                >
                                  {img?.originalName || img?.filename || `Slip ${i + 1}`}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="bg-white border border-slate-200 rounded-lg p-2 flex justify-center">
                          {activeImageUrl && !imageLoadError ? (
                            <img
                              src={activeImageUrl}
                              alt="Order slip"
                              onLoad={() => setImageLoadError(false)}
                              onError={() => setImageLoadError(true)}
                              className="max-h-72 sm:max-h-80 w-auto object-contain rounded"
                            />
                          ) : (
                            <p className="py-6 text-xs text-slate-500">
                              Unable to load slip image preview ({activeImageUrl || 'missing path'}).
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No slip image attached to this order.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Order Notes
                    </label>
                    <input
                      type="text"
                      value={draftNotes}
                      disabled={isRecycleBin || selectedOrderLocked}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      placeholder="General delivery or order notes..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Line Items & Delivery Quantities ({draftProducts.length})
                      </h3>
                      {overDeliveredCountInDraft > 0 && (
                        <span className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                          {overDeliveredCountInDraft} item(s) exceed ordered qty — Flagged for Admin Review
                        </span>
                      )}
                    </div>

                    {/* Mobile Line Items (< md) */}
                    <div className="md:hidden space-y-2.5">
                      {draftProducts.map((item, idx) => {
                        const overDelivered = isItemOverDelivered(
                          item.quantity,
                          item.dispatchedQty
                        );

                        return (
                          <div
                            key={item._key}
                            className={`border rounded-xl p-3 space-y-2.5 text-xs ${
                              overDelivered
                                ? 'bg-rose-50/80 border-rose-300'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-slate-900">
                                  #{idx + 1} · {item.description}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {[item.category, item.size, item.density]
                                    .filter(Boolean)
                                    .join(' · ') || '—'}
                                </div>
                              </div>

                              <span
                                className={`shrink-0 inline-flex px-2 py-0.5 rounded-full border font-medium ${
                                  overDelivered
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : DELIVERY_STYLES[item.deliveryStatus] ||
                                      'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {overDelivered
                                  ? 'Over Sent (Review)'
                                  : item.deliveryStatus}
                              </span>
                            </div>

                            {overDelivered && (
                              <div className="px-2 py-1 text-[11px] font-semibold bg-rose-100 text-rose-800 rounded">
                                Admin Review: Sent ({item.dispatchedQty}) is greater than Ordered ({item.quantity})
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2.5 items-end">
                              <div>
                                <div className="text-[11px] text-slate-500">
                                  Ordered Qty
                                </div>
                                <div className="font-semibold text-slate-900 py-1">
                                  {item.quantity ?? '—'} {item.unit || ''}
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Sent Qty
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.dispatchedQty}
                                  disabled={isRecycleBin || selectedOrderLocked}
                                  onChange={(e) =>
                                    handleSentQtyChange(idx, e.target.value)
                                  }
                                  className={`w-full px-2.5 py-1.5 text-right rounded-lg font-medium focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
                                    overDelivered
                                      ? 'border-2 border-rose-500 bg-white text-rose-900'
                                      : 'border border-slate-300 text-slate-900 focus:border-slate-600'
                                  }`}
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Delivery / Shortfall Remarks
                              </label>
                              <input
                                type="text"
                                value={item.deliveryRemarks}
                                disabled={isRecycleBin || selectedOrderLocked}
                                placeholder="e.g. extra sent / review reason..."
                                onChange={(e) =>
                                  handleRemarksChange(idx, e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-slate-800 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                              />
                            </div>

                            {isAdmin && (
                              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-slate-700">
                                <span>Rate: {formatCurrency(item.rate)}</span>
                                <span className="font-semibold text-slate-900">
                                  Total: {formatCurrency(item.totalPrice)}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Line Items Table (>= md) */}
                    <div className="hidden md:block border border-slate-200 rounded-xl overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                            <th className="py-2.5 px-3">#</th>
                            <th className="py-2.5 px-3">Product</th>
                            <th className="py-2.5 px-3 text-right">Ordered Qty</th>
                            <th className="py-2.5 px-3 text-right">Sent Qty</th>
                            <th className="py-2.5 px-3">Delivery Status</th>
                            <th className="py-2.5 px-3">
                              Delivery / Shortfall Remarks
                            </th>
                            {isAdmin && (
                              <>
                                <th className="py-2.5 px-3 text-right">Rate</th>
                                <th className="py-2.5 px-3 text-right">Total</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {draftProducts.map((item, idx) => {
                            const overDelivered = isItemOverDelivered(
                              item.quantity,
                              item.dispatchedQty
                            );

                            return (
                              <tr
                                key={item._key}
                                className={`align-middle ${
                                  overDelivered
                                    ? 'bg-rose-50/80 border-l-4 border-l-rose-500'
                                    : ''
                                }`}
                              >
                                <td className="py-2.5 px-3 text-slate-400">
                                  {idx + 1}
                                </td>

                                <td className="py-2.5 px-3">
                                  <div className="font-medium text-slate-900">
                                    {item.description}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {[item.category, item.size, item.density]
                                      .filter(Boolean)
                                      .join(' · ') || '—'}
                                  </div>
                                  {overDelivered && (
                                    <div className="mt-1 inline-block px-1.5 py-0.5 text-[10px] font-semibold bg-rose-100 text-rose-800 rounded">
                                      Admin Review: Sent ({item.dispatchedQty}) is greater than Ordered ({item.quantity})
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 text-right font-medium text-slate-800 whitespace-nowrap">
                                  {item.quantity ?? '—'} {item.unit || ''}
                                </td>

                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={item.dispatchedQty}
                                    disabled={isRecycleBin || selectedOrderLocked}
                                    onChange={(e) =>
                                      handleSentQtyChange(idx, e.target.value)
                                    }
                                    className={`w-20 px-2 py-1 text-right rounded font-medium focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
                                      overDelivered
                                        ? 'border-2 border-rose-500 bg-white text-rose-900'
                                        : 'border border-slate-300 text-slate-900 focus:border-slate-600'
                                    }`}
                                  />
                                </td>

                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full border font-medium ${
                                      overDelivered
                                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                                        : DELIVERY_STYLES[item.deliveryStatus] ||
                                          'bg-slate-100 text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    {overDelivered
                                      ? 'Over Sent (Review)'
                                      : item.deliveryStatus}
                                  </span>
                                </td>

                                <td className="py-2.5 px-3">
                                  <input
                                    type="text"
                                    value={item.deliveryRemarks}
                                    disabled={isRecycleBin || selectedOrderLocked}
                                    placeholder="e.g. extra sent / review reason..."
                                    onChange={(e) =>
                                      handleRemarksChange(idx, e.target.value)
                                    }
                                    className="w-full min-w-32 px-2 py-1 border border-slate-300 rounded text-slate-800 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                                  />
                                </td>

                                {isAdmin && (
                                  <>
                                    <td className="py-2.5 px-3 text-right text-slate-700 whitespace-nowrap">
                                      {formatCurrency(item.rate)}
                                    </td>

                                    <td className="py-2.5 px-3 text-right font-medium text-slate-900 whitespace-nowrap">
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
                </>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}