import React from 'react';
import { ArrowRight, BookOpen, HeartHandshake, Leaf, Palette, PawPrint, Quote, Sparkles, Stethoscope, Utensils } from 'lucide-react';
import { Link } from 'react-router-dom';
import Button from '../components/ui/Button';
import StatCard from '../components/StatCard';
import Avatar from '../components/Avatar';
import OpportunityCard from '../components/OpportunityCard';
import { useApp } from '../context/AppContext';
import { CATEGORIES, IMPACT_STATS, MEDIA, TESTIMONIALS } from '../data/mockData';

const ICONS = { BookOpen, HeartHandshake, Leaf, Palette, PawPrint, Stethoscope, Utensils };

export default function Home() {
  const { opportunities } = useApp();
  const featured = opportunities.filter((o) => o.featured).slice(0, 3);
  const shown = featured.length ? featured : opportunities.slice(0, 3);

  return (
    <>
      <section className="relative min-h-[88vh] flex items-center overflow-hidden bg-forest-900">
        <img src={MEDIA.heroVolunteers} alt="Volunteers working together outdoors" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-forest-900/90 via-forest-900/60 to-forest-900/20" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20 text-white">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/20 px-4 py-1.5 text-xs font-medium backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-peach" /> Community volunteering, made simple
          </span>
          <h1 className="mt-6 max-w-2xl font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight text-balance">
            Small acts, <span className="text-peach">shared hands</span>, stronger neighborhoods.
          </h1>
          <p className="mt-5 max-w-xl text-base sm:text-lg text-sage-100/90 leading-relaxed">
            Find trusted local shifts, ask your community for support, and track every hour of service in one place.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button to="/opportunities" variant="peach" size="lg">Find opportunities <ArrowRight className="h-4 w-4" /></Button>
            <Button to="/help-request" variant="outline-light" size="lg">Request help</Button>
          </div>
        </div>
      </section>

      <section className="bg-forest-800 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {IMPACT_STATS.map((s) => <StatCard key={s.label} {...s} dark />)}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <h2 className="font-display text-3xl font-extrabold text-forest">Pick a cause that moves you</h2>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CATEGORIES.map((c) => {
            const Icon = ICONS[c.icon] || Sparkles;
            return (
              <Link key={c.id} to={`/opportunities?category=${encodeURIComponent(c.id)}`} className="group rounded-3xl bg-white border border-cream-300 p-6 shadow-card hover:shadow-elevated hover:-translate-y-1 transition-all">
                <span className={`h-11 w-11 rounded-2xl flex items-center justify-center ${c.accent}`}><Icon className="h-5 w-5" /></span>
                <h3 className="mt-4 font-display font-bold text-charcoal group-hover:text-forest">{c.name}</h3>
                <p className="mt-1 text-sm text-charcoal-400 line-clamp-2">{c.description}</p>
                <p className="mt-3 text-xs font-semibold text-forest">{c.count} open shifts</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="bg-cream-200/60 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-extrabold text-forest">Happening this week</h2>
            <Button to="/opportunities" variant="secondary" size="sm">View all <ArrowRight className="h-3.5 w-3.5" /></Button>
          </div>
          <div className="mt-8 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {shown.map((o) => <OpportunityCard key={o.id} opportunity={o} />)}
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <h2 className="font-display text-3xl font-extrabold text-forest">Neighbors, in their words</h2>
        <div className="mt-8 grid md:grid-cols-3 gap-6">
          {TESTIMONIALS.slice(0, 3).map((t) => (
            <figure key={t.id} className="rounded-3xl bg-white border border-cream-300 p-6 shadow-card">
              <Quote className="h-6 w-6 text-peach-500" />
              <blockquote className="mt-3 text-sm text-charcoal-500 leading-relaxed">{t.quote}</blockquote>
              <figcaption className="mt-5 flex items-center gap-3">
                <Avatar src={t.avatar} name={t.name} size="md" />
                <span><span className="block text-sm font-semibold text-charcoal">{t.name}</span><span className="block text-xs text-charcoal-400">{t.role}</span></span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="relative overflow-hidden bg-forest-900 py-20 text-white">
        <img src={MEDIA.ctaHands} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="relative max-w-3xl mx-auto px-4 text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold">Ready to lend a hand?</h2>
          <p className="mt-3 text-sage-100/90">Create a free profile and book your first shift in under two minutes.</p>
          <div className="mt-7"><Button to="/register" variant="peach" size="lg">Join HelpHands free</Button></div>
        </div>
      </section>
    </>
  );
}
