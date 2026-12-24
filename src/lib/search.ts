import type { Dataset, Fact } from '../types';
import { CATEGORIES, STAFF_FIELD_LABELS } from './categories';
import { fmtDate, formatValue, isEmpty } from './format';
import { scoreLine, vsLabel } from './generate';

export interface SearchEntry {
  id: string;
  title: string;      // e.g. "Dame Sarr · Pre-Duke · Pro / club team"
  text: string;       // the fact value
  path: string;       // route to jump to
  group: 'Players' | 'Staff' | 'Games' | 'Media' | 'Custom';
  missing?: boolean;
  unverified?: boolean;
  hay: string;
}

export function buildIndex(ds: Dataset): SearchEntry[] {
  const out: SearchEntry[] = [];
  const push = (e: Omit<SearchEntry, 'hay'>) => out.push({ ...e, hay: `${e.title} ${e.text}`.toLowerCase() });
  for (const p of ds.players) {
    for (const cat of CATEGORIES) {
      const block = p.categories[cat.key] as unknown as Record<string, Fact>;
      for (const f of cat.fields) {
        const fact = block?.[f.key];
        if (!fact) continue;
        push({
          id: `${p.id}.${cat.key}.${f.key}`, group: 'Players',
          title: `${p.name} · ${cat.label} · ${f.label}`,
          text: isEmpty(fact.value) ? '— missing' : formatValue(fact.value, f.key),
          path: `/players/${p.id}?cat=${cat.key}`, missing: isEmpty(fact.value), unverified: fact.needsVerification,
        });
      }
    }
  }
  for (const s of ds.staff) {
    push({ id: `st.${s.id}`, group: 'Staff', title: `${s.name} · ${s.role}`, text: s.role, path: '/staff' });
    for (const [k, fact] of Object.entries(s.facts)) {
      push({ id: `st.${s.id}.${k}`, group: 'Staff', title: `${s.name} · ${STAFF_FIELD_LABELS[k] ?? k}`, text: isEmpty(fact.value) ? '— missing' : formatValue(fact.value), path: '/staff', missing: isEmpty(fact.value), unverified: fact.needsVerification });
    }
  }
  for (const g of ds.games) {
    const bits = [scoreLine(g), g.event, `${g.arena}, ${g.city}`, g.tv, g.leaders && `Pts: ${g.leaders.points} · Reb: ${g.leaders.rebounds} · Ast: ${g.leaders.assists}`, ...g.notes].filter(Boolean);
    push({ id: `g.${g.id}`, group: 'Games', title: `${fmtDate(g.date)} · ${vsLabel(g)}`, text: bits.join(' · '), path: `/games/${g.id}` });
  }
  for (const [coll, entries] of Object.entries(ds.media)) {
    if (!Array.isArray(entries)) continue;
    for (const e of entries) {
      push({ id: `m.${e.id}`, group: 'Media', title: `${coll} · ${e.title}`, text: (e.facts ?? []).join(' · '), path: '/data?tab=media' });
    }
  }
  for (const c of ds.questions.custom) {
    push({ id: `c.${c.id}`, group: 'Custom', title: `Custom · ${c.category}`, text: `${c.prompt} — ${c.answer}`, path: '/data?tab=custom' });
  }
  return out;
}

export function search(index: SearchEntry[], q: string, limit = 200): SearchEntry[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return index.filter((e) => terms.every((t) => e.hay.includes(t)))
    .sort((a, b) => Number(!!a.missing) - Number(!!b.missing))
    .slice(0, limit);
}
