// Shared civil-date deadline helper (America/Sao_Paulo).
const BR_DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function deadlineDays(deadline, today) {
  const parseDay = (value) => {
    const s = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const ms = Date.parse(s + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s ? ms : null;
  };
  const end = parseDay(deadline);
  const now = parseDay(today || BR_DAY_FORMAT.format(new Date()));
  return end === null || now === null ? null : Math.round((end - now) / 86400000);
}

function deadlineBadge(deadline) {
  const days = deadlineDays(deadline);
  if (days === null) return '';
  if (days < 0) return `Encerrado (${Math.abs(days)}d atrás)`;
  if (days === 0) return 'Encerra hoje';
  if (days === 1) return 'Encerra amanhã';
  return `Prazo em ${days} dias`;
}
