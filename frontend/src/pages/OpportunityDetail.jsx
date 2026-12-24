import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, CheckCircle2, Clock, Heart, MapPin, ShieldCheck, Users } from 'lucide-react';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Avatar from '../components/Avatar';
import EmptyState from '../components/ui/EmptyState';
import { useApp } from '../context/AppContext';
import { formatDate, getSlotUrgency } from '../utils/helpers';

const List = ({ title, items }) => !items?.length ? null : (
  <section className="mt-8">
    <h2 className="font-display text-xl font-bold text-charcoal">{title}</h2>
    <ul className="mt-3 space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5 text-sm text-charcoal-500 leading-relaxed">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-forest" />{item}
        </li>
      ))}
    </ul>
  </section>
);

export default function OpportunityDetail() {
  const { id } = useParams();
  const { opportunities, applyToOpportunity, withdrawApplication, toggleSaveOpportunity } = useApp();
  const [note, setNote] = useState('');
  const opp = opportunities.find((o) => o.id === id);

  if (!opp) {
    return (
      <div className="max-w-3xl mx-auto px-4 pt-36 pb-24">
        <EmptyState title="Opportunity not found" description="This shift may have been filled or removed."
          actionLabel="Browse all opportunities" actionTo="/opportunities" />
      </div>
    );
  }

  const slots = getSlotUrgency(opp.liveAvailableSlots, opp.totalSlots);
  const full = opp.liveAvailableSlots <= 0 && !opp.isApplied;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-20">
      <Link to="/opportunities" className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-400 hover:text-forest">
        <ArrowLeft className="h-4 w-4" /> All opportunities
      </Link>
      <div className="mt-5 h-64 sm:h-96 rounded-3xl overflow-hidden bg-cream-200">
        <img src={opp.image} alt={opp.title} className="h-full w-full object-cover" />
      </div>

      <div className="mt-8 grid lg:grid-cols-3 gap-10">
        <article className="lg:col-span-2">
          <div className="flex flex-wrap gap-2"><Badge tone="sage">{opp.category}</Badge>{opp.urgency && <Badge tone="peach">{opp.urgency}</Badge>}</div>
          <h1 className="mt-3 font-display text-3xl sm:text-4xl font-extrabold text-charcoal">{opp.title}</h1>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-charcoal-500">
            <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4 text-forest" />{formatDate(opp.date, { weekday: 'long' })}</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-forest" />{opp.time} · {opp.duration}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-forest" />{opp.venue || opp.location}</span>
          </div>
          <p className="mt-6 text-charcoal-500 leading-relaxed">{opp.fullDescription}</p>
          {opp.impactMetric && <p className="mt-4 rounded-2xl bg-sage-100 px-4 py-3 text-sm font-semibold text-forest">Impact: {opp.impactMetric}</p>}
          <List title="What you'll do" items={opp.responsibilities} />
          <List title="Good to know" items={opp.requiredSkills} />
          <List title="Volunteer perks" items={opp.perks} />
        </article>

        <aside className="space-y-5 lg:sticky lg:top-24 self-start">
          <div className="rounded-3xl bg-white border border-cream-300 p-6 shadow-card">
            <Badge tone={slots.tone} dot>{slots.label}</Badge>
            <p className="mt-3 flex items-center gap-2 text-sm text-charcoal-400"><Users className="h-4 w-4" />{opp.totalSlots} volunteers needed in total</p>
            {opp.isApplied ? (
              <div className="mt-5 space-y-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-forest"><CheckCircle2 className="h-4 w-4" /> You're signed up</p>
                <Button variant="danger" className="w-full" onClick={() => withdrawApplication(opp.id)}>Cancel my spot</Button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <label className="block text-xs font-medium text-charcoal-500">
                  Note to the organizer (optional)
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={300}
                    className="mt-1.5 w-full rounded-2xl border border-cream-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-forest" />
                </label>
                <Button className="w-full" disabled={full} onClick={() => applyToOpportunity(opp.id, note.trim())}>
                  {full ? 'Waitlist only' : 'Apply now'}
                </Button>
              </div>
            )}
            <Button variant="secondary" className="mt-3 w-full" onClick={() => toggleSaveOpportunity(opp.id)}>
              <Heart className="h-4 w-4" fill={opp.isSaved ? 'currentColor' : 'none'} /> {opp.isSaved ? 'Saved' : 'Save for later'}
            </Button>
          </div>

          <div className="rounded-3xl bg-white border border-cream-300 p-6 shadow-card">
            <div className="flex items-center gap-3">
              <Avatar src={opp.organizer.avatar} name={opp.organizer.coordinator || opp.organizer.name} size="lg" />
              <div>
                <p className="font-semibold text-charcoal flex items-center gap-1.5">{opp.organizer.name}{opp.organizer.verified && <ShieldCheck className="h-4 w-4 text-forest" aria-label="Verified organizer" />}</p>
                <p className="text-xs text-charcoal-400">Coordinator: {opp.organizer.coordinator}</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-charcoal-500 leading-relaxed">{opp.organizer.bio}</p>
            <p className="mt-3 text-xs text-charcoal-400">{opp.organizer.eventsHosted} events hosted</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
