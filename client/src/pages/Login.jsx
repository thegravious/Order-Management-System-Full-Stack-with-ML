import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';

const RAW_API_BASE =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '';
const API_BASE = String(RAW_API_BASE).trim().replace(/\/+$/, '');

function buildApiUrl(path = '') {
  const cleanPath = String(path || '').startsWith('/')
    ? String(path)
    : `/${String(path || '')}`;
  return `${API_BASE}${cleanPath}`;
}

export default function Login() {
  const navigate = useNavigate();
  const { isAuthenticated, user, persistSession } = useAuth();

  const [hasUsers, setHasUsers] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(user.role === 'admin' ? '/' : '/orders', { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    let ignore = false;
    async function checkBootstrap() {
      try {
        const res = await fetch(buildApiUrl('/api/auth/bootstrap-status'));
        if (!res.ok) return;
        const data = await res.json();
        if (!ignore && typeof data.hasUsers === 'boolean') {
          setHasUsers(data.hasUsers);
        }
      } catch {
        // Default to standard login form
      }
    }
    checkBootstrap();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);

    try {
      const endpoint = hasUsers ? '/api/auth/login' : '/api/auth/setup-admin';
      const payload = hasUsers ? { email, password } : { name, email, password };

      const res = await fetch(buildApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Authentication failed');
      }

      persistSession(data.token, data.user);
      toast.success(`Welcome, ${data.user.name}`);
      navigate(data.user.role === 'admin' ? '/' : '/orders', { replace: true });
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {hasUsers ? 'OMS Sign In' : 'Create Initial Admin Account'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {hasUsers
              ? 'Sign in with your account to access the Order Management System'
              : 'No users found yet. Create the first administrator account to get started.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!hasUsers && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Admin Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Please wait...'
              : hasUsers
                ? 'Sign In'
                : 'Create Admin & Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}