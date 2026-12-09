const RAW_API_BASE =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '';
const API_BASE = String(RAW_API_BASE).trim().replace(/\/+$/, '');
const TOKEN_KEY = 'oms_token';
const USER_KEY = 'oms_user';

function resolveApiUrl(url = '') {
  const value = String(url || '');
  if (/^https?:\/\//i.test(value)) return value;
  const normalizedPath = value.startsWith('/') ? value : `/${value}`;
  return `${API_BASE}${normalizedPath}`;
}

function getStoredUserRole() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.role || '';
  } catch {
    return '';
  }
}

async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const token = localStorage.getItem(TOKEN_KEY) || '';
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const role = getStoredUserRole();
  if (role === 'admin' && !headers.has('x-user-role')) {
    headers.set('x-user-role', 'admin');
  }

  const res = await fetch(resolveApiUrl(url), {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Something went wrong');
  return data;
}

function withQuery(url, params = {}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v)
  );
  const query = new URLSearchParams(clean).toString();
  return url + (query ? `?${query}` : '');
}

export const vendorApi = {
  list: (params = {}) => request(withQuery('/api/vendors', params)),
  create: (body) =>
    request('/api/vendors', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) =>
    request(`/api/vendors/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  setStatus: (id, status) =>
    request(`/api/vendors/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

export const rateApi = {
  list: (params = {}) => request(withQuery('/api/rates', params)),
  filters: () => request('/api/rates/filters'),
  create: (body) =>
    request('/api/rates', { method: 'POST', body: JSON.stringify(body) }),
  update: (id, body) =>
    request(`/api/rates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  remove: (id) =>
    request(`/api/rates/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  importText: (text, replaceExisting) =>
    request('/api/rates/import', {
      method: 'POST',
      body: JSON.stringify({ text, replaceExisting }),
    }),
};