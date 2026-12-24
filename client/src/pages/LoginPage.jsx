import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Terminal } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { extractApiError } from '../utils/helpers';

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/dashboard';

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next = {};
    if (!formData.email.trim()) {
      next.email = 'Email address is required.';
    } else if (!/^\S+@\S+\.\S+$/.test(formData.email)) {
      next.email = 'Please enter a valid email address.';
    }
    if (!formData.password) {
      next.password = 'Password is required.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name] || errors.form) {
      setErrors((prev) => ({ ...prev, [name]: '', form: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      await login(formData.email.trim(), formData.password);
      toast.success('Welcome back to DevTrack!');
      navigate(from, { replace: true });
    } catch (error) {
      const msg = extractApiError(error, 'Invalid email or password.');
      setErrors({ form: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Left branding panel */}
      <div className="hidden w-1/2 flex-col justify-between bg-navy-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600">
            <Terminal className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight">DevTrack</span>
        </div>

        <div className="max-w-md space-y-5">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Ship software faster with focused project &amp; task tracking.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Organize engineering projects, prioritize sprint tasks, monitor deadlines, and stay on
            top of overdue work from one clean developer workspace.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="rounded-xl border border-navy-700 bg-navy-800/70 p-4">
              <p className="text-sm font-semibold text-white">Real-time Metrics</p>
              <p className="mt-1 text-xs text-slate-400">
                Live progress charts powered by MongoDB aggregations.
              </p>
            </div>
            <div className="rounded-xl border border-navy-700 bg-navy-800/70 p-4">
              <p className="text-sm font-semibold text-white">JWT Security</p>
              <p className="mt-1 text-xs text-slate-400">
                Strict user ownership on every project and task API.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">DevTrack &bull; Developer Productivity Workspace</p>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Terminal className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold text-slate-900">DevTrack</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sign in to DevTrack</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your credentials to access your developer dashboard.
          </p>

          <form onSubmit={handleSubmit} className="card mt-7 space-y-5 p-6 sm:p-7" noValidate>
            {errors.form && (
              <div
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                role="alert"
              >
                {errors.form}
              </div>
            )}

            <div>
              <label htmlFor="email" className="label-text">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="developer@example.com"
                  className="input-field pl-10"
                />
              </div>
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="password" className="label-text">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  className="input-field pl-10"
                />
              </div>
              {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password}</p>}
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? 'Signing in...' : 'Sign in'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Don&apos;t have an account?{' '}
            <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
