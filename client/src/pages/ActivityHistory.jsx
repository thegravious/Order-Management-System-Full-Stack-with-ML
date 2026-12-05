import React, { useCallback, useEffect, useState } from 'react';

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

const ENTITY_OPTIONS = [
  { value: 'all', label: 'All Types' },
  { value: 'order', label: 'Orders' },
  { value: 'dispatch', label: 'Dispatches' },
  { value: 'vendor', label: 'Vendors' },
  { value: 'rate_master', label: 'Rate Master' },
  { value: 'settings', label: 'Settings' },
];

function formatActionBadge(action = '') {
  return String(action || 'event')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ActivityHistory() {
  const [activities, setActivities] = useState([]);
  const [entityType, setEntityType] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (entityType && entityType !== 'all') params.set('entityType', entityType);
      if (search.trim()) params.set('search', search.trim());
      params.set('limit', '150');

      const res = await fetch(`/api/activity?${params.toString()}`);
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(data.message || `Failed to load activity (${res.status})`);
      }

      const list = Array.isArray(data) ? data : data.activities || [];
      setActivities(list);
    } catch (err) {
      setError(err.message || 'Could not fetch activity history');
    } finally {
      setLoading(false);
    }
  }, [entityType, search]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-6 p-3.5 sm:p-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Activity History</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Chronological log of order creation, dispatches, vendors, and rate master updates.
          </p>
        </div>
        <button
          type="button"
          onClick={loadActivities}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Search
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by order ID, vendor, action, or details..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Module
          </label>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {loading && activities.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-8 text-center text-xs text-slate-400">
            Loading activity history...
          </div>
        ) : activities.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-8 text-center text-xs text-slate-400">
            No activity entries found yet.
          </div>
        ) : (
          activities.map((item) => (
            <div
              key={item._id || item.id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {item.entityType}
                  </span>
                  <span className="font-semibold text-slate-800">
                    {formatActionBadge(item.action)}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {formatTimestamp(item.createdAt)}
                </span>
              </div>

              <div className="text-sm font-medium text-slate-900">
                {item.title}
              </div>

              {item.details ? (
                <div className="text-xs text-slate-500">{item.details}</div>
              ) : null}

              <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Ref</span>
                <span className="font-mono text-slate-700 break-all">
                  {item.entityId || '—'}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold">When</th>
                <th className="px-4 py-2.5 font-semibold">Module</th>
                <th className="px-4 py-2.5 font-semibold">Action</th>
                <th className="px-4 py-2.5 font-semibold">Summary</th>
                <th className="px-4 py-2.5 font-semibold">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && activities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Loading activity history...
                  </td>
                </tr>
              ) : activities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No activity entries found yet.
                  </td>
                </tr>
              ) : (
                activities.map((item) => (
                  <tr key={item._id || item.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                      {formatTimestamp(item.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        {item.entityType}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-800">
                      {formatActionBadge(item.action)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">
                      <div className="font-medium">{item.title}</div>
                      {item.details ? (
                        <div className="text-[11px] text-slate-500">{item.details}</div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-500">
                      {item.entityId || '—'}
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