import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCheckIn, createVault, tick } from '../src/vault.js';

const MIN = 60_000;
const fresh = () => createVault({ id: 'v1', intervalMs: 5 * MIN, missed: 2, graceMs: 2 * MIN, now: 0 });
const pay = (txid, paidAt) => ({ txid, pool: 'ironwood', outputIndex: 0, value: 100000, paidAt });
const ok = (now) => ({ now, sync: { ok: true, tipTime: now } });
const run = (v, from, to) => { for (let t = from; t <= to; t += MIN) v = tick(v, ok(t)); return v; };

test('a second payment extends the deadline exactly once', () => {
  const first = applyCheckIn(fresh(), pay('a', 1 * MIN));
  assert.equal(first.deadline, 11 * MIN);
  const second = applyCheckIn(first, pay('b', 4 * MIN));
  assert.equal(second.deadline, 14 * MIN);
  assert.deepEqual(applyCheckIn(second, pay('b', 4 * MIN)), second);
});

test('silence goes through grace to released', () => {
  assert.equal(run(fresh(), 1 * MIN, 9 * MIN).state, 'armed');
  assert.equal(run(fresh(), 1 * MIN, 11 * MIN).state, 'grace');
  assert.equal(run(fresh(), 1 * MIN, 12 * MIN).state, 'released');
});

test('a check-in during grace re-arms the vault', () => {
  const v = applyCheckIn(run(fresh(), 1 * MIN, 11 * MIN), pay('a', 11 * MIN));
  assert.equal(v.state, 'armed');
  assert.equal(v.deadline, 21 * MIN);
});

test('restart after the deadline stays closed while the wallet catches up, then waits longer', () => {
  let v = JSON.parse(JSON.stringify(run(fresh(), 1 * MIN, 3 * MIN)));
  v = tick(v, { now: 60 * MIN, sync: { ok: false, tipTime: 3 * MIN } });
  assert.equal(v.state, 'armed');
  v = tick(v, { now: 60 * MIN, sync: { ok: true, tipTime: 3 * MIN } });
  assert.equal(v.state, 'armed');
  v = tick(v, ok(60 * MIN));
  assert.equal(v.state, 'armed');
  assert.equal(v.deadline, (10 + 57) * MIN);
});

test('a payment made while the server was down still counts', () => {
  const v = tick(applyCheckIn(run(fresh(), 1 * MIN, 3 * MIN), pay('a', 58 * MIN)), ok(60 * MIN));
  assert.equal(v.state, 'armed');
  assert.ok(v.deadline >= 68 * MIN);
});

test('a stalled chain does not count as silence', () => {
  let v = run(fresh(), 1 * MIN, 3 * MIN);
  for (let t = 4 * MIN; t <= 40 * MIN; t += MIN) v = tick(v, { now: t, sync: { ok: true, tipTime: 3 * MIN } });
  assert.notEqual(v.state, 'released');
  assert.notEqual(tick(v, ok(41 * MIN)).state, 'released');
});
