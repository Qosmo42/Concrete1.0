import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

const NotFoundPage = () => (
  <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center">
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
      <Compass className="h-8 w-8" />
    </div>
    <p className="mt-5 text-sm font-semibold uppercase tracking-widest text-brand-600">404 Error</p>
    <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Page not found</h1>
    <p className="mt-2 max-w-md text-sm text-slate-500">
      The page you are looking for doesn&apos;t exist or may have been moved.
    </p>
    <Link to="/dashboard" className="btn-primary mt-6">
      <ArrowLeft className="h-4 w-4" />
      Back to Dashboard
    </Link>
  </div>
);

export default NotFoundPage;
