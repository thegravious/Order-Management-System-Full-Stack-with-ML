import { useEffect, useState } from 'react';
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', adminOnly: true, end: true },
  { to: '/new-order', label: 'New Order', adminOnly: false },
  { to: '/orders', label: 'All Orders', adminOnly: false },
  { to: '/pending', label: 'Pending Orders', adminOnly: false },
  { to: '/dispatch', label: 'Dispatch', adminOnly: false },
  { to: '/vendors', label: 'Vendors', adminOnly: false },
  { to: '/ocr-lab', label: 'OCR Lab', adminOnly: true, highlight: true },
  { to: '/rate-master', label: 'Rate Master', adminOnly: true },
  { to: '/reports', label: 'Reports', adminOnly: true },
  { to: '/activity', label: 'Activity History', adminOnly: true },
  { to: '/recycle-bin', label: 'Recycle Bin', adminOnly: true },
  { to: '/settings', label: 'Settings', adminOnly: true },
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('oms-theme') === 'dark'
        ? 'dark'
        : 'light';
    } catch {
      return 'light';
    }
  });

  const visibleNav = NAV_ITEMS.filter((item) =>
    item.adminOnly ? isAdmin : true
  );

  useEffect(() => {
    document.documentElement.classList.toggle(
      'dark',
      theme === 'dark'
    );

    document.documentElement.style.colorScheme = theme;

    try {
      localStorage.setItem('oms-theme', theme);
    } catch {
      // Theme remains active for this session.
    }
  }, [theme]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  function toggleTheme() {
    setTheme((current) =>
      current === 'dark' ? 'light' : 'dark'
    );
  }

  function handleLogout() {
    setMobileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white text-slate-900 dark:bg-slate-950 dark:text-white">
      <div>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              OMS Portal
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isAdmin ? 'Administrator Access' : 'Staff Access'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`
              }
            >
              <span>{item.label}</span>
              {item.highlight && (
                <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black tracking-wider uppercase text-zinc-950">
                  ML
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
        {user && (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                {user.name}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {user.email}
              </div>
            </div>

            <span
              className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                isAdmin
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {user.role}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className="w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-white lg:flex-row">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950 lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            ☰
          </button>

          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
              OMS Portal
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {isAdmin ? 'Administrator Access' : 'Staff Access'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>

          {user && (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {user.role}
            </span>
          )}
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />

          <aside className="relative z-10 h-full w-64 max-w-[80vw] border-r border-slate-200 shadow-xl dark:border-slate-800">
            {sidebarContent}
          </aside>
        </div>
      )}

      <aside className="hidden w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 lg:block">
        {sidebarContent}
      </aside>

      <main className="min-w-0 flex-1 overflow-x-hidden">
        <Outlet context={{ theme, toggleTheme }} />
      </main>
    </div>
  );
}