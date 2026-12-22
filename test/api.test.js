const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base;
const DATE = '2099-06-15'; // far future so "past slot" rule never interferes

const call = async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};
const book = (over = {}) =>
  call('POST', '/bookings', { room_id: 1, date: DATE, start_time: '10:00', booked_by: 'siva', ...over });

before(async () => {
  const app = createApp(createDb(':memory:'));
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('lists the 3 rooms', async () => {
  const { status, body } = await call('GET', '/rooms');
  assert.equal(status, 200);
  assert.equal(body.length, 3);
});

test('all 9 slots are free initially for each room', async () => {
  const { body } = await call('GET', `/slots?date=${DATE}`);
  assert.equal(body.rooms.length, 3);
  body.rooms.forEach((r) => assert.equal(r.free_slots.length, 9));
});

test('booking a slot removes it from free slots (only for that room)', async () => {
  const { status, body } = await book();
  assert.equal(status, 201);
  assert.equal(body.start_time, '10:00');
  assert.equal(body.end_time, '11:00');

  const { body: slots } = await call('GET', `/slots?date=${DATE}`);
  const r1 = slots.rooms.find((r) => r.room_id === 1);
  const r2 = slots.rooms.find((r) => r.room_id === 2);
  assert.ok(!r1.free_slots.some((s) => s.start_time === '10:00'));
  assert.ok(r2.free_slots.some((s) => s.start_time === '10:00'));
});

test('same slot cannot be booked twice (409)', async () => {
  const { status, body } = await book({ booked_by: 'someone else' });
  assert.equal(status, 409);
  assert.match(body.error, /already booked/);
});

test('same hour in a different room or different hour in same room is fine', async () => {
  assert.equal((await book({ room_id: 2 })).status, 201);
  assert.equal((await book({ start_time: '11:00' })).status, 201);
});

test('concurrent requests for one slot: exactly one wins', async () => {
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => book({ room_id: 3, start_time: '15:00', booked_by: `u${i}` }))
  );
  const codes = results.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 201).length, 1);
  assert.equal(codes.filter((c) => c === 409).length, 19);
});

test('cancel frees the slot and it can be rebooked', async () => {
  const { body: b } = await book({ room_id: 3, start_time: '09:00' });
  const del = await call('DELETE', `/bookings/${b.id}`);
  assert.equal(del.status, 200);

  const { body: slots } = await call('GET', `/slots?date=${DATE}&room_id=3`);
  assert.ok(slots.rooms[0].free_slots.some((s) => s.start_time === '09:00'));

  assert.equal((await book({ room_id: 3, start_time: '09:00' })).status, 201);
});

test('cancel errors: unknown id 404, double cancel 409', async () => {
  assert.equal((await call('DELETE', '/bookings/99999')).status, 404);
  const { body: b } = await book({ room_id: 2, start_time: '16:00' });
  assert.equal((await call('DELETE', `/bookings/${b.id}`)).status, 200);
  assert.equal((await call('DELETE', `/bookings/${b.id}`)).status, 409);
});

test('validation errors', async () => {
  assert.equal((await book({ room_id: 'x' })).status, 400);
  assert.equal((await book({ date: '2099-02-31' })).status, 400);
  assert.equal((await book({ start_time: '10:30' })).status, 400);
  assert.equal((await book({ start_time: '08:00' })).status, 400); // before opening
  assert.equal((await book({ start_time: '18:00' })).status, 400); // after last slot
  assert.equal((await book({ booked_by: '  ' })).status, 400);
  assert.equal((await book({ room_id: 4 })).status, 404);
  assert.equal((await book({ date: '2000-01-01' })).status, 400); // past
  assert.equal((await call('GET', '/slots')).status, 400);
  assert.equal((await call('GET', `/slots?date=${DATE}&room_id=9`)).status, 404);
});

test('list bookings by date', async () => {
  const { body } = await call('GET', `/bookings?date=${DATE}`);
  assert.ok(body.length >= 3);
  body.forEach((b) => assert.equal(b.date, DATE));
});
