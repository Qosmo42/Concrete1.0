// Cloudflare Pages Function：活動封面圖 /cover?e=<活動代碼>&v=<版本>（存在 D1 covers 表；沒有就用預設圖）
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const e = (u.searchParams.get('e') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const row = e && env && env.DB ? await env.DB.prepare('SELECT mime, data FROM covers WHERE event_id = ?').bind(e).first() : null;
  if (!row) return Response.redirect(new URL('/img/cover-sky.jpg', u).href, 302);
  const bin = atob(row.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
}
