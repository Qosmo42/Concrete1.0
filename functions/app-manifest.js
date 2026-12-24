// Cloudflare Pages Function：單一活動的「加到手機主畫面」設定
// 網址：/app-manifest?e=<活動代碼>&n=<活動名稱>
export function onRequestGet({ request }) {
  const u = new URL(request.url);
  const e = (u.searchParams.get('e') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const n = (u.searchParams.get('n') || '活動行事曆').replace(/[\u0000-\u001f]/g, '').slice(0, 40) || '活動行事曆';
  const m = {
    id: e ? `./?e=${e}` : './',
    name: n,
    short_name: n.slice(0, 12),
    description: `${n}：LINE 活動行事曆與回覆`,
    lang: 'zh-Hant',
    start_url: e ? `./?e=${e}&pwa=1` : './?pwa=1',
    scope: './',
    display: 'standalone',
    background_color: '#FAF6EE',
    theme_color: '#2B5C8A',
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(m), {
    headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
}
