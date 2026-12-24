import React, { useState } from 'react';
import { Mail, MapPin, Phone, Send } from 'lucide-react';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { isValidEmail } from '../utils/helpers';

const inputCls = 'mt-1.5 w-full rounded-2xl border border-cream-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-forest';
const EMPTY = { name: '', email: '', subject: 'General question', message: '' };

export default function Contact() {
  const { addToast } = useApp();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = 'Please tell us your name.';
    if (!isValidEmail(form.email)) next.email = 'Enter a valid email address.';
    if (form.message.trim().length < 10) next.message = 'Your message should be at least 10 characters.';
    setErrors(next);
    if (Object.keys(next).length) return;
    addToast("We'll reply within one business day.", { title: 'Message sent', type: 'success' });
    setForm(EMPTY);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20">
      <h1 className="font-display text-4xl font-extrabold text-forest">Get in touch</h1>
      <p className="mt-2 max-w-xl text-charcoal-400">Questions, partnership ideas, or feedback? Our team reads every message.</p>
      <div className="mt-10 grid lg:grid-cols-3 gap-10">
        <form onSubmit={submit} noValidate className="lg:col-span-2 rounded-3xl bg-white border border-cream-300 p-6 sm:p-8 shadow-card space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-sm font-medium text-charcoal-600">Name
              <input value={form.name} onChange={set('name')} className={inputCls} aria-invalid={!!errors.name} />
              {errors.name && <span className="mt-1 block text-xs text-red-600">{errors.name}</span>}
            </label>
            <label className="block text-sm font-medium text-charcoal-600">Email
              <input type="email" value={form.email} onChange={set('email')} className={inputCls} aria-invalid={!!errors.email} />
              {errors.email && <span className="mt-1 block text-xs text-red-600">{errors.email}</span>}
            </label>
          </div>
          <label className="block text-sm font-medium text-charcoal-600">Topic
            <select value={form.subject} onChange={set('subject')} className={inputCls}>
              <option>General question</option><option>Partner with us</option><option>Report a problem</option><option>Press</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-charcoal-600">Message
            <textarea rows={6} value={form.message} onChange={set('message')} className={inputCls} aria-invalid={!!errors.message} />
            {errors.message && <span className="mt-1 block text-xs text-red-600">{errors.message}</span>}
          </label>
          <Button type="submit"><Send className="h-4 w-4" /> Send message</Button>
        </form>
        <aside className="space-y-4">
          {[[Mail, 'hello@helphands.org'], [Phone, '(512) 555-0148'], [MapPin, 'Austin, TX']].map(([Icon, text]) => (
            <div key={text} className="flex items-center gap-3 rounded-2xl bg-white border border-cream-300 p-4 shadow-card">
              <span className="h-10 w-10 rounded-xl bg-sage-100 text-forest flex items-center justify-center"><Icon className="h-4 w-4" /></span>
              <span className="text-sm font-medium text-charcoal">{text}</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
