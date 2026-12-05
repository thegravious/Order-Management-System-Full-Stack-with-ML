async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || 'Something went wrong')
  return data
}

function withQuery(url, params = {}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v)
  )
  const query = new URLSearchParams(clean).toString()
  return url + (query ? `?${query}` : '')
}

export const vendorApi = {
  list: (params = {}) => request(withQuery('/api/vendors', params)),
  create: (body) =>
    request('/api/vendors', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) =>
    request(`/api/vendors/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  setStatus: (id, status) =>
    request(`/api/vendors/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
}

export const rateApi = {
  list: (params = {}) => request(withQuery('/api/rates', params)),
  filters: () => request('/api/rates/filters'),
  create: (body) =>
    request('/api/rates', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) =>
    request(`/api/rates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  remove: (id) => request(`/api/rates/${id}`, { method: 'DELETE' }),
  importText: (text, replaceExisting) =>
    request('/api/rates/import', {
      method: 'POST',
      body: JSON.stringify({ text, replaceExisting }),
    }),
}