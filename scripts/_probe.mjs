// probe: openverse rate limit status + loremflickr availability
const tryOpenverse = async (q) => {
  try {
    const r = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm,by&page_size=5`,
      { headers: { 'User-Agent': 'HindustanSite/1.0' } }
    );
    const j = r.status === 200 ? await r.json() : null;
    return `openverse: ${r.status} ${j ? '| results: ' + (j.results || []).length + ' | first: ' + (j.results?.[0]?.title ?? '') : ''}`;
  } catch (e) {
    return 'openverse error ' + e.message;
  }
};

const tryLorem = async (q) => {
  try {
    const r = await fetch(`https://loremflickr.com/800/600/${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      redirect: 'follow',
    });
    const buf = Buffer.from(await r.arrayBuffer());
    return `loremflickr: ${r.status} ${r.headers.get('content-type')} bytes=${buf.length}`;
  } catch (e) {
    return 'lorem error ' + e.message;
  }
};

console.log(await tryOpenverse('pressure cooker'));
console.log(await tryLorem('pressure cooker'));
