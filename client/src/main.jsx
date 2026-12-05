import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext';

const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  const isApiCall =
    url.startsWith('/api') || url.includes('/api/');

  if (isApiCall) {
    const token = localStorage.getItem('oms_token');
    const headers = new Headers(init.headers || {});
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const response = await originalFetch(input, { ...init, headers });
    if (response.status === 401 && !url.includes('/api/auth/login')) {
      localStorage.removeItem('oms_token');
      localStorage.removeItem('oms_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return response;
  }

  return originalFetch(input, init);
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);