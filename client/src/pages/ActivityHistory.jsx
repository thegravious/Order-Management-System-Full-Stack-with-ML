import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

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

const CARD_CLASS =
  'rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-500 dark:focus:ring-slate-800';

function formatActionBadge(action = '') {
  return String(action || 'event')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatTimestamp(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ActivityHistory() {
  const { authFetch } = useAuth();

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

      if (entityType && entityType !== 'all') {
        params.set('entityType', entityType);
      }

      if (search.trim()) {
        params.set('search', search.trim());
      }

      params.set('limit', '150');

      const res = await authFetch(
        `/api/activity?${params.toString()}`
      );

      const data = await parseJsonSafe(res);

      if (!res.ok) {
        throw new Error(
          data.message ||
            `Failed to load activity (${res.status})`
        );
      }

      const list = Array.isArray(data)
        ? data
        : data.activities || [];

      setActivities(list);
    } catch (err) {
      setError(
        err.message || 'Could not fetch activity history'
      );
    } finally {
      setLoading(false);
    }
  }, [authFetch, entityType, search]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 overflow-x-hidden p-3.5 text-slate-900 dark:text-slate-100 sm:space-y-6 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Activity History
          </h1>

          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Chronological log of order creation, dispatches,
            vendors, and rate master updates.
          </p>
        </div>

        <button
          type="button"
          onClick={loadActivities}
          disabled={loading}
          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Filters */}
      <div className={`${CARD_CLASS} grid gap-3 p-3.5 sm:grid-cols-3 sm:p-4`}>
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Search
          </label>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by order ID, vendor, action, or details..."
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Module
          </label>

          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className={INPUT_CLASS}
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error */}
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {loading && activities.length === 0 ? (
          <div className={`${CARD_CLASS} py-8 text-center text-xs text-slate-400`}>
            Loading activity history...
          </div>
        ) : activities.length === 0 ? (
          <div className={`${CARD_CLASS} py-8 text-center text-xs text-slate-400`}>
            No activity entries found yet.
          </div>
        ) : (
          activities.map((item) => (
            <div
              key={item._id || item.id}
              className={`${CARD_CLASS} space-y-2 p-3.5`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {item.entityType}
                  </span>

                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {formatActionBadge(item.action)}
                  </span>
                </div>

                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatTimestamp(item.createdAt)}
                </span>
              </div>

              <div className="text-sm font-medium text-slate-900 dark:text-white">
                {item.title}
              </div>

              {item.details ? (
                <div className="break-words text-xs text-slate-500 dark:text-slate-400">
                  {item.details}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>Ref</span>

                <span className="break-all text-right font-mono text-slate-700 dark:text-slate-300">
                  {item.entityId || '—'}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className={`hidden overflow-hidden md:block ${CARD_CLASS}`}>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  When
                </th>

                <th className="px-4 py-3 font-semibold">
                  Module
                </th>

                <th className="px-4 py-3 font-semibold">
                  Action
                </th>

                <th className="px-4 py-3 font-semibold">
                  Summary
                </th>

                <th className="px-4 py-3 font-semibold">
                  Reference
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading && activities.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-slate-400"
                  >
                    Loading activity history...
                  </td>
                </tr>
              ) : activities.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-slate-400"
                  >
                    No activity entries found yet.
                  </td>
                </tr>
              ) : (
                activities.map((item) => (
                  <tr
                    key={item._id || item.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">
                      {formatTimestamp(item.createdAt)}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {item.entityType}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {formatActionBadge(item.action)}
                    </td>

                    <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </div>

                      {item.details ? (
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.details}
                        </div>
                      ) : null}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {item.entityId || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Showing {activities.length} activity entr
          {activities.length === 1 ? 'y' : 'ies'}
        </span>

        <span>Latest 150 records</span>
      </div>
    </div>
  );
}