const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const C = require(fs.existsSync(path.join(__dirname, '../site/core.js')) ? '../site/core.js' : '../core.js');
const now = Date.parse('2026-12-21T08:00:00+09:00');
const actor = 'a'.repeat(64), other = 'b'.repeat(64);
const spot = { type:'createSpot', actor, area:'서울 마포구', label:'1번 면', day:'2026-12-22',
  start:'09:00', end:'19:00', price:650, buffer:15, consent:true };
test('approval, ownership, conflict, buffer and cancellation', () => {
  let s = C.apply(C.empty(), spot, now);
  const id = s.spots[0].id;
  s = C.apply(s, { type:'reserve', actor:other, spotId:id, start:'10:00', end:'11:00' }, now);
  const bid = s.bookings[0].id;
  assert.equal(s.bookings[0].amount, 1300);
  assert.throws(() => C.apply(s, { type:'reserve', actor:other, spotId:id, start:'11:00', end:'12:00' }, now), /겹쳐/);
  assert.throws(() => C.apply(s, { type:'confirm', actor:other, id:bid }, now), /권한/);
  assert.throws(() => C.apply(s, { type:'removeSpot', actor, id }, now), /먼저/);
  s = C.apply(s, { type:'confirm', actor, id:bid }, now);
  assert.equal(s.bookings[0].status, 'confirmed');
  s = C.apply(s, { type:'cancel', actor:other, id:bid }, now);
  assert.equal(s.bookings[0].status, 'cancelled');
  assert.equal(C.canBook(s, s.spots[0], '11:00', '12:00', now), '');
});
test('expiry, boundaries, duplicates and consent', () => {
  let s = C.apply(C.empty(), spot, now);
  const id = s.spots[0].id;
  assert.throws(() => C.apply(s, spot, now), /이미/);
  assert.throws(() => C.apply(C.empty(), { ...spot, consent:false }, now));
  assert.ok(C.canBook(s, s.spots[0], '18:30', '19:00', now));
  assert.ok(C.canBook(s, s.spots[0], '10:15', '11:00', now));
  s = C.apply(s, { type:'reserve', actor:other, spotId:id, start:'10:00', end:'11:00' }, now);
  assert.equal(C.canBook(s, s.spots[0], '10:00', '11:00', now + 11 * 60000), '');
  assert.throws(() => C.apply(s, { type:'confirm', actor, id:s.bookings[0].id }, now + 11 * 60000));
});
