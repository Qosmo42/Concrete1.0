import { Navigate, Outlet } from 'react-router-dom';
import { useAppSelector } from '../store/hooks';

export default function ProtectedRoute() {
  const { user, status } = useAppSelector((s) => s.auth);

  if (status === 'loading') {
    return <div className="flex h-screen items-center justify-center text-slate-500">Loading...</div>;
  }
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}