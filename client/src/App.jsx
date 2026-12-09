import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';

import Login from './pages/Login';
import Placeholder from './pages/Placeholder';
import Dashboard from './pages/Dashboard';
import NewOrder from './pages/NewOrder';
import AllOrders from './pages/AllOrders';
import Dispatch from './pages/Dispatch';
import Vendors from './pages/Vendors';
import RateMaster from './pages/RateMaster';
import Reports from './pages/Reports';
import ActivityHistory from './pages/ActivityHistory';
import Settings from './pages/Settings';
import OcrLab from './pages/OcrLab';
import RecycleBin from './pages/RecycleBin';

function ProtectedRoute({ children, adminOnly = false }) {
  const { isAuthenticated, isAdmin, initializing } = useAuth();

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to="/orders" replace />;
  }

  return children;
}

export default function App() {
  return (
    <>
      <ToastContainer position="top-right" autoClose={3000} newestOnTop />

      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            {/* Admin-only routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute adminOnly>
                  <Dashboard />
                </ProtectedRoute>
              }
            />

            <Route
              path="/ocr-lab"
              element={
                <ProtectedRoute adminOnly>
                  <OcrLab />
                </ProtectedRoute>
              }
            />

            <Route
              path="/rate-master"
              element={
                <ProtectedRoute adminOnly>
                  <RateMaster />
                </ProtectedRoute>
              }
            />

            <Route
              path="/reports"
              element={
                <ProtectedRoute adminOnly>
                  <Reports />
                </ProtectedRoute>
              }
            />

            <Route
              path="/activity"
              element={
                <ProtectedRoute adminOnly>
                  <ActivityHistory />
                </ProtectedRoute>
              }
            />

            <Route
              path="/recycle-bin"
              element={
                <ProtectedRoute adminOnly>
                  <RecycleBin />
                </ProtectedRoute>
              }
            />

            <Route
              path="/settings"
              element={
                <ProtectedRoute adminOnly>
                  <Settings />
                </ProtectedRoute>
              }
            />

            {/* Shared routes (Admin + Staff) */}
            <Route path="/new-order" element={<NewOrder />} />

            <Route path="/orders" element={<AllOrders view="all" />} />

            <Route path="/pending" element={<AllOrders view="pending" />} />

            <Route path="/dispatch" element={<Dispatch />} />

            <Route path="/vendors" element={<Vendors />} />

            <Route
              path="*"
              element={<Placeholder title="Page not found" />}
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </>
  );
}