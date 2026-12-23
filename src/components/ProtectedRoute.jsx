import { Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import RoleGuard from '@/components/authority/RoleGuard';

const DefaultFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center bg-background">
    <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
  </div>
);

export default function ProtectedRoute({ fallback = <DefaultFallback />, unauthenticatedElement, allowedRoles }) {
  const { isAuthenticated, isLoadingAuth, authChecked } = useAuth();

  if (isLoadingAuth || !authChecked) {
    return fallback;
  }

  if (!isAuthenticated) {
    return unauthenticatedElement;
  }

  if (allowedRoles) {
    return (
      <RoleGuard allowedRoles={allowedRoles}>
        <Outlet />
      </RoleGuard>
    );
  }

  return <Outlet />;
}
