import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { useAuth } from '../context/AuthContext';

export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <PublicLayout>
      <div className="flex min-h-[calc(100vh-14rem)] flex-col items-center justify-center px-4 py-20 text-center">
        <p className="font-mono text-sm font-medium text-[#2563EB] tabular-nums">404</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#172554] dark:text-white">
          Page not found
        </h1>
        <p className="mt-3 max-w-md text-sm text-slate-600 dark:text-slate-400">
          The page you are looking for does not exist or may have been moved.
        </p>
        <Link
          to={user ? '/dashboard' : '/'}
          className="mt-7 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{user ? 'Back to Dashboard' : 'Return Home'}</span>
        </Link>
      </div>
    </PublicLayout>
  );
}
