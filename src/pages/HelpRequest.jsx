import React, { useState } from 'react';
import { HandHeart, MapPin, Send } from 'lucide-react';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { CATEGORIES, LOCATIONS, MEDIA } from '../data/mockData';
import { getRelativeTime } from '../utils/helpers';

const URGENCY_TONE = { High: 'red', Medium: 'amber', Low: 'emerald' };
const inputCls = 'mt-1.5 w-full rounded-2xl border border-cream-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-forest';
const EMPTY = { title: '', category: CATEGORIES[0].id, location: LOCATIONS[1], urgency: 'Medium', description: '' };

export default function HelpRequest() {
  const { user, helpRequests, addHelpRequest, pledgeSupport, addToast } = useApp();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (form.title.trim().length < 5) next.title = 'Give your request a short title (5+ characters).';
    if (form.description.trim().length < 20) next.description = 'Please describe what you need in at least 20 characters.';
    setErrors(next);
    if (Object.keys(next).length) {
      addToast('Please fix the highlighted fields.', { type: 'warning' });
      return;
    }
    addHelpRequest({ ...form, title: form.title.trim(), description: form.description.trim(), requesterName: user.name, image: MEDIA.ctaHands });
    setForm(EMPTY);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20">
      <h1 className="font-display text-4xl font-extrabold text-forest">Ask your community for help</h1>
      <p className="mt-2 max-w-2xl text-charcoal-400">Share what you need. Verified neighbors and nonprofits can pledge their support.</p>

      <div className="mt-10 grid lg:grid-cols-5 gap-10">
        <form onSubmit={submit} noValidate className="lg:col-span-2 rounded-3xl bg-white border border-cream-300 p-6 shadow-card space-y-4 self-start">
          <label className="block text-sm font-medium text-charcoal-600">Title
            <input value={form.title} onChange={set('title')} className={inputCls} placeholder="e.g. Help moving donated books" aria-invalid={!!errors.title} />
            {errors.title && <span className="mt-1 block text-xs text-red-600">{errors.title}</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium text-charcoal-600">Category
              <select value={form.category} onChange={set('category')} className={inputCls}>{CATEGORIES.map((c) => <option key={c.id}>{c.name}</option>)}</select>
            </label>
            <label className="block text-sm font-medium text-charcoal-600">Urgency
              <select value={form.urgency} onChange={set('urgency')} className={inputCls}><option>High</option><option>Medium</option><option>Low</option></select>
            </label>
          </div>
          <label className="block text-sm font-medium text-charcoal-600">Location
            <select value={form.location} onChange={set('location')} className={inputCls}>{LOCATIONS.slice(1).map((l) => <option key={l}>{l}</option>)}</select>
          </label>
          <label className="block text-sm font-medium text-charcoal-600">What do you need?
            <textarea value={form.description} onChange={set('description')} rows={5} className={inputCls} aria-invalid={!!errors.description} />
            {errors.description && <span className="mt-1 block text-xs text-red-600">{errors.description}</span>}
          </label>
          <Button type="submit" className="w-full"><Send className="h-4 w-4" /> Submit request</Button>
        </form>

        <section className="lg:col-span-3 space-y-4" aria-label="Community requests">
          {helpRequests.map((r) => (
            <article key={r.id} className="flex flex-col sm:flex-row gap-4 rounded-3xl bg-white border border-cream-300 p-5 shadow-card">
              {r.image && <img src={r.image} alt="" className="h-32 sm:h-auto sm:w-36 rounded-2xl object-cover" />}
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={URGENCY_TONE[r.urgency] || 'sage'} size="xs">{r.urgency} urgency</Badge>
                  <Badge tone="cream" size="xs">{r.status}</Badge>
                  <span className="text-xs text-charcoal-400">{getRelativeTime(r.createdAt)}</span>
                </div>
                <h2 className="mt-2 font-display text-lg font-bold text-charcoal">{r.title}</h2>
                <p className="mt-1 text-sm text-charcoal-500 leading-relaxed line-clamp-3">{r.description}</p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-charcoal-400"><MapPin className="h-3.5 w-3.5" />{r.location} · {r.requesterName}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-forest">{r.supporters || 0} neighbors pledged</span>
                  <Button size="sm" variant="sage" onClick={() => pledgeSupport(r.id)}><HandHeart className="h-3.5 w-3.5" /> I can help</Button>
                </div>
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
