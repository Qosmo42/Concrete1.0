import { Link } from 'react-router-dom';
import { Shield, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

export const ROLE_LEVELS = {
  citizen: 1,
  junior_officer: 2,
  road_inspector: 3,
  contractor: 3,
  executive_engineer: 4,
  district_authority: 5,
  state_authority: 6,
  admin: 7,
  super_admin: 7,
};

export const ROLE_LABELS = {
  citizen: 'Citizen',
  junior_officer: 'Junior Officer',
  road_inspector: 'Road Inspector',
  executive_engineer: 'Executive Engineer',
  district_authority: 'District Authority',
  state_authority: 'State Authority',
  contractor: 'Contractor',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

export function useUserRole() {
  const { user, isLoadingAuth } = useAuth();
  const role = user?.role || 'citizen';
  return { role, loading: isLoadingAuth, level: ROLE_LEVELS[role] || 1 };
}

export default function RoleGuard({ children, allowedRoles, minLevel }) {
  const { role, loading, level } = useUserRole();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const hasAccess =
    role === 'super_admin' ||
    (minLevel ? level >= minLevel : allowedRoles ? allowedRoles.includes(role) : true);

  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-center p-6">
        <div className="w-16 h-16 rounded-2xl bg-destructive/10 flex items-center justify-center">
          <Lock className="w-8 h-8 text-destructive" />
        </div>
        <div>
          <h2 className="text-lg font-bold font-sora text-foreground">Access Restricted</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Your current role (<span className="font-semibold">{ROLE_LABELS[role] || role}</span>) does not have permission to view this dashboard.
          </p>
        </div>
        <Link to="/">
          <Button variant="outline" size="sm">
            <Shield className="w-4 h-4 mr-2" />
            Return Home
          </Button>
        </Link>
      </div>
    );
  }

  return children;
}
