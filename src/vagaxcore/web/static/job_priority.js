// Action priority ordering, independent of displayed Fit score.
// Shared by Hoje and Vagas screens.
const PRIORITY_POLICY = typeof ACTION_PRIORITY_CONFIG === 'undefined' ? {} : ACTION_PRIORITY_CONFIG;
const PRIORITY_BRT_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function priorityEligible(job) {
  if (!job || job.closed_at_source || job.talent_pool) return false;
  if (job.deadline_days !== null && job.deadline_days !== undefined && job.deadline_days < 0) {
    return false;
  }
  return Number(job.score || 0) >= (PRIORITY_POLICY.minimum_triage ?? 55);
}

function priorityFitTier(job) {
  if (!priorityEligible(job)) return 3;
  return Number(job.score || 0) >= (PRIORITY_POLICY.high_triage ?? 75) ? 0 : 1;
}

function publicationAge(job, now = new Date()) {
  const value = job.freshness_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  const parts = PRIORITY_BRT_DATE.formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  const today = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')));
  const age = Math.floor((today - date.getTime()) / 86400000);
  return age >= 0 ? age : null;
}

function recencyTier(job, now = new Date()) {
  const days = publicationAge(job, now);
  if (days === null) return 2;
  if (days <= (PRIORITY_POLICY.fresh_days ?? 3)) return 0;
  if (days <= (PRIORITY_POLICY.recent_days ?? 7)) return 1;
  return 2;
}

function priorityKey(job, now = new Date()) {
  const score = Number(job.score || 0);
  const band = Math.floor(score / (PRIORITY_POLICY.fit_band_width ?? 10));
  return [
    priorityFitTier(job),
    -band,
    recencyTier(job, now),
    job.affirmative ? 0 : 1,
    -score,
    job.reposter ? 1 : 0,
    job.deadline_days != null && job.deadline_days >= 0 ? job.deadline_days : 99999,
  ];
}

function comparePriority(a, b, now = new Date()) {
  const ka = priorityKey(a, now);
  const kb = priorityKey(b, now);
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return ka[i] - kb[i];
  }
  return String(a.id || '').localeCompare(String(b.id || ''));
}
