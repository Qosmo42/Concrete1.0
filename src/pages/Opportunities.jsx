import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SearchX } from 'lucide-react';
import OpportunityCard from '../components/OpportunityCard';
import EmptyState from '../components/ui/EmptyState';
import { useApp } from '../context/AppContext';
import { CATEGORIES, LOCATIONS } from '../data/mockData';
import { matchesDateFilter } from '../utils/helpers';

const DATE_FILTERS = [
  { id: 'all', label: 'Any date' },
  { id: 'this-week', label: 'Next 2 weeks' },
  { id: 'this-month', label: 'Next 6 weeks' },
  { id: 'weekend', label: 'Weekends only' },
];
const selectCls = 'rounded-full border border-cream-300 bg-white px-4 py-2.5 text-sm text-charcoal focus:outline-none focus:border-forest';

export default function Opportunities() {
  const { opportunities } = useApp();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || 'all';
  const location = params.get('location') || 'All Locations';
  const date = params.get('date') || 'all';

  const setParam = (key, value, empty) => {
    const next = new URLSearchParams(params);
    if (!value || value === empty) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return opportunities.filter((o) =>
      (category === 'all' || o.category === category) &&
      (location === 'All Locations' || o.location === location) &&
      matchesDateFilter(o.date, date) &&
      (!needle || `${o.title} ${o.shortDescription} ${o.organizer.name}`.toLowerCase().includes(needle))
    );
  }, [opportunities, q, category, location, date]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20">
      <h1 className="font-display text-4xl font-extrabold text-forest">Volunteer opportunities</h1>
      <p className="mt-2 text-charcoal-400">Showing {results.length} of {opportunities.length} shifts near you.</p>

      <div className="mt-8 flex flex-wrap gap-3">
        <label className="relative flex-1 min-w-[220px]">
          <span className="sr-only">Search opportunities</span>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-300" />
          <input value={q} onChange={(e) => setParam('q', e.target.value, '')} placeholder="Search by title or organizer"
            className="w-full rounded-full border border-cream-300 bg-white pl-11 pr-4 py-2.5 text-sm focus:outline-none focus:border-forest" />
        </label>
        <select aria-label="Category" value={category} onChange={(e) => setParam('category', e.target.value, 'all')} className={selectCls}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Location" value={location} onChange={(e) => setParam('location', e.target.value, 'All Locations')} className={selectCls}>
          {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
        <select aria-label="Date" value={date} onChange={(e) => setParam('date', e.target.value, 'all')} className={selectCls}>
          {DATE_FILTERS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </div>

      {results.length ? (
        <div className="mt-8 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {results.map((o) => <OpportunityCard key={o.id} opportunity={o} />)}
        </div>
      ) : (
        <EmptyState className="mt-8" icon={SearchX} title="No shifts match those filters"
          description="Try a different category or location, or clear your search." actionLabel="Clear filters" onAction={() => setParams({}, { replace: true })} />
      )}
    </div>
  );
}
