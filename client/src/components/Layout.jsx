import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', adminOnly: true, end: true },
  { to: '/new-order', label: 'New Order', adminOnly: false },
  { to: '/orders', label: 'All Orders', adminOnly: false },
  { to: '/pending', label: 'Pending Orders', adminOnly: false },
  { to: '/vendors', label: 'Vendors', adminOnly: false },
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

  const visibleNav = NAV_ITEMS.filter((item) => (item.adminOnly ? isAdmin : true));

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  function handleLogout() {
    setMobileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  }

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-white">
      <div>
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900">
              OMS Portal
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {isAdmin ? 'Administrator Access' : 'Staff Access'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <nav className="p-3 space-y-1">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block px-3 py-2 rounded-lg text-sm font-medium transition ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 space-y-3">
        {user && (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">
                {user.name}
              </div>
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
            </div>
            <span
              className={`shrink-0 px-2 py-0.5 text-[11px] font-semibold uppercase rounded ${
                isAdmin
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              {user.role}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            ☰
          </button>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">
              OMS Portal
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {isAdmin ? 'Administrator Access' : 'Staff Access'}
            </div>
          </div>
        </div>

        {user && (
          <span
            className={`shrink-0 px-2 py-0.5 text-[10px] font-semibold uppercase rounded ${
              isAdmin
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            {user.role}
          </span>
        )}
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full border-r border-slate-200 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200">
        {sidebarContent}
      </aside>

      <main className="flex-1 min-w-0 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}