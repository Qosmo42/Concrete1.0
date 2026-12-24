import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { isValidEmail } from '../utils/helpers';

const inputCls = 'mt-1.5 w-full rounded-2xl border border-cream-300 bg-white px-4 py-3 text-sm focus:outline-none focus:border-forest';

export default function Login() {
  const { isAuthenticated, login } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '', role: 'volunteer' });
  const [errors, setErrors] = useState({});

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (!isValidEmail(form.email)) next.email = 'Enter a valid email address.';
    if (form.password.length < 6) next.password = 'Password must be at least 6 characters.';
    setErrors(next);
    if (Object.keys(next).length) return;
    login(form.email.trim(), undefined, form.role);
    navigate(location.state?.from || '/dashboard', { replace: true });
  };

  return (
    <AuthLayout sideTitle="Welcome back, neighbor." sideSubtitle="Pick up where you left off and see who needs a hand this week."
      sideQuote="Two hours on a Saturday changed how I see my own street." sideAuthor="Hannah L., volunteer since 2025">
      <h1 className="font-display text-3xl font-extrabold text-forest">Log in</h1>
      <p className="mt-1 text-sm text-charcoal-400">Demo mode: choose a role; any valid email and a 6+ character password works.</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-4">
        <label className="block text-sm font-medium text-charcoal-600">Login as
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls}>
            <option value="volunteer">Volunteer</option>
            <option value="help-seeker">Help Seeker</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-charcoal-600">Email
          <input type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} aria-invalid={!!errors.email} />
          {errors.email && <span className="mt-1 block text-xs text-red-600">{errors.email}</span>}
        </label>
        <label className="block text-sm font-medium text-charcoal-600">Password
          <input type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputCls} aria-invalid={!!errors.password} />
          {errors.password && <span className="mt-1 block text-xs text-red-600">{errors.password}</span>}
        </label>
        <Button type="submit" size="lg" className="w-full">Log in</Button>
      </form>
      <p className="mt-6 text-sm text-charcoal-400">New here? <Link to="/register" className="font-semibold text-forest hover:underline">Create a free account</Link></p>
    </AuthLayout>
  );
}
