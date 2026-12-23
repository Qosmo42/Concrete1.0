const assert = require("node:assert/strict");
const m = require("../dist/model.cjs");
const p = m.example();
assert.equal(m.seats(p).length, 400);
assert.equal(m.errors(p).length, 0);
for (const n of [100, 110, 116, 117, 400]) {
  const old = new Map(
    p.guests.filter((g) => g.seat).map((g) => [g.id, g.seat]),
  );
  p.guests.slice(0, n).forEach((g) => (g.status = "Confirmed"));
  m.solve(p);
  const assigned = p.guests.filter((g) => g.seat);
  assert.equal(assigned.length, n);
  assert.equal(new Set(assigned.map((g) => g.seat)).size, n);
  const all = m.seats(p);
  for (const g of assigned) {
    if (old.has(g.id)) assert.equal(old.get(g.id), g.seat);
    const s = all.find((s) => s.id === g.seat);
    assert(m.ok(p, g, s));
    if (g.cat === "VVIP") assert.equal(s.hold, "VVIP");
  }
  assert.notEqual(m.unit(p.guests[2].seat), m.unit(p.guests[3].seat));
  if (n >= 116)
    assert.equal(
      new Set(p.guests.slice(110, 116).map((g) => m.unit(g.seat))).size,
      1,
    );
}
p.guests.push(m.guest("Overflow"));
m.solve(p);
assert.equal(p.guests.filter((g) => !g.seat).length, 1);
p.guests.splice(-1);
p.guests.slice(-30).forEach((g) => (g.status = "Declined"));
m.solve(p);
assert.equal(p.guests.filter((g) => g.seat).length, 370);
const q = m.example();
q.date = "2020-01-01";
assert(!m.seats(q).some((s) => s.hold));
q.border = [
  { x: 0, y: 0 },
  { x: 60, y: 0 },
  { x: 60, y: 19 },
  { x: 51, y: 19 },
  { x: 51, y: 40 },
  { x: 0, y: 40 },
];
q.items.push(m.item("Pillar", 10, 13, 1, 1));
for (const type of ["Auto", "Round", "Square", "Rectangle", "Row", "Mixed"]) {
  q.shape = type;
  m.generate(q);
  assert.equal(m.errors(q).length, 0);
  assert(m.tables(q).length > 0);
}
const pinned = m.tables(q)[3];
pinned.lock = true;
m.generate(q);
assert(m.tables(q).includes(pinned));
q.items.push({ ...pinned, id: "duplicate" });
assert(m.errors(q).length);
console.log(
  "Geometry, six layouts, locks, stability, capacity, expiry and constraints passed.",
);
const custom = m.example();
custom.shape = "Mixed";
custom.kinds = ["Round", "Rectangle", "Row", "Square"];
custom.specs = {
  Round: { ...m.profile("Round"), mode: "Dimensions", length: 1.3 },
  Rectangle: {
    ...m.profile("Rectangle"),
    mode: "Dimensions",
    length: 7.8,
    depth: 1.2,
  },
  Row: m.profile("Row", 7),
  Square: m.profile("Square", 8),
};
m.generate(custom);
for (const [kind, n] of Object.entries({
  Round: 6,
  Rectangle: 24,
  Row: 7,
  Square: 8,
})) {
  const group = m.tables(custom).filter((t) => t.kind === kind);
  assert(group.length);
  assert(group.every((t) => t.cap === n));
}
assert.deepEqual(m.errors(custom), []);
const square = m.resize(custom, 40, 40);
assert.deepEqual(square.border, m.rectangle(40, 40));
assert.deepEqual(m.errors(square), []);
const wall = m.item("Restricted", 20, 20, 8, 8);
const chair = m.makeUnit(custom, "Round", 20, 20);
assert(!m.fits(square, chair, [wall]));
assert(!m.fits(square, { ...chair, x: -3 }, []));
const rows = m.example();
rows.shape = "Row";
rows.specs = { Row: m.profile("Row", 20) };
m.generate(rows);
assert(m.tables(rows).every((t) => t.kind === "Row" && t.cap === 20));
assert.equal(m.seats(rows).length, 400);
console.log(
  "Dimensions, mixed capacities, rows, restricted areas and resizing passed.",
);

const demo = m.weddingDemo();
const heaters = (a) => a.items.filter((t) => t.kind === "Heater");
assert.deepEqual(m.errors(demo), []);
assert.equal(heaters(demo).length, 14);
assert.equal(m.seats(demo).length, 400);
assert(m.seats(demo).some((s) => s.cold));
assert(m.seats(demo).some((s) => !s.cold));
assert(
  m
    .seats(demo)
    .filter((s) => !s.cold)
    .every((s) => s.heat),
);
assert(
  m.tables(demo).some((t) => {
    const ss = m.seats(demo).filter((s) => s.t === t);
    return ss.some((s) => s.cold) && ss.some((s) => !s.cold);
  }),
);
for (const [i, k] of demo.kinds.entries()) {
  const units = m.tables(demo).filter((t) => t.kind === k);
  assert.equal(units.length, [16, 10, 10, 4][i]);
}
for (const n of [100, 110, 116, 117, 400]) {
  const old = demo.guests.map((g) => g.seat);
  demo.guests.slice(0, n).forEach((g) => (g.status = "Confirmed"));
  m.solve(demo);
  const places = new Map(m.seats(demo).map((s) => [s.id, s]));
  assert.equal(
    new Set(demo.guests.filter((g) => g.seat).map((g) => g.seat)).size,
    n,
  );
  demo.guests.slice(0, n).forEach((g, i) => {
    if (old[i]) assert.equal(g.seat, old[i]);
    assert(m.ok(demo, g, places.get(g.seat)));
  });
  assert.notEqual(m.unit(demo.guests[2].seat), m.unit(demo.guests[3].seat));
  if (n >= 116)
    assert.equal(
      new Set(demo.guests.slice(110, 116).map((g) => m.unit(g.seat))).size,
      1,
    );
}
const outdoor = structuredClone(demo);
outdoor.heaterStock = 0;
m.planHeat(outdoor);
assert.equal(heaters(outdoor).length, 0);
assert(m.seats(outdoor).every((s) => s.cold));
m.solve(outdoor);
assert(outdoor.guests.filter((g) => g.warm).every((g) => !g.seat));
outdoor.heaterStock = 3;
m.planHeat(outdoor);
assert.equal(heaters(outdoor).length, 3);
outdoor.roof = "Roofed";
m.planHeat(outdoor);
assert.equal(heaters(outdoor).length, 0);
assert(m.seats(outdoor).some((s) => !s.cold));
for (const [direction, axis, f] of [
  ["Left to right", "x", "w"],
  ["Front to back", "y", "h"],
]) {
  outdoor.direction = direction;
  m.generate(outdoor);
  assert.deepEqual(m.errors(outdoor), []);
  let last = 0;
  for (const k of outdoor.kinds) {
    const units = m.tables(outdoor).filter((t) => t.kind === k);
    assert(units.length > 0);
    assert(Math.min(...units.map((t) => t[axis] - t[f] / 2)) >= last - 1e-6);
    last = Math.max(...units.map((t) => t[axis] + t[f] / 2)) + outdoor.aisle;
  }
}
outdoor.specs.Round.quantity = 1;
outdoor.specs.Square = { ...m.profile("Square"), limited: true, quantity: 0 };
outdoor.specs.Rectangle.quantity = 2;
outdoor.specs.Row.quantity = 1;
m.generate(outdoor);
assert.equal(m.seats(outdoor).length, 44);
assert.deepEqual(m.errors(outdoor), []);
const lock = m.tables(outdoor).find((t) => t.kind === "Round");
lock.lock = true;
m.generate(outdoor);
assert(m.tables(outdoor).includes(lock));
assert.equal(m.tables(outdoor).filter((t) => t.kind === "Round").length, 1);
outdoor.chairStock = 17;
assert(m.errors(outdoor).some((e) => e.includes("Chair stock")));
m.generate(outdoor);
assert.equal(m.seats(outdoor).length, 17);
assert.deepEqual(m.errors(outdoor), []);
outdoor.specs.Round.limited = true;
outdoor.specs.Round.quantity = 0;
assert(m.errors(outdoor).some((e) => e.includes("Round stock")));
console.log(
  "Wedding playback, warm seats, heater limits, stock, locked units and section order passed.",
);

const changes = m.weddingDemo();
const mapBefore = m.seats(changes);
const [grandma, grandpa, uncle1, uncle2] = changes.guests;
for (const g of [grandma, grandpa]) {
  const s = mapBefore.find((s) => s.id === g.seat);
  assert(s.senior && !s.cold && m.ok(changes, g, s));
  assert(!m.ok(changes, changes.guests[6], s));
}
for (const g of [uncle1, uncle2]) {
  assert.equal(g.seat, g.reserve);
  assert(
    !m.ok(
      changes,
      changes.guests[6],
      mapBefore.find((s) => s.id === g.reserve),
    ),
  );
}
const pendingPair = m.reservePair(changes, "G111", "G112");
assert(pendingPair.distance > 30);
assert.notEqual(pendingPair.first.t.id, pendingPair.second.t.id);
changes.seniorHolds = 8;
m.solve(changes);
assert.equal(m.seats(changes).filter((s) => s.senior).length, 8);
assert(!changes.guests.some((g) => g.seat === pendingPair.first.id));
changes.guests[110].status = "Confirmed";
m.solve(changes);
assert.equal(changes.guests[110].seat, pendingPair.first.id);
changes.guests[111].status = "Declined";
assert(!m.seats(changes).some((s) => s.owner === "G112"));
assert.deepEqual(m.reservationErrors(changes), []);
changes.guests[7].reserve = uncle1.reserve;
assert(m.reservationErrors(changes).length);
delete changes.guests[7].reserve;
const units = m.tables(changes);
const posA = units[0].x,
  posB = units[1].x;
m.swapElements(changes, units[0].id, units[1].id);
assert.equal(units[0].x, posB);
assert.equal(units[1].x, posA);
units[0].lock = true;
assert.throws(() => m.swapElements(changes, units[0].id, units[1].id));
units[0].lock = false;
const beforeIds = units.map((t) => t.id);
m.swapSections(changes, "Round", "Rectangle");
m.planHeat(changes);
assert.deepEqual(m.errors(changes), []);
assert.deepEqual(
  beforeIds,
  m.tables(changes).map((t) => t.id),
);
assert.deepEqual(changes.kinds, ["Rectangle", "Square", "Round", "Row"]);
m.editSection(changes, "Round", "Friends", 14, m.profile("Round", 8));
m.planHeat(changes);
assert.equal(changes.sectionNames.Round, "Friends");
assert.equal(
  m.tables(changes).filter((t) => t.kind === "Round" && t.cap === 8).length,
  14,
);
assert.deepEqual(m.errors(changes), []);
const fixed = heaters(changes)[0];
fixed.pinned = true;
m.planHeat(changes);
assert(heaters(changes).includes(fixed));
assert(heaters(changes).length <= 14);
console.log(
  "Senior, private and pending holds, swaps, locks, section changes and pinned heaters passed.",
);
