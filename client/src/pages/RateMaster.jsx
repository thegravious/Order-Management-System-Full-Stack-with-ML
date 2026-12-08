
import { useCallback, useEffect, useState } from 'react'
import { rateApi } from '../services/api'

const emptyForm = {
  vendorId: '',
  category: '',
  product: '',
  density: '',
  size: '',
  rateBasis: '',
  rate: '',
  notes: '',
}

const baseCategories = ['Foam', 'Mattress', 'Pillow', 'Cover']
const baseBasis = ['Per Kg', 'Per Piece', 'Per Mtr', 'Per mm']

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-slate-400 dark:focus:ring-slate-400/10'

const primaryButton =
  'inline-flex items-center justify-center rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200'

const secondaryButton =
  'inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-slate-800'

const panelClass =
  'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'

const labelClass =
  'block text-sm font-semibold text-slate-700 dark:text-slate-300'

const mutedClass = 'text-slate-500 dark:text-slate-400'

const money = (n) =>
  Number(n).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  })

function RateCell({ r }) {
  if (r.rate !== null && r.rate !== undefined && r.rate !== '') {
    return (
      <span className="whitespace-nowrap font-bold text-slate-950 dark:text-white">
        {money(r.rate)}
      </span>
    )
  }

  if (r.rateText) {
    return (
      <span className="inline-flex rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
        {r.rateText}
      </span>
    )
  }

  return (
    <span className="inline-flex rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
      RATE NOT FOUND
    </span>
  )
}

function VendorLabel({ r }) {
  return (
    <div className="min-w-0">
      <span className="font-bold text-slate-950 dark:text-white">
        {r.vendorId}
      </span>
      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
        {r.vendorName || 'Not in Vendors yet'}
      </div>
    </div>
  )
}

function SectionHeading({ children }) {
  return (
    <h2 className="text-base font-bold tracking-tight text-slate-950 dark:text-white sm:text-lg">
      {children}
    </h2>
  )
}

function Field({ label, children }) {
  return (
    <label className={labelClass}>
      {label}
      {children}
    </label>
  )
}

export default function RateMaster() {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 0 })
  const [filters, setFilters] = useState({ vendors: [], categories: [] })
  const [search, setSearch] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [category, setCategory] = useState('')
  const [issue, setIssue] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [replace, setReplace] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [result, setResult] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setError('')
      const res = await rateApi.list({ search, vendorId, category, issue, page })
      setData({
        items: Array.isArray(res?.items) ? res.items : [],
        total: Number(res?.total) || 0,
        page: Number(res?.page) || page,
        pages: Number(res?.pages) || 0,
      })
    } catch (e) {
      setError(
        e.message === 'Failed to fetch'
          ? 'Cannot reach the server. Is it running?'
          : e.message
      )
    } finally {
      setLoading(false)
    }
  }, [search, vendorId, category, issue, page])

  const loadFilters = useCallback(async () => {
    try {
      const f = await rateApi.filters()
      setFilters({
        vendors: Array.isArray(f?.vendors) ? f.vendors : [],
        categories: Array.isArray(f?.categories) ? f.categories : [],
      })
    } catch {
      // Main list displays connection errors.
    }
  }, [])

  useEffect(() => {
    loadFilters()
  }, [loadFilters])

  useEffect(() => {
    const timer = setTimeout(load, 250)
    return () => clearTimeout(timer)
  }, [load])

  useEffect(() => {
    if (!showForm) return

    function handleKeyDown(e) {
      if (e.key === 'Escape' && !saving) closeForm()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showForm, saving])

  function onFilter(setter) {
    return (e) => {
      setter(e.target.value)
      setPage(1)
    }
  }

  function openAdd() {
    setShowImport(false)
    setEditingId(null)
    setForm(emptyForm)
    setFormError('')
    setShowForm(true)
  }

  function openEdit(r) {
    setShowImport(false)
    setEditingId(r._id)
    setForm({
      vendorId: r.vendorId || '',
      category: r.category || '',
      product: r.product || '',
      density: r.density || '',
      size: r.size || '',
      rateBasis: r.rateBasis || '',
      rate:
        r.rate !== null && r.rate !== undefined && r.rate !== ''
          ? String(r.rate)
          : r.rateText || '',
      notes: r.notes || '',
    })
    setFormError('')
    setShowForm(true)
  }

  function closeForm() {
    if (saving) return
    setShowForm(false)
    setEditingId(null)
    setFormError('')
  }

  function change(e) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setFormError('')

    try {
      if (editingId) await rateApi.update(editingId, form)
      else await rateApi.create(form)

      setShowForm(false)
      setEditingId(null)
      await load()
      await loadFilters()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(r) {
    const label = [r.vendorId, r.product || r.category, r.size]
      .filter(Boolean)
      .join(' / ')

    if (!window.confirm(`Delete this rate?\n${label}`)) return

    try {
      await rateApi.remove(r._id)
      await load()
      await loadFilters()
    } catch (err) {
      setError(err.message)
    }
  }

  async function runImport() {
    if (!importText.trim()) return

    if (
      replace &&
      !window.confirm(
        'This will delete the existing rates of every vendor in the pasted list and replace them. Continue?'
      )
    ) return

    setImporting(true)
    setImportError('')
    setResult(null)

    try {
      const r = await rateApi.importText(importText, replace)
      setResult(r)
      setImportText('')
      setPage(1)
      await load()
      await loadFilters()
    } catch (err) {
      setImportError(err.message)
    } finally {
      setImporting(false)
    }
  }

  const categoryOptions = [
    ...new Set([...baseCategories, ...filters.categories]),
  ]

  const hasActiveFilters = Boolean(search || vendorId || category || issue)

  function clearFilters() {
    setSearch('')
    setVendorId('')
    setCategory('')
    setIssue('')
    setPage(1)
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 overflow-x-hidden p-4 text-slate-900 dark:text-slate-100 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-slate-950 dark:bg-white" />
            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">
              Pricing Management
            </span>
          </div>

          <h1 className="text-2xl font-black tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            Rate Master
          </h1>

          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Manage vendor pricing, densities, sizes, and rate bases.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button
            type="button"
            onClick={() => {
              setShowForm(false)
              setShowImport((prev) => !prev)
            }}
            className={secondaryButton}
          >
            <span className="mr-2">↑</span>
            Import List
          </button>

          <button type="button" onClick={openAdd} className={primaryButton}>
            <span className="mr-2 text-lg leading-none">+</span>
            Add Rate
          </button>
        </div>
      </div>

      {/* Import Panel */}
      {showImport && (
        <div className={panelClass}>
          <div className="border-b border-slate-100 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950 sm:px-6">
            <SectionHeading>Import Price List</SectionHeading>
            <p className={`mt-1 text-xs ${mutedClass}`}>
              Bulk import vendor pricing directly from Excel.
            </p>
          </div>

          <div className="space-y-4 p-5 sm:p-6">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Paste rows copied from Excel with 7 columns in this order:
              Vendor Code, Category, Product, Density, Size, Rate Basis, Rate.
              No header row.
            </p>

            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={7}
              placeholder="V0223	Foam		18		Per Kg	360.00"
              className={`${inputClass} resize-y font-mono text-xs sm:text-sm`}
            />

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800">
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => setReplace(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-slate-900 dark:accent-white"
              />
              <span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  Replace existing vendor rates
                </span>
                <span className={`mt-1 block text-xs leading-relaxed ${mutedClass}`}>
                  Deletes the existing rates of vendors in this list and
                  replaces them with the imported data.
                </span>
              </span>
            </label>

            {importError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {importError}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={runImport}
                disabled={importing || !importText.trim()}
                className={primaryButton}
              >
                {importing ? 'Importing...' : 'Import Price List'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowImport(false)
                  setResult(null)
                  setImportError('')
                }}
                className={secondaryButton}
              >
                Close
              </button>
            </div>

            {result && (
              <div className="space-y-2 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-slate-700 dark:border-green-900 dark:bg-green-950/30 dark:text-slate-200">
                <p className="font-bold text-green-800 dark:text-green-300">
                  Successfully imported {result.imported} rates for{' '}
                  {result.vendorCodes.length} vendor(s).
                </p>

                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Vendors: {result.vendorCodes.join(', ')}
                </p>

                <div className="grid grid-cols-2 gap-3 border-t border-green-200 pt-3 dark:border-green-900 sm:grid-cols-4">
                  <div>
                    <p className={`text-xs ${mutedClass}`}>Old rates removed</p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {result.removedOldRates}
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedClass}`}>Missing rates</p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {result.missingRates}
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedClass}`}>Text rates</p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {result.textRates}
                    </p>
                  </div>
                  <div>
                    <p className={`text-xs ${mutedClass}`}>Skipped lines</p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {result.skipped}
                    </p>
                  </div>
                </div>

                {result.errors.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-green-200 pt-3 text-xs text-red-700 dark:border-green-900 dark:text-red-300">
                    {result.errors.map((er) => (
                      <li key={er.line}>
                        Line {er.line}: {er.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeForm()
          }}
        >
          <form
            onSubmit={save}
            onMouseDown={(e) => e.stopPropagation()}
            className="my-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950 sm:px-6">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                  {editingId ? 'Edit Rate' : 'Add New Rate'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Enter the vendor and product pricing details.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                aria-label="Close popup"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                ×
              </button>
            </div>

            {/* Modal Body */}
            <div className="max-h-[70vh] space-y-5 overflow-y-auto p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Vendor Code *">
                  <input
                    name="vendorId"
                    value={form.vendorId}
                    onChange={change}
                    list="vendor-codes"
                    placeholder="e.g. V0223"
                    required
                    className={`${inputClass} mt-2`}
                  />
                  <datalist id="vendor-codes">
                    {filters.vendors.map((v) => (
                      <option key={v.vendorId} value={v.vendorId}>
                        {v.vendorName}
                      </option>
                    ))}
                  </datalist>
                </Field>

                <Field label="Category *">
                  <input
                    name="category"
                    value={form.category}
                    onChange={change}
                    list="category-list"
                    placeholder="e.g. Foam"
                    required
                    className={`${inputClass} mt-2`}
                  />
                  <datalist id="category-list">
                    {categoryOptions.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </Field>

                <Field label="Product / Model">
                  <input
                    name="product"
                    value={form.product}
                    onChange={change}
                    placeholder="Product name"
                    className={`${inputClass} mt-2`}
                  />
                </Field>

                <Field label="Density">
                  <input
                    name="density"
                    value={form.density}
                    onChange={change}
                    placeholder="e.g. 23"
                    className={`${inputClass} mt-2`}
                  />
                </Field>

                <Field label="Size">
                  <input
                    name="size"
                    value={form.size}
                    onChange={change}
                    placeholder="e.g. 72x36x5"
                    className={`${inputClass} mt-2`}
                  />
                </Field>

                <Field label="Rate Basis">
                  <input
                    name="rateBasis"
                    value={form.rateBasis}
                    onChange={change}
                    list="basis-list"
                    placeholder="e.g. Per Kg"
                    className={`${inputClass} mt-2`}
                  />
                  <datalist id="basis-list">
                    {baseBasis.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </Field>

                <Field label="Rate (INR)">
                  <input
                    name="rate"
                    value={form.rate}
                    onChange={change}
                    inputMode="decimal"
                    placeholder="Enter amount"
                    className={`${inputClass} mt-2`}
                  />
                </Field>

                <Field label="Notes">
                  <input
                    name="notes"
                    value={form.notes}
                    onChange={change}
                    placeholder="Additional details"
                    className={`${inputClass} mt-2`}
                  />
                </Field>
              </div>

              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {formError}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950 sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className={secondaryButton}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className={primaryButton}
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Save Changes'
                    : 'Add Rate'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className={`${panelClass} space-y-4 p-4 sm:p-5`}>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <SectionHeading>Search & Filters</SectionHeading>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="self-start text-xs font-semibold text-slate-500 underline underline-offset-4 transition hover:text-slate-950 dark:text-slate-400 dark:hover:text-white sm:self-auto"
            >
              Clear all filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={`mb-1.5 block text-xs font-semibold ${mutedClass}`}>
              SEARCH
            </label>
            <input
              value={search}
              onChange={onFilter(setSearch)}
              placeholder="Product, size, density..."
              className={inputClass}
            />
          </div>

          <div>
            <label className={`mb-1.5 block text-xs font-semibold ${mutedClass}`}>
              VENDOR
            </label>
            <select
              value={vendorId}
              onChange={onFilter(setVendorId)}
              className={inputClass}
            >
              <option value="">All vendors</option>
              {filters.vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.vendorId} {v.vendorName ? `- ${v.vendorName}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`mb-1.5 block text-xs font-semibold ${mutedClass}`}>
              CATEGORY
            </label>
            <select
              value={category}
              onChange={onFilter(setCategory)}
              className={inputClass}
            >
              <option value="">All categories</option>
              {filters.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={`mb-1.5 block text-xs font-semibold ${mutedClass}`}>
              RATE STATUS
            </label>
            <select
              value={issue}
              onChange={onFilter(setIssue)}
              className={inputClass}
            >
              <option value="">All rates</option>
              <option value="missing">Missing rate only</option>
              <option value="text">Text rate only</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className={`text-xs ${mutedClass}`}>
            {data.total > 0
              ? `${data.total} rate(s) found · Page ${data.page} of ${data.pages || 1}`
              : loading
                ? 'Loading rates...'
                : '0 rates found'}
          </span>

          {hasActiveFilters && (
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Filters applied
            </span>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span className="font-bold">!</span>
          <span>{error}</span>
        </div>
      )}

      {/* Loading */}
      {loading && data.items.length === 0 && (
        <div className={`${panelClass} p-12 text-center`}>
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-950 dark:border-slate-700 dark:border-t-white" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Loading rates...
          </p>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && data.items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl text-slate-500 dark:bg-slate-800 dark:text-slate-300">
            ₹
          </div>
          <h3 className="text-base font-bold text-slate-950 dark:text-white">
            No rates found
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            No pricing records match your current filters. Import a price list
            or add a new rate.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={openAdd} className={primaryButton}>
              + Add Rate
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false)
                setShowImport(true)
              }}
              className={secondaryButton}
            >
              Import Price List
            </button>
          </div>
        </div>
      )}

      {/* Desktop Table */}
      {data.items.length > 0 && (
        <div className={`hidden md:block ${panelClass}`}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <SectionHeading>Pricing Records</SectionHeading>
            <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {data.total} Total
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-4 font-bold">Vendor</th>
                  <th className="px-4 py-4 font-bold">Category</th>
                  <th className="px-4 py-4 font-bold">Product</th>
                  <th className="px-4 py-4 font-bold">Density</th>
                  <th className="px-4 py-4 font-bold">Size</th>
                  <th className="px-4 py-4 font-bold">Basis</th>
                  <th className="px-4 py-4 font-bold">Rate</th>
                  <th className="px-4 py-4 text-right font-bold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.items.map((r) => (
                  <tr
                    key={r._id}
                    className="transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-4 py-4">
                      <VendorLabel r={r} />
                    </td>
                    <td className="px-4 py-4">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {r.category}
                      </span>
                    </td>
                    <td className="px-4 py-4 font-semibold text-slate-900 dark:text-slate-200">
                      {r.product || '—'}
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300">
                      {r.density || '—'}
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300">
                      {r.size || '—'}
                    </td>
                    <td className="px-4 py-4 text-slate-600 dark:text-slate-300">
                      {r.rateBasis || '—'}
                    </td>
                    <td className="px-4 py-4">
                      <RateCell r={r} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-950 hover:bg-slate-950 hover:text-white dark:border-slate-700 dark:text-slate-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-slate-950"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(r)}
                          className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition hover:border-red-600 hover:bg-red-600 hover:text-white dark:border-red-900 dark:text-red-400 dark:hover:border-red-500 dark:hover:bg-red-600 dark:hover:text-white"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mobile Cards */}
      {data.items.length > 0 && (
        <div className="space-y-3 md:hidden">
          <div className="flex items-center justify-between px-1">
            <SectionHeading>Pricing Records</SectionHeading>
            <span className={`text-xs font-semibold ${mutedClass}`}>
              {data.total} Total
            </span>
          </div>

          {data.items.map((r) => (
            <div
              key={r._id}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <VendorLabel r={r} />
                <RateCell r={r} />
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="font-bold text-slate-950 dark:text-white">
                  {r.product || r.category}
                </p>

                <div className="mt-2 flex flex-wrap gap-2">
                  {[
                    r.category,
                    r.density && `Density ${r.density}`,
                    r.size,
                    r.rateBasis,
                  ]
                    .filter(Boolean)
                    .map((value, index) => (
                      <span
                        key={`${value}-${index}`}
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {value}
                      </span>
                    ))}
                </div>
              </div>

              {r.notes && (
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                  {r.notes}
                </p>
              )}

              <div className="flex gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openEdit(r)}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-800 transition hover:border-slate-950 hover:bg-slate-950 hover:text-white dark:border-slate-700 dark:text-slate-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-slate-950"
                >
                  Edit Rate
                </button>
                <button
                  type="button"
                  onClick={() => remove(r)}
                  className="flex-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-600 hover:text-white dark:border-red-900 dark:bg-red-950/30 dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {data.pages > 1 && (
        <div className={`${panelClass} flex items-center justify-between gap-3 px-4 py-4 sm:px-5`}>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className={`${secondaryButton} !px-4 !py-2.5 text-xs`}
          >
            ← Previous
          </button>

          <span className="text-center text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Page <strong className="text-slate-950 dark:text-white">{data.page}</strong> of{' '}
            <strong className="text-slate-950 dark:text-white">{data.pages}</strong>
          </span>

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
            disabled={page >= data.pages || loading}
            className={`${secondaryButton} !px-4 !py-2.5 text-xs`}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  )
}
