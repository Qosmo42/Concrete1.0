/* ============================================================
   Cloudflare Pages Function：/ics?e=<活動代碼>
   回傳標準 RFC 5545 VCALENDAR（含 TZID Asia/Taipei、正確跳脫與 75-octet 折行）
   build.sh 會把 src/shared.js＋這個檔案組成 functions/ics.js
   ============================================================ */
export async function onRequestGet({ request, env }) {
  var u = new URL(request.url);
  var eid = (u.searchParams.get('e') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!eid) return new Response('Missing event id (?e=<id>)', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (!env || !env.DB) return new Response('Database not configured', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  var r = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eid).first();
  if (!r) return new Response('Event not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  var ev = {
    id: r.id, title: r.title, date: r.date, endDate: r.end_date || '',
    startTime: r.start_time || '', endTime: r.end_time || '', allDay: !!r.all_day,
    location: r.location || '', mapUrl: r.map_url || '',
    onlineUrl: r.online_url || '', onlineType: r.online_type || '',
    audience: r.audience || '', organizer: r.organizer || '', note: r.note || ''
  };
  var ics = buildIcs(ev, { url: u.origin + '/?e=' + encodeURIComponent(ev.id) });
  return new Response(ics, {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="event-' + eid + '.ics"',
      'cache-control': 'no-cache'
    }
  });
}

export async function onRequest(ctx) {
  return onRequestGet(ctx);
}
