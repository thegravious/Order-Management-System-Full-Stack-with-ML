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
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/10'

const money = (n) =>
  Number(n).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  })

function RateCell({ r }) {
  if (r.rate !== null && r.rate !== undefined && r.rate !== '') {
    return (
      <span className="font-semibold text-blue-950 whitespace-nowrap">
        {money(r.rate)}
      </span>
    )
  }
  if (r.rateText) {
    return (
      <span className="inline-block rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">
        {r.rateText}
      </span>
    )
  }
  return (
    <span className="inline-block rounded bg-red-100 px-2 py-1 text-xs font-semibold text-red-700">
      RATE NOT FOUND
    </span>
  )
}

function VendorLabel({ r }) {
  return (
    <div className="min-w-0">
      <span className="font-semibold text-slate-900">{r.vendorId}</span>
      <div className="text-xs text-slate-500 truncate">
        {r.vendorName || 'not in Vendors yet'}
      </div>
    </div>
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
      /* the main list shows any connection error */
    }
  }, [])

  useEffect(() => {
    loadFilters()
  }, [loadFilters])

  useEffect(() => {
    const timer = setTimeout(load, 250)
    return () => clearTimeout(timer)
  }, [load])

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
    window.scrollTo({ top: 0, behavior: 'smooth' })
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
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function closeForm() {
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
      closeForm()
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
    )
      return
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
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6 overflow-x-hidden">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-blue-950 sm:text-2xl">
            Rate Master
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Manage vendor pricing, densities, sizes, and rate bases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowForm(false)
              setShowImport((prev) => !prev)
            }}
            className="flex-1 sm:flex-initial rounded-lg border border-blue-950 bg-white px-4 py-2.5 text-sm font-semibold text-blue-950 hover:bg-blue-50 transition cursor-pointer"
          >
            Import Price List
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="flex-1 sm:flex-initial rounded-lg bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 transition cursor-pointer"
          >
            + Add Rate
          </button>
        </div>
      </div>

      {showImport && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <h2 className="text-lg font-semibold text-blue-950">
            Import Price List
          </h2>
          <p className="text-sm text-slate-600">
            Paste rows copied from Excel with 7 columns in this order: Vendor
            Code, Category, Product, Density, Size, Rate Basis, Rate. No header
            row.
          </p>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={7}
            placeholder="V0223	Foam		18		Per Kg	360.00"
            className={inputClass + ' font-mono text-xs sm:text-sm'}
          />
          <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => setReplace(e.target.checked)}
              className="mt-1"
            />
            <span>
              Replace the existing rates of the vendors in this list (use this
              when pasting a vendor&apos;s full updated list)
            </span>
          </label>
          {importError && <p className="text-sm text-red-600">{importError}</p>}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={runImport}
              disabled={importing || !importText.trim()}
              className="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-blue-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {importing ? 'Importing...' : 'Import'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowImport(false)
                setResult(null)
                setImportError('')
              }}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          </div>

          {result && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-1">
              <p className="font-semibold text-green-700">
                Imported {result.imported} rates for {result.vendorCodes.length}{' '}
                vendor(s): {result.vendorCodes.join(', ')}
              </p>
              {result.removedOldRates > 0 && (
                <p>Old rates removed: {result.removedOldRates}</p>
              )}
              <p>Rates with no price (RATE NOT FOUND): {result.missingRates}</p>
              <p>Rates kept as text (not a plain number): {result.textRates}</p>
              <p>Lines skipped: {result.skipped}</p>
              {result.errors.length > 0 && (
                <ul className="mt-2 space-y-1 text-red-600">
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
      )}

      {showForm && (
        <form
          onSubmit={save}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
        >
          <h2 className="text-lg font-semibold text-blue-950">
            {editingId ? 'Edit Rate' : 'New Rate'}
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Vendor Code *
              <input
                name="vendorId"
                value={form.vendorId}
                onChange={change}
                list="vendor-codes"
                placeholder="e.g. V0223"
                className={inputClass + ' mt-1'}
              />
              <datalist id="vendor-codes">
                {filters.vendors.map((v) => (
                  <option key={v.vendorId} value={v.vendorId}>
                    {v.vendorName}
                  </option>
                ))}
              </datalist>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Category *
              <input
                name="category"
                value={form.category}
                onChange={change}
                list="category-list"
                className={inputClass + ' mt-1'}
              />
              <datalist id="category-list">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Product / Model
              <input
                name="product"
                value={form.product}
                onChange={change}
                className={inputClass + ' mt-1'}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Density
              <input
                name="density"
                value={form.density}
                onChange={change}
                className={inputClass + ' mt-1'}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Size
              <input
                name="size"
                value={form.size}
                onChange={change}
                placeholder="e.g. 72x36x5"
                className={inputClass + ' mt-1'}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Rate Basis
              <input
                name="rateBasis"
                value={form.rateBasis}
                onChange={change}
                list="basis-list"
                className={inputClass + ' mt-1'}
              />
              <datalist id="basis-list">
                {baseBasis.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Rate (INR)
              <input
                name="rate"
                value={form.rate}
                onChange={change}
                inputMode="decimal"
                placeholder="Leave empty if not known"
                className={inputClass + ' mt-1'}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Notes
              <input
                name="notes"
                value={form.notes}
                onChange={change}
                className={inputClass + ' mt-1'}
              />
            </label>
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-blue-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Rate'}
            </button>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            value={search}
            onChange={onFilter(setSearch)}
            placeholder="Search product, size, density"
            className={inputClass}
          />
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

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            {data.total > 0
              ? `${data.total} rate(s) found · Page ${data.page} of ${data.pages || 1}`
              : loading
                ? 'Loading rates...'
                : '0 rates found'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-blue-900 hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && data.items.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-sm text-slate-500">
          No rates found. Use &quot;Import Price List&quot; or &quot;+ Add Rate&quot; to add some.
        </div>
      )}

      {/* Desktop Table (>= md) */}
      {data.items.length > 0 && (
        <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-blue-950 text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Density</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Basis</th>
                <th className="px-4 py-3">Rate</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((r) => (
                <tr key={r._id} className="hover:bg-slate-50/80 transition">
                  <td className="px-4 py-3">
                    <VendorLabel r={r} />
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.category}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {r.product || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {r.density || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {r.size || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {r.rateBasis || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <RateCell r={r} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right space-x-3">
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(r)}
                      className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mobile Cards (< md) */}
      {data.items.length > 0 && (
        <div className="space-y-3 md:hidden">
          {data.items.map((r) => (
            <div
              key={r._id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <VendorLabel r={r} />
                <RateCell r={r} />
              </div>
              <p className="font-semibold text-sm text-blue-950">
                {r.product || r.category}
              </p>
              <p className="text-xs text-slate-600">
                {[
                  r.category,
                  r.density && `Density ${r.density}`,
                  r.size,
                  r.rateBasis,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {r.notes && (
                <p className="text-xs text-slate-500">{r.notes}</p>
              )}
              <div className="pt-2 border-t border-slate-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(r)}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-blue-950 hover:bg-slate-50 cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => remove(r)}
                  className="flex-1 rounded-lg border border-red-200 bg-red-50/50 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.pages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <span className="text-xs text-slate-600 sm:text-sm">
            Page <strong>{data.page}</strong> of <strong>{data.pages}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
            disabled={page >= data.pages || loading}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}