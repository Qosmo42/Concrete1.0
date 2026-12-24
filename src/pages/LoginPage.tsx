import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/api';
import { getRoleDashboardPath } from '../types';
import { SafeImage } from '../components/ui/SafeImage';

const SAMPLE_ACCOUNTS = [
  { role: 'Admin', email: 'admin@nexgile-edusage.edu', pass: 'Admin@123' },
  { role: 'Admission Officer', email: 'officer@nexgile-edusage.edu', pass: 'Officer@123' },
  { role: 'Reviewer / Faculty', email: 'reviewer@nexgile-edusage.edu', pass: 'Reviewer@123' },
  { role: 'Student / Applicant', email: 'priya.sharma@student.edu', pass: 'Student@123' },
  { role: 'Financial Aid Officer', email: 'finaid@nexgile-edusage.edu', pass: 'FinAid@123' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submitLogin = async (targetEmail: string, targetPassword: string) => {
    setError('');
    setLoading(true);
    try {
      const user = await login(targetEmail, targetPassword);
      navigate(getRoleDashboardPath(user.role));
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitLogin(email, password);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden">
        <SafeImage
          src="/src/assets/images/campus_library_study_1797828088856.jpg"
          alt="Nexgile-EduSage university reading room"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col justify-end p-10 text-white">
          <Link to="/" className="text-xl font-bold tracking-tight mb-3">Nexgile EduSage</Link>
          <p className="text-sm text-slate-200 max-w-md leading-relaxed">
            Centralized admission applications, faculty rubric evaluation, scholarship review, campus events, and enrollment analytics in one authenticated portal.
          </p>
        </div>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <Link to="/" className="text-sm font-semibold text-blue-700 dark:text-blue-400 hover:underline lg:hidden">
              ← Back to Nexgile EduSage
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Sign in to your portal</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Enter your registered email and password to access your role dashboard.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            {error && (
              <div className="p-3 text-sm rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
                placeholder="name@nexgile-edusage.edu"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-700"
                placeholder="Enter password"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <div className="text-center text-xs text-slate-600 dark:text-slate-400 pt-1">
              New applicant?{' '}
              <Link to="/register" className="font-medium text-blue-700 dark:text-blue-400 hover:underline">
                Create an account
              </Link>
            </div>
          </form>

          <div className="mt-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">Quick Sign-In (Seeded Portal Roles)</h2>
            <div className="space-y-2">
              {SAMPLE_ACCOUNTS.map((acct) => (
                <button
                  key={acct.role}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword(acct.pass);
                    submitLogin(acct.email, acct.pass);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left"
                >
                  <span className="font-medium text-slate-900 dark:text-slate-100">{acct.role}</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 truncate ml-2">{acct.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
