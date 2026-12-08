
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-toastify';

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    refresh: (
      <>
        <path d="M20 7v5h-5" />
        <path d="M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    package: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="M3 8v9l9 5 9-5V8M12 13v9" />
      </>
    ),
    truck: (
      <>
        <path d="M10 17h4V5H2v12h3" />
        <path d="M14 9h4l4 4v4h-3" />
        <circle cx="7.5" cy="17.5" r="2.5" />
        <circle cx="16.5" cy="17.5" r="2.5" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="10" cy="7" r="4" />
        <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    chevronDown: <path d="m6 9 6 6 6-6" />,
    chevronUp: <path d="m18 15-6-6-6 6" />,
    chevronRight: <path d="m9 18 6-6-6-6" />,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    alert: (
      <>
        <path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    box: (
      <>
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
      </>
    ),
    filter: (
      <>
        <path d="M4 7h16M7 12h10m-7 5h4" />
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

function SummaryCard({ label, value, icon, description }) {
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

          <p className="mt-1 text-[10px] text-slate-400">
            {description}
          </p>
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

export default function Dispatch() {
  const { authFetch } = useAuth();
  const vendorDropdownRef = useRef(null);

  const [groups, setGroups] = useState([]);

  // FILTERS
  const [vendorFilter, setVendorFilter] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorDropdownOpen, setVendorDropdownOpen] = useState(false);
  const [descriptionSearch, setDescriptionSearch] = useState('');
  const [sizeSearch, setSizeSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // DISPATCH
  const [quantities, setQuantities] = useState({});
  const [remarks, setRemarks] = useState({});
  const [showRemarks, setShowRemarks] = useState({});
  const [dispatching, setDispatching] = useState({});
  const [confirmGroup, setConfirmGroup] = useState(null);

  // EXPANDED ORDERS
  const [expandedGroups, setExpandedGroups] = useState({});

  // PAGE
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // --------------------------------------------------
  // FETCH PENDING PRODUCTS
  // --------------------------------------------------

  const fetchPendingProducts = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        const res = await authFetch('/api/dispatch/pending');
        const data = await res.json();

        if (!res.ok) {
          throw new Error(
            data.message || 'Failed to load pending products.'
          );
        }

        setGroups(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        toast.error(err.message || 'Unable to load pending products.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authFetch]
  );

  useEffect(() => {
    fetchPendingProducts();
  }, [fetchPendingProducts]);

  // --------------------------------------------------
  // CLOSE VENDOR DROPDOWN ON OUTSIDE CLICK
  // --------------------------------------------------

  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        vendorDropdownRef.current &&
        !vendorDropdownRef.current.contains(event.target)
      ) {
        setVendorDropdownOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  // --------------------------------------------------
  // VENDORS
  // --------------------------------------------------

  const vendors = useMemo(() => {
    return [
      ...new Map(
        groups.map((group) => [
          group.vendorId,
          {
            id: group.vendorId,
            name: group.vendorName,
          },
        ])
      ).values(),
    ]
      .filter((vendor) => vendor.id && vendor.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [groups]);

  const filteredVendors = useMemo(() => {
    return vendors.filter((vendor) =>
      vendor.name
        .toLowerCase()
        .includes(vendorSearch.toLowerCase())
    );
  }, [vendors, vendorSearch]);

  // --------------------------------------------------
  // FILTER PRODUCTS
  // --------------------------------------------------

  const filteredGroups = useMemo(() => {
    return groups.filter((group) => {
      const matchesVendor =
        !vendorFilter || group.vendorId === vendorFilter;

      const matchesDescription = (group.description || '')
        .toLowerCase()
        .includes(descriptionSearch.toLowerCase());

      const matchesSize = (group.size || '')
        .toLowerCase()
        .includes(sizeSearch.toLowerCase());

      const matchesCategory =
        !categoryFilter || group.category === categoryFilter;

      return (
        matchesVendor &&
        matchesDescription &&
        matchesSize &&
        matchesCategory
      );
    });
  }, [
    groups,
    vendorFilter,
    descriptionSearch,
    sizeSearch,
    categoryFilter,
  ]);

  // --------------------------------------------------
  // GROUP BY VENDOR
  // --------------------------------------------------

  const groupedVendors = useMemo(() => {
    return vendors
      .filter((vendor) => !vendorFilter || vendor.id === vendorFilter)
      .map((vendor) => ({
        ...vendor,
        products: filteredGroups.filter(
          (group) => group.vendorId === vendor.id
        ),
      }))
      .filter((vendor) => vendor.products.length > 0);
  }, [vendors, filteredGroups, vendorFilter]);

  // --------------------------------------------------
  // SUMMARY
  // --------------------------------------------------

  const totalPending = groups.reduce(
    (sum, group) => sum + Number(group.pendingQty || 0),
    0
  );

  const totalGroups = groups.length;
  const totalVendors = vendors.length;

  const filteredPending = filteredGroups.reduce(
    (sum, group) => sum + Number(group.pendingQty || 0),
    0
  );

  const totalFilteredGroups = filteredGroups.length;

  // --------------------------------------------------
  // FILTER HELPERS
  // --------------------------------------------------

  function selectVendor(vendor) {
    if (vendor) {
      setVendorFilter(vendor.id);
      setVendorSearch(vendor.name);
    } else {
      setVendorFilter('');
      setVendorSearch('');
    }

    setVendorDropdownOpen(false);
  }

  function clearFilters() {
    setVendorFilter('');
    setVendorSearch('');
    setDescriptionSearch('');
    setSizeSearch('');
    setCategoryFilter('');
    setVendorDropdownOpen(false);
  }

  // --------------------------------------------------
  // PRODUCT HELPERS
  // --------------------------------------------------

  function setQuantity(groupId, value) {
    setQuantities((prev) => ({
      ...prev,
      [groupId]: value,
    }));
  }

  function toggleOrders(groupId) {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

  function toggleRemarks(groupId) {
    setShowRemarks((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

  // --------------------------------------------------
  // OPEN CONFIRMATION POPUP
  // --------------------------------------------------

  function handleDispatch(group) {
    const rawQuantity = quantities[group.groupId];
    const quantity = Number(rawQuantity);
    const pending = Number(group.pendingQty);

    if (
      rawQuantity === undefined ||
      rawQuantity === '' ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      toast.error('Enter a valid whole dispatch quantity.');
      return;
    }

    if (quantity > pending) {
      toast.error(`Maximum available quantity is ${pending}.`);
      return;
    }

    setConfirmGroup({
      group,
      quantity,
    });
  }

  // --------------------------------------------------
  // CONFIRM DISPATCH
  // --------------------------------------------------

  async function confirmDispatch() {
    if (!confirmGroup) return;

    const { group, quantity } = confirmGroup;
    const groupId = group.groupId;

    try {
      setDispatching((prev) => ({
        ...prev,
        [groupId]: true,
      }));

      const res = await authFetch('/api/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          groupId,
          quantity,
          remarks: remarks[groupId] || '',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Dispatch failed.');
      }

      setConfirmGroup(null);

      toast.success(
        `${quantity} ${group.unit || 'units'} dispatched successfully.`
      );

      setQuantities((prev) => ({
        ...prev,
        [groupId]: '',
      }));

      setRemarks((prev) => ({
        ...prev,
        [groupId]: '',
      }));

      setShowRemarks((prev) => ({
        ...prev,
        [groupId]: false,
      }));

      await fetchPendingProducts();
    } catch (err) {
      toast.error(err.message || 'Unable to complete dispatch.');
    } finally {
      setDispatching((prev) => ({
        ...prev,
        [groupId]: false,
      }));
    }
  }

  const hasActiveFilters = Boolean(
    vendorFilter ||
      descriptionSearch ||
      sizeSearch ||
      categoryFilter
  );

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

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
                Inventory Operations
              </div>

              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
                Dispatch Management
              </h1>

              <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-400 sm:text-sm">
                Manage pending products, track outstanding quantities, and
                record vendor dispatches.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                  {totalGroups} product groups
                </span>

                <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                  {totalVendors} vendors
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => fetchPendingProducts(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon
                name="refresh"
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </section>

        {/* SUMMARY */}

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryCard
            label="Product Groups"
            value={totalGroups}
            icon="package"
            description="Pending product types"
          />

          <SummaryCard
            label="Pending Quantity"
            value={totalPending.toLocaleString('en-IN')}
            icon="box"
            description="Total outstanding units"
          />

          <SummaryCard
            label="Vendors"
            value={totalVendors}
            icon="users"
            description="Vendors with pending products"
          />
        </section>

        {/* FILTERS */}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                <Icon name="filter" className="h-4 w-4" />
              </div>

              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  Filters
                </h2>
                <p className="text-[10px] text-slate-400">
                  Find specific pending products
                </p>
              </div>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                Clear all
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">

            {/* VENDOR SEARCH */}

            <div className="relative" ref={vendorDropdownRef}>
              <label className={labelClass}>Vendor</label>

              <div className="relative">
                <input
                  type="text"
                  value={vendorSearch}
                  onFocus={() => setVendorDropdownOpen(true)}
                  onChange={(e) => {
                    setVendorSearch(e.target.value);
                    setVendorFilter('');
                    setVendorDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setVendorDropdownOpen(false);
                    }

                    if (
                      e.key === 'Enter' &&
                      filteredVendors.length > 0
                    ) {
                      e.preventDefault();
                      selectVendor(filteredVendors[0]);
                    }
                  }}
                  placeholder="Type vendor name..."
                  autoComplete="off"
                  className={inputClass}
                />

                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <Icon name="search" className="h-4 w-4" />
                </span>
              </div>

              {vendorDropdownOpen && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => selectVendor(null)}
                    className="w-full border-b border-slate-100 px-3 py-2.5 text-left text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
                  >
                    All Vendors
                  </button>

                  {filteredVendors.map((vendor) => (
                    <button
                      key={vendor.id}
                      type="button"
                      onClick={() => selectVendor(vendor)}
                      className={`w-full px-3 py-2.5 text-left text-xs transition hover:bg-slate-50 dark:hover:bg-slate-900 ${
                        vendorFilter === vendor.id
                          ? 'bg-slate-50 font-bold text-slate-900 dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {vendor.name}
                    </button>
                  ))}

                  {filteredVendors.length === 0 && (
                    <p className="px-3 py-4 text-center text-xs text-slate-400">
                      No vendors found.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* DESCRIPTION */}

            <div>
              <label className={labelClass}>
                Product Description
              </label>

              <input
                type="text"
                value={descriptionSearch}
                onChange={(e) => setDescriptionSearch(e.target.value)}
                placeholder="Search product..."
                className={inputClass}
              />
            </div>

            {/* SIZE */}

            <div>
              <label className={labelClass}>Dimensions / Size</label>

              <input
                type="text"
                value={sizeSearch}
                onChange={(e) => setSizeSearch(e.target.value)}
                placeholder="e.g. 72x36x4"
                className={inputClass}
              />
            </div>

            {/* CATEGORY */}

            <div>
              <label className={labelClass}>Category</label>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={inputClass}
              >
                <option value="">All Categories</option>
                <option value="Mattress">Mattress</option>
                <option value="Foam">Foam</option>
                <option value="Pillow">Pillow</option>
                <option value="Cover">Cover</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="text-[10px] text-slate-400">
              Showing{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {totalFilteredGroups}
              </span>{' '}
              of {groups.length} product groups
              <span className="mx-1.5">·</span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {filteredPending.toLocaleString('en-IN')}
              </span>{' '}
              pending
            </p>

            {hasActiveFilters && (
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[9px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                Filters applied
              </span>
            )}
          </div>
        </section>

        {/* PRODUCTS */}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center dark:border-slate-800 dark:bg-slate-950">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900 dark:border-slate-700 dark:border-t-white" />
            <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Loading dispatch products...
            </p>
          </div>
        ) : groupedVendors.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-16 text-center dark:border-slate-800 dark:bg-slate-950">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-900">
              <Icon name="package" className="h-7 w-7" />
            </div>

            <h3 className="mt-4 text-sm font-black text-slate-900 dark:text-white">
              No pending products found
            </h3>

            <p className="mt-1 text-xs text-slate-400">
              Try changing your filters or check again later.
            </p>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {groupedVendors.map((vendor) => {
              const vendorPending = vendor.products.reduce(
                (sum, group) =>
                  sum + Number(group.pendingQty || 0),
                0
              );

              return (
                <section
                  key={vendor.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  {/* VENDOR HEADER */}

                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900/60 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                        <Icon name="users" className="h-5 w-5" />
                      </div>

                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-black text-slate-900 dark:text-white">
                          {vendor.name}
                        </h2>

                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {vendor.products.length} product groups
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-lg font-black text-slate-900 dark:text-white">
                        {vendorPending.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Pending
                      </p>
                    </div>
                  </div>

                  {/* DESKTOP TABLE */}

                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[1050px] text-left">
                      <thead className="border-b border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-950">
                        <tr className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          <th className="px-4 py-3">Product</th>
                          <th className="px-3 py-3">Dimensions</th>
                          <th className="px-3 py-3">Pending</th>
                          <th className="px-3 py-3">Orders</th>
                          <th className="px-3 py-3">Dispatch Quantity</th>
                          <th className="px-3 py-3">Remarks</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {vendor.products.map((group) => {
                          const groupId = group.groupId;
                          const isDispatching = Boolean(
                            dispatching[groupId]
                          );

                          return (
                            <tr
                              key={groupId}
                              className="align-top transition hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="max-w-64 px-4 py-4">
                                <p className="break-words text-xs font-bold text-slate-800 dark:text-slate-200">
                                  {group.description}
                                </p>

                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {group.category && (
                                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                      {group.category}
                                    </span>
                                  )}

                                  {group.density && (
                                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                      Density: {group.density}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="whitespace-nowrap px-3 py-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {group.size || '—'}
                              </td>

                              <td className="whitespace-nowrap px-3 py-4">
                                <span className="text-base font-black text-slate-900 dark:text-white">
                                  {group.pendingQty}
                                </span>

                                {group.unit && (
                                  <span className="ml-1 text-[9px] font-semibold text-slate-400">
                                    {group.unit}
                                  </span>
                                )}
                              </td>

                              <td className="whitespace-nowrap px-3 py-4">
                                <button
                                  type="button"
                                  onClick={() => toggleOrders(groupId)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[10px] font-bold text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                                >
                                  {group.orders?.length || 0} orders
                                  <Icon
                                    name={
                                      expandedGroups[groupId]
                                        ? 'chevronUp'
                                        : 'chevronDown'
                                    }
                                    className="h-3 w-3"
                                  />
                                </button>
                              </td>

                              <td className="px-3 py-4">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min="1"
                                    max={group.pendingQty}
                                    step="1"
                                    value={quantities[groupId] ?? ''}
                                    onChange={(e) =>
                                      setQuantity(groupId, e.target.value)
                                    }
                                    placeholder="Qty"
                                    disabled={isDispatching}
                                    className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-500/10 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                  />

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuantity(
                                        groupId,
                                        String(group.pendingQty)
                                      )
                                    }
                                    disabled={isDispatching}
                                    className="rounded-lg border border-slate-200 px-2.5 py-2 text-[9px] font-bold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                                  >
                                    Full
                                  </button>
                                </div>
                              </td>

                              <td className="px-3 py-4">
                                {showRemarks[groupId] ? (
                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={remarks[groupId] ?? ''}
                                      onChange={(e) =>
                                        setRemarks((prev) => ({
                                          ...prev,
                                          [groupId]: e.target.value,
                                        }))
                                      }
                                      placeholder="Optional remarks"
                                      disabled={isDispatching}
                                      className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] text-slate-800 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                    />

                                    <button
                                      type="button"
                                      onClick={() => toggleRemarks(groupId)}
                                      className="block text-[9px] font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                    >
                                      Hide remarks
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => toggleRemarks(groupId)}
                                    className="rounded-lg border border-dashed border-slate-300 px-2.5 py-2 text-[9px] font-bold text-slate-500 transition hover:border-slate-500 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white"
                                  >
                                    + Remarks
                                  </button>
                                )}
                              </td>

                              <td className="px-4 py-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDispatch(group)}
                                  disabled={isDispatching}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-[10px] font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                                >
                                  {isDispatching ? (
                                    <>
                                      <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white dark:border-slate-400 dark:border-t-slate-900" />
                                      Processing
                                    </>
                                  ) : (
                                    <>
                                      <Icon
                                        name="truck"
                                        className="h-3.5 w-3.5"
                                      />
                                      Dispatch
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* MOBILE CARDS */}

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
                    {vendor.products.map((group) => {
                      const groupId = group.groupId;
                      const isDispatching = Boolean(
                        dispatching[groupId]
                      );

                      return (
                        <div
                          key={groupId}
                          className="space-y-3 p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="break-words text-sm font-black text-slate-900 dark:text-white">
                                {group.description}
                              </h3>

                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {group.category && (
                                  <span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                    {group.category}
                                  </span>
                                )}

                                {group.density && (
                                  <span className="text-[9px] text-slate-500 dark:text-slate-400">
                                    Density: {group.density}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-right dark:bg-slate-900">
                              <p className="text-lg font-black text-slate-900 dark:text-white">
                                {group.pendingQty}
                              </p>
                              <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                Pending
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-900/70">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Dimensions
                            </span>
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {group.size || '—'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleOrders(groupId)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                            >
                              {group.orders?.length || 0} orders
                              <Icon
                                name={
                                  expandedGroups[groupId]
                                    ? 'chevronUp'
                                    : 'chevronDown'
                                }
                                className="h-3 w-3"
                              />
                            </button>

                            <span className="text-[9px] text-slate-400">
                              {group.unit || 'Units'}
                            </span>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="number"
                              min="1"
                              max={group.pendingQty}
                              step="1"
                              value={quantities[groupId] ?? ''}
                              onChange={(e) =>
                                setQuantity(groupId, e.target.value)
                              }
                              placeholder="Dispatch quantity"
                              disabled={isDispatching}
                              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-500/10 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />

                            <button
                              type="button"
                              onClick={() =>
                                setQuantity(
                                  groupId,
                                  String(group.pendingQty)
                                )
                              }
                              disabled={isDispatching}
                              className="rounded-xl border border-slate-200 px-3 text-[10px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                            >
                              Full
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleRemarks(groupId)}
                              className="text-[10px] font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                            >
                              {showRemarks[groupId]
                                ? '− Hide remarks'
                                : '+ Add remarks'}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDispatch(group)}
                              disabled={isDispatching}
                              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-[10px] font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                            >
                              {isDispatching ? (
                                <>
                                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white dark:border-slate-400 dark:border-t-slate-900" />
                                  Processing
                                </>
                              ) : (
                                <>
                                  <Icon
                                    name="truck"
                                    className="h-3.5 w-3.5"
                                  />
                                  Dispatch
                                </>
                              )}
                            </button>
                          </div>

                          {showRemarks[groupId] && (
                            <input
                              type="text"
                              value={remarks[groupId] ?? ''}
                              onChange={(e) =>
                                setRemarks((prev) => ({
                                  ...prev,
                                  [groupId]: e.target.value,
                                }))
                              }
                              placeholder="Optional dispatch remarks"
                              disabled={isDispatching}
                              className={inputClass}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* ORIGINAL ORDER DETAILS */}

                  {vendor.products
                    .filter((group) => expandedGroups[group.groupId])
                    .map((group) => (
                      <div
                        key={`orders-${group.groupId}`}
                        className="border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50 sm:p-4"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-black text-slate-900 dark:text-white">
                              Original Orders
                            </h3>
                            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                              {group.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleOrders(group.groupId)}
                            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-900"
                          >
                            <Icon name="close" className="h-3 w-3" />
                            Close
                          </button>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                          <table className="w-full min-w-[550px] text-left text-xs">
                            <thead className="bg-slate-100 text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                              <tr>
                                <th className="px-3 py-3">Order ID</th>
                                <th className="px-3 py-3">Ordered</th>
                                <th className="px-3 py-3">Dispatched</th>
                                <th className="px-3 py-3">Pending</th>
                              </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {(group.orders || []).map((order) => (
                                <tr
                                  key={`${order.orderRef}-${order.productIndex}`}
                                >
                                  <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-800 dark:text-slate-200">
                                    {order.orderId}
                                  </td>

                                  <td className="px-3 py-3 text-slate-600 dark:text-slate-400">
                                    {order.orderedQty}
                                  </td>

                                  <td className="px-3 py-3 text-slate-600 dark:text-slate-400">
                                    {order.dispatchedQty}
                                  </td>

                                  <td className="px-3 py-3 font-black text-slate-900 dark:text-white">
                                    {order.pendingQty}
                                  </td>
                                </tr>
                              ))}

                              {(!group.orders ||
                                group.orders.length === 0) && (
                                <tr>
                                  <td
                                    colSpan={4}
                                    className="px-3 py-5 text-center text-xs text-slate-400"
                                  >
                                    No original order details available.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                </section>
              );
            })}
          </div>
        )}

        {/* CONFIRMATION POPUP */}

        {confirmGroup && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
            onMouseDown={(e) => {
              if (
                e.target === e.currentTarget &&
                !dispatching[confirmGroup.group.groupId]
              ) {
                setConfirmGroup(null);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="dispatch-confirm-title"
              className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-950"
            >
              <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2
                      id="dispatch-confirm-title"
                      className="text-base font-black text-slate-900 dark:text-white"
                    >
                      Confirm Dispatch
                    </h2>

                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Please verify the dispatch details.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={
                      Boolean(
                        dispatching[confirmGroup.group.groupId]
                      )
                    }
                    onClick={() => setConfirmGroup(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-900"
                    aria-label="Close confirmation"
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-4 p-5">
                <div>
                  <p className={labelClass}>Vendor</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {confirmGroup.group.vendorName}
                  </p>
                </div>

                <div>
                  <p className={labelClass}>Product</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {confirmGroup.group.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className={labelClass}>Dimensions</p>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {confirmGroup.group.size || '—'}
                    </p>
                  </div>

                  <div>
                    <p className={labelClass}>Density</p>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {confirmGroup.group.density || '—'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Available Pending
                    </p>

                    <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
                      {confirmGroup.group.pendingQty}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Dispatch Quantity
                    </p>

                    <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
                      {confirmGroup.quantity}
                    </p>
                  </div>
                </div>

                {remarks[confirmGroup.group.groupId] && (
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                    <p className={labelClass}>Remarks</p>
                    <p className="break-words text-xs text-slate-700 dark:text-slate-300">
                      {remarks[confirmGroup.group.groupId]}
                    </p>
                  </div>
                )}

                <div className="flex gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={
                      Boolean(
                        dispatching[confirmGroup.group.groupId]
                      )
                    }
                    onClick={() => setConfirmGroup(null)}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={confirmDispatch}
                    disabled={
                      Boolean(
                        dispatching[confirmGroup.group.groupId]
                      )
                    }
                    className="flex-1 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    {dispatching[confirmGroup.group.groupId]
                      ? 'Processing...'
                      : 'Confirm Dispatch'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
