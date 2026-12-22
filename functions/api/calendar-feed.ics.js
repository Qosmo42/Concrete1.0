import { roomRequest } from './_gallery-auth.js';

function escapeIcs(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}
function foldLine(line) {
  const chunks = [];
  while (line.length > 70) { chunks.push(line.slice(0, 70)); line = ' ' + line.slice(70); }
  chunks.push(line);
  return chunks.join('\r\n');
}
function decodeContent(content) {
  const bytes = Uint8Array.from(atob(String(content || '').replace(/\s/g, '')), char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
async function readRepoFile(env, path, fallback) {
  const repo = env.GITHUB_REPO, token = env.GITHUB_TOKEN, branch = env.GITHUB_BRANCH || 'main';
  if (!repo) return fallback;
  const headers = { Accept: 'application/vnd.github.v3+json', 'User-Agent': 'couples-relationships-calendar-feed' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`, { headers });
  if (response.status === 404) return fallback;
  if (!response.ok) throw new Error('Calendar source unavailable');
  const file = await response.json();
  return JSON.parse(decodeContent(file.content));
}
const toDate = value => String(value || '').replace(/-/g, '');
function addAllDay(lines, uid, date, title, description = '', recurring = false) {
  const end = new Date(date + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + 1);
  lines.push('BEGIN:VEVENT', `UID:${uid}@couples-relationships`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART;VALUE=DATE:${toDate(date)}`, `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replace(/-/g, '')}`, `SUMMARY:${escapeIcs(title)}`);
  if (recurring) lines.push('RRULE:FREQ=YEARLY');
  if (description) lines.push(`DESCRIPTION:${escapeIcs(description)}`);
  lines.push('END:VEVENT');
}
function addAllDayRange(lines, uid, firstDate, lastDate, title, description = '') {
  const end = new Date(lastDate + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + 1);
  lines.push('BEGIN:VEVENT', `UID:${uid}@couples-relationships`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART;VALUE=DATE:${toDate(firstDate)}`, `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replace(/-/g, '')}`, `SUMMARY:${escapeIcs(title)}`);
  if (description) lines.push(`DESCRIPTION:${escapeIcs(description)}`);
  lines.push('END:VEVENT');
}

export async function onRequestGet({ request, env }) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!/^[a-f0-9]{64}$/.test(token)) return new Response('Not found', { status: 404 });
  try {
    const verified = await roomRequest(env, { action: 'verify-calendar-feed-link', token });
    if (!verified.ok || !(await verified.json()).ok) return new Response('Not found', { status: 404 });
    const [calendar, apart] = await Promise.all([
      readRepoFile(env, 'data/calendar-events.json', { events: {} }),
      readRepoFile(env, 'data/apart.json', { entries: [] })
    ]);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Couples Relationships//Shared Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M', 'X-WR-CALNAME:Us'];
    for (const [date, items] of Object.entries(calendar.events || {})) {
      for (const event of Array.isArray(items) ? items : []) {
        const title = event.kind === 'whatsapp-call' ? `WhatsApp ${event.callType || ''} call`.trim() : event.title || 'Our event';
        const details = [event.time, event.kind === 'whatsapp-call' && event.durationMinutes ? `Duration: ${event.durationMinutes} minutes` : '', event.kind === 'whatsapp-call' && event.initiatedBy ? `Started by: ${event.initiatedBy}` : '', event.note].filter(Boolean).join(' · ');
        const uid = escapeIcs(event.id || `${date}-${title}`);
        if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(event.startTime || '')) {
          const [hour, minute] = event.startTime.split(':').map(Number);
          const startTotal = hour * 60 + minute;
          let endTotal;
          if (/^\d{2}:\d{2}$/.test(event.endTime || '')) {
            const [eh, em] = event.endTime.split(':').map(Number);
            endTotal = eh * 60 + em;
            if (endTotal <= startTotal) endTotal += 24 * 60;
          } else {
            endTotal = startTotal + 60;
          }
          // Site times are Australia/Perth wall times (UTC+08:00, no DST).
          // Emit absolute UTC times: a floating DTSTART like 20261204T160000
          // was imported by Google into a UTC calendar as 16:00 UTC, so it
          // showed as midnight in Perth. Subtracting 8 hours keeps the
          // instant the same everywhere, and rolls overnight ends to the
          // next day automatically.
          const toUtcIcs = totalMinutes => {
            const instant = new Date(date + 'T00:00:00Z');
            instant.setUTCMinutes(totalMinutes - 8 * 60);
            return instant.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
          };
          const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
          lines.push('BEGIN:VEVENT', `UID:${uid}@couples-relationships`, `DTSTAMP:${stamp}`, `DTSTART:${toUtcIcs(startTotal)}`, `DTEND:${toUtcIcs(endTotal)}`, `SUMMARY:${escapeIcs(title)}`);
          if (details) lines.push(`DESCRIPTION:${escapeIcs(details)}`);
          lines.push('END:VEVENT');
        } else addAllDay(lines, uid, date, title, details);
      }
    }
    for (const entry of apart.entries || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(entry.until || '')) continue;
      if (entry.until < entry.from) continue;
      addAllDayRange(lines, `quiet-${entry.id}`, entry.from, entry.until, `🌙 ${entry.author || 'Us'} · quiet days`, entry.note || '');
    }
    const yearNow = new Date().getUTCFullYear();
    for (const special of [
      { id: 'chloe-birthday', title: '🎂 Chloe’s birthday', month: '03', day: '09' },
      { id: 'alex-birthday', title: '🎂 Alex’s birthday', month: '07', day: '21' },
      { id: 'anniversary', title: '💛 Our anniversary', month: '10', day: '26' }
    ]) {
      addAllDay(lines, special.id, `${yearNow}-${special.month}-${special.day}`, special.title, '', true);
    }
    lines.push('END:VCALENDAR');
    return new Response(lines.map(foldLine).join('\r\n') + '\r\n', {
      headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'content-disposition': 'inline; filename="our-calendar.ics"', 'x-content-type-options': 'nosniff' }
    });
  } catch {
    return new Response('Calendar feed temporarily unavailable', { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
