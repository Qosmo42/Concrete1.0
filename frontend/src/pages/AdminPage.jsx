import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import BrandLogo from '../components/BrandLogo';
import { api } from '../api';

const cls =
  'w-full rounded-2xl border border-cream-300 bg-cream-50 px-4 py-3 text-sm text-charcoal focus:outline-none focus:border-forest focus:bg-white transition-colors';

export default function AdminPage() {
  const { isAuthenticated, user, login } = useApp();
  const [form, setForm] = useState({ email: 'admin@helphands.demo', password: '' });
  const [health, setHealth] = useState({ state: 'loading', database: '' });

  useEffect(() => {
    let active = true;
    api('/health')
      .then((res) => {
        if (active) {
          setHealth({
            state: 'online',
            database: (res?.database || 'unknown').toUpperCase(),
          });
        }
      })
      .catch(() => {
        if (active) setHealth({ state: 'offline', database: '' });
      });
    return () => {
      active = false;
    };
  }, []);

  if (isAuthenticated && user.role === 'admin') return <RoleDashboard />;

  const submit = (e) => {
    e.preventDefault();
    login(form.email.trim(), form.password);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-cream via-sage-50 to-cream-200 flex items-center justify-center p-5">
      <div className="w-full max-w-md space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-500 hover:text-forest transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to HelpHands
        </Link>

        <form
          onSubmit={submit}
          className="w-full rounded-3xl bg-white border border-cream-300 p-8 shadow-elevated space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <BrandLogo size="md" to="/" />
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-forest-500">
                <ShieldCheck className="h-4 w-4" />
                Admin Portal
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                health.state === 'online'
                  ? 'bg-sage-50 text-forest border-sage-200'
                  : health.state === 'offline'
                  ? 'bg-peach-50 text-peach-600 border-peach-200'
                  : 'bg-cream-100 text-charcoal-400 border-cream-300'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {health.state === 'online'
                ? health.database
                : health.state === 'offline'
                ? 'API Offline'
                : 'Checking...'}
            </span>
          </div>

          <p className="text-sm text-charcoal-500">
            Sign in with your administrator credentials to manage volunteer applications and review community help requests.
          </p>

          {isAuthenticated && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl px-4 py-2.5">
              This account does not have administrator access.
            </p>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-charcoal-500 mb-1.5">
                Admin email
              </label>
              <input
                className={cls}
                type="email"
                placeholder="admin@helphands.demo"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-charcoal-500 mb-1.5">
                Password
              </label>
              <input
                className={cls}
                type="password"
                placeholder="Enter admin password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
          </div>

          <button className="w-full rounded-2xl bg-forest hover:bg-forest-600 transition-colors py-3 text-sm font-semibold text-white shadow-soft">
            Open admin dashboard
          </button>
        </form>
      </div>
    </div>
  );
}
