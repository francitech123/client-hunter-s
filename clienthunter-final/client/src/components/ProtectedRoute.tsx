import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';

export function ProtectedRoute() {
  const { session, loading } = useAuth();
  if (loading) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading…</div>;
  }
  return session ? <Outlet /> : <Navigate to="/login" replace />;
}
