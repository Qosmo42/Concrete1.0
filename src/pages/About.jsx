import React from 'react';
import { HeartHandshake, ShieldCheck, Sprout } from 'lucide-react';
import { MEDIA, SUCCESS_STORIES, TEAM_MEMBERS } from '../data/mockData';

const VALUES = [
  { Icon: HeartHandshake, title: 'Neighbors first', text: 'Every feature starts with the people showing up on a Saturday morning.' },
  { Icon: ShieldCheck, title: 'Trusted partners', text: 'Every nonprofit is vetted before a single shift goes live.' },
  { Icon: Sprout, title: 'Lasting impact', text: 'We measure outcomes, not just hours, so service keeps growing.' },
];

export default function About() {
  return (
    <div className="pt-32 pb-20">
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-forest text-balance">We make showing up for each other easy.</h1>
          <p className="mt-5 text-charcoal-500 leading-relaxed">HelpHands began with a simple idea: most people want to help, they just don't know where to start. We connect compassionate neighbors with trusted local nonprofits and make every hour of service count.</p>
        </div>
        <img src={MEDIA.aboutStory} alt="HelpHands volunteers sharing a moment together" className="h-80 w-full rounded-3xl object-cover shadow-elevated" />
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-20 grid md:grid-cols-3 gap-6">
        {VALUES.map(({ Icon, title, text }) => (
          <div key={title} className="rounded-3xl bg-white border border-cream-300 p-6 shadow-card">
            <span className="h-11 w-11 rounded-2xl bg-sage-100 text-forest flex items-center justify-center"><Icon className="h-5 w-5" /></span>
            <h2 className="mt-4 font-display text-lg font-bold text-charcoal">{title}</h2>
            <p className="mt-1 text-sm text-charcoal-400 leading-relaxed">{text}</p>
          </div>
        ))}
      </section>

      <section id="team" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-20 scroll-mt-28">
        <h2 className="font-display text-3xl font-extrabold text-forest">Leadership team</h2>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {TEAM_MEMBERS.map((m) => (
            <div key={m.name} className="rounded-3xl bg-white border border-cream-300 overflow-hidden shadow-card">
              <img src={m.image} alt={m.name} className="h-56 w-full object-cover object-top" />
              <div className="p-5">
                <h3 className="font-display font-bold text-charcoal">{m.name}</h3>
                <p className="text-xs font-semibold text-peach-600">{m.role}</p>
                <p className="mt-2 text-sm text-charcoal-400 leading-relaxed">{m.bio}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-20">
        <h2 className="font-display text-3xl font-extrabold text-forest">Impact stories</h2>
        <div className="mt-8 grid md:grid-cols-3 gap-6">
          {SUCCESS_STORIES.slice(0, 3).map((s) => (
            <article key={s.id} className="rounded-3xl bg-white border border-cream-300 overflow-hidden shadow-card">
              <img src={s.image} alt="" className="h-44 w-full object-cover" />
              <div className="p-5">
                <p className="text-xs font-medium text-charcoal-400">{s.eyebrow} · {s.date}</p>
                <h3 className="mt-1 font-display font-bold text-charcoal">{s.title}</h3>
                <p className="mt-2 text-sm text-charcoal-400 line-clamp-3">{s.summary}</p>
                <p className="mt-3 text-sm font-bold text-forest">{s.stat} <span className="font-medium text-charcoal-400">{s.statLabel}</span></p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
