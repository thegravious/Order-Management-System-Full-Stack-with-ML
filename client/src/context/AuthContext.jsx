import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

const RAW_API_BASE =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '';
const API_BASE = String(RAW_API_BASE).trim().replace(/\/+$/, '');
const TOKEN_KEY = 'oms_token';
const USER_KEY = 'oms_user';

const AuthContext = createContext(null);

function resolveApiUrl(url = '') {
  const value = String(url || '');
  if (/^https?:\/\//i.test(value)) return value;
  const normalizedPath = value.startsWith('/') ? value : `/${value}`;
  return `${API_BASE}${normalizedPath}`;
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(() => loadStoredUser());
  const [initializing, setInitializing] = useState(true);

  const logout = useCallback(() => {
    setToken('');
    setUser(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }, []);

  const persistSession = useCallback((nextToken, nextUser) => {
    setToken(nextToken || '');
    setUser(nextUser || null);
    if (nextToken) {
      localStorage.setItem(TOKEN_KEY, nextToken);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    if (nextUser) {
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    async function verifySession() {
      const currentToken = token || localStorage.getItem(TOKEN_KEY) || '';
      if (!currentToken) {
        if (!ignore) setInitializing(false);
        return;
      }

      try {
        const res = await fetch(resolveApiUrl('/api/auth/me'), {
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        });

        if (res.status === 401 || res.status === 403) {
          if (!ignore) logout();
          return;
        }

        if (!res.ok) return;

        const data = await res.json();
        if (!ignore && data.user) {
          setUser(data.user);
          localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        }
      } catch {
        // Keep cached session if network blips transiently
      } finally {
        if (!ignore) setInitializing(false);
      }
    }

    verifySession();
    return () => {
      ignore = true;
    };
  }, [token, logout]);

  const authFetch = useCallback(
    async (url, options = {}) => {
      const headers = new Headers(options.headers || {});
      const activeToken = token || localStorage.getItem(TOKEN_KEY) || '';
      if (activeToken && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }
      if (user?.role === 'admin' && !headers.has('x-user-role')) {
        headers.set('x-user-role', 'admin');
      }

      const res = await fetch(resolveApiUrl(url), {
        ...options,
        headers,
      });

      if (res.status === 401) {
        logout();
      }

      return res;
    },
    [token, user, logout]
  );

  const value = useMemo(
    () => ({
      token,
      user,
      role: user?.role || null,
      isAdmin: user?.role === 'admin',
      isAuthenticated: Boolean(token && user),
      initializing,
      apiBase: API_BASE,
      persistSession,
      logout,
      authFetch,
    }),
    [token, user, initializing, persistSession, logout, authFetch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}