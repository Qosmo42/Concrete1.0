export function StatusBadge({ status }: { status?: string | null }) {
  const label = status || 'Unknown';
  const normalized = label.toLowerCase();

  let styles = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  if (['approved', 'enrolled', 'completed', 'paid', 'verified', 'eligible', 'disbursed', 'active', 'checked in', 'overturned', 'waived'].includes(normalized)) {
    styles = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70';
  } else if (['under review', 'submitted', 'pending', 'pending review', 'waitlisted', 'waitlist', 'partially eligible', 'in progress', 'waiver requested', 'assigned', 'requested', 'scheduled'].includes(normalized)) {
    styles = 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70';
  } else if (['rejected', 'reject', 'missing', 'unpaid', 'inactive', 'withdrawn', 'cancelled', 'not eligible', 'upheld'].includes(normalized)) {
    styles = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70';
  } else if (['deferred', 'defer', 'planned', 'offer accepted', 'registered', 'draft'].includes(normalized)) {
    styles = 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap ${styles}`}>
      {label}
    </span>
  );
}
