const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const core = require(fs.existsSync(path.join(__dirname, '../site/core.js')) ? '../site/core.js' : '../core.js');
const url = process.env.TEUM_URL || 'http://127.0.0.1:4173';
const host = randomBytes(32).toString('hex'), driver = randomBytes(32).toString('hex');
async function call(token, command) {
  const r = await fetch(url + '/api/' + (command ? 'command' : 'state') + '?mode=real', {
    method:command ? 'POST' : 'GET',
    headers:{ 'X-Teum-Token':token, ...(command ? { 'Content-Type':'application/json' } : {}) },
    body:command ? JSON.stringify(command) : undefined
  });
  return { status:r.status, ...(await r.json()) };
}
(async () => {
  const label = '서버 시험 ' + Date.now();
  let r = await call(host, { type:'createSpot', area:'시험 지역', label, day:core.dayAt(Date.now()+86400000),
    start:'09:00', end:'19:00', price:650, buffer:15, consent:true });
  assert.equal(r.status, 200);
  const spot = r.state.spots.find(s => s.label === label);
  const req = { type:'reserve', spotId:spot.id, start:'10:00', end:'11:00' };
  const both = await Promise.all([call(driver, req), call(driver, req)]);
  assert.deepEqual(both.map(x => x.status).sort(), [200,400]);
  const booking = both.find(x => x.status === 200).state.bookings.find(b => b.spotId === spot.id);
  assert.equal((await call(driver, { type:'confirm', id:booking.id })).status, 400);
  assert.equal((await call(host, { type:'confirm', id:booking.id })).status, 200);
  assert.equal((await call(driver, { type:'cancel', id:booking.id })).status, 200);
  assert.equal((await call(host, { type:'removeSpot', id:spot.id })).status, 200);
  console.log('SQLite multi-client conflict and authorization tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
