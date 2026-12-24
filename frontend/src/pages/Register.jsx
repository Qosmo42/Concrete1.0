import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { LOCATIONS } from '../data/mockData';
import { isValidEmail } from '../utils/helpers';

const inputCls = 'mt-1.5 w-full rounded-2xl border border-cream-300 bg-white px-4 py-3 text-sm focus:outline-none focus:border-forest';

export default function Register() {
  const { isAuthenticated, register } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', location: LOCATIONS[1], password: '', role: 'volunteer', terms: false });
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Please enter your full name.';
    if (!isValidEmail(form.email)) next.email = 'Enter a valid email address.';
    if (form.password.length < 8) next.password = 'Password must be at least 8 characters.';
    if (!form.terms) next.terms = 'Please accept the community guidelines.';
    setErrors(next);
    if (Object.keys(next).length) return;
    if (await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, location: form.location, role: form.role }))
      navigate('/dashboard', { replace: true });
  };

  return (
    <AuthLayout sideTitle="Your first shift is two minutes away." sideSubtitle="Create a free profile, book a shift, and start tracking your service hours."
      sideQuote="I signed up on Tuesday and was packing food boxes by Saturday." sideAuthor="Marcus T., new volunteer">
      <h1 className="font-display text-3xl font-extrabold text-forest">Join HelpHands</h1>
      <form onSubmit={submit} noValidate className="mt-8 space-y-4">
        <label className="block text-sm font-medium text-charcoal-600">Full name
          <input autoComplete="name" value={form.name} onChange={set('name')} className={inputCls} aria-invalid={!!errors.name} />
          {errors.name && <span className="mt-1 block text-xs text-red-600">{errors.name}</span>}
        </label>
        <label className="block text-sm font-medium text-charcoal-600">Email
          <input type="email" autoComplete="email" value={form.email} onChange={set('email')} className={inputCls} aria-invalid={!!errors.email} />
          {errors.email && <span className="mt-1 block text-xs text-red-600">{errors.email}</span>}
        </label>
        <label className="block text-sm font-medium text-charcoal-600">Register as
          <select value={form.role} onChange={set('role')} className={inputCls}>
            <option value="volunteer">Volunteer</option>
            <option value="help-seeker">Help Seeker</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-charcoal-600">City
          <select value={form.location} onChange={set('location')} className={inputCls}>{LOCATIONS.slice(1).map((l) => <option key={l}>{l}</option>)}</select>
        </label>
        <label className="block text-sm font-medium text-charcoal-600">Password
          <input type="password" autoComplete="new-password" value={form.password} onChange={set('password')} className={inputCls} aria-invalid={!!errors.password} />
          {errors.password && <span className="mt-1 block text-xs text-red-600">{errors.password}</span>}
        </label>
        <label className="flex items-start gap-2.5 text-sm text-charcoal-500">
          <input type="checkbox" checked={form.terms} onChange={set('terms')} className="mt-0.5 h-4 w-4 accent-forest" />
          I agree to the community guidelines.
        </label>
        {errors.terms && <p className="text-xs text-red-600">{errors.terms}</p>}
        <Button type="submit" size="lg" className="w-full">Create account</Button>
      </form>
      <p className="mt-6 text-sm text-charcoal-400">Already volunteering? <Link to="/login" className="font-semibold text-forest hover:underline">Log in</Link></p>
    </AuthLayout>
  );
}
