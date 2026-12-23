// The Home Assistant page: rooms are proposed from the areas in Home Assistant.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const load = (file) => import(new URL(`../custom_components/dustbunny/frontend/${file}`, import.meta.url));
const { essentials, kindFor, kindOf, roomKinds, starters } = await load('suggestions.js');
const { setLanguage } = await load('i18n.js');
const { app } = await load('store.js');
const { proposals } = await load('rooms-from-ha.js');
const { fallsOn } = await load('fixed.js');
const { fromInput, monthsIn, toInput, weekday } = await load('format.js');
const area = (name, floor = null, icon = null) => ({ area_id: name.toLowerCase(), name, floor_id: floor, icon });
const byId = (...rows) => Object.fromEntries(rows.map((r) => [r.area_id ?? r.floor_id, r]));
const names = (groups) => groups.map((g) => [g.name, g.rooms.map((r) => r.name)]);

test('rooms are recognised by name, in Dutch and English', () => {
  const expected = {
    kitchen: ['Keuken', 'Kitchen', 'Woonkeuken'], laundry: ['Bijkeuken', 'Wasruimte', 'Washok', 'Laundry', 'Utility room'],
    toilet: ['Toilet', 'WC boven', 'Guest toilet'], bathroom: ['Badkamer', 'Bathroom', 'Douche'], living: ['Woonkamer', 'Living Room', 'Zithoek'],
    dining: ['Eetkamer', 'Dining room'], bedroom: ['Slaapkamer', 'Slaapkamer 2', 'Master Bedroom', 'Zolderslaapkamer'],
    guest: ['Logeerkamer', 'Guest room'], kids: ['Kinderkamer', 'Babykamer', 'Nursery'], office: ['Werkplek', 'Studeerkamer', 'Office'],
    hall: ['Gang', 'Hal', 'Entree', 'Hallway'], landing: ['Overloop', 'Trap', 'Stairs'], garden: ['Tuin', 'Achtertuin', 'Garden', 'Backyard'],
    terrace: ['Dakterras', 'Balkon', 'Balcony'], storage: ['Meterkast', 'CV ruimte', 'Zolder', 'Kelder', 'Berging', 'Tuinschuur', 'Basement'],
    garage: ['Garage', 'Carport'], car: ['Auto', 'Car'], other: ['Automatisering', 'Vleugel', 'Netwerk'], house: ['Hele huis', 'Whole house'],
  };
  for (const [kind, rooms] of Object.entries(expected)) for (const name of rooms) assert.equal(kindOf(name).id, kind, name);
});

test('the icon helps when the name says nothing', () => {
  assert.equal(kindOf('Bij Sam', 'mdi:bed').id, 'bedroom');
  assert.equal(kindOf('Beneden', 'mdi:sofa-outline').id, 'living');
  assert.equal(kindOf('Boven', 'mdi:home').id, 'other');
  assert.equal(kindFor({ name: 'Onze plek', emoji: kindOf('Keuken').emoji }).id, 'kitchen');
});

test('areas are proposed by floor, without those that have a room', () => {
  setLanguage('nl');
  app.s = { rooms: [{ name: 'Koken', areaId: 'keuken' }, { name: 'toilet', areaId: null }] };
  app.floors = byId({ floor_id: 'up', name: 'Boven', level: 1 }, { floor_id: 'down', name: 'Beneden', level: 0 });
  app.areas = byId(area('Slaapkamer', 'up'), area('Keuken', 'down'), area('Toilet', 'down'), area('Woonkamer', 'down'), area('Auto'));
  const { fromAreas, groups } = proposals();
  assert.equal(fromAreas, true);
  assert.deepEqual(names(groups), [['Beneden', ['Woonkamer']], ['Boven', ['Slaapkamer']], ['Overig', ['Auto']]]);
  const [living] = groups[0].rooms;
  assert.deepEqual([living.areaId, living.kind.id, living.usual], ['woonkamer', 'living', true]);
  assert.ok(starters(living.kind).some((t) => t.name === 'Vloer stofzuigen'), 'chores are in Dutch');
  assert.equal(groups[2].rooms[0].usual, false, 'a car is offered, but not ticked');
});

test('no floors, all used, or no areas at all', () => {
  setLanguage('nl-BE');
  app.s = { rooms: [] };
  app.floors = {};
  app.areas = byId(area('Keuken'));
  assert.deepEqual(names(proposals().groups), [[null, ['Keuken']]]);
  app.s = { rooms: [{ name: 'Keuken', areaId: null }] };
  assert.deepEqual(proposals(), { fromAreas: true, groups: [] });
  app.areas = {};
  app.s = { rooms: [] };
  const usual = proposals();
  assert.equal(usual.fromAreas, false);
  assert.equal(usual.groups[0].rooms[0].areaId, null);
  setLanguage('fr');
  assert.ok(proposals().groups[0].rooms.some((r) => r.name === 'Kitchen'), 'English when there is no translation');
});

test('minimal: rooms with a chore are ticked, and the whole house is added', () => {
  setLanguage('nl');
  app.s = { rooms: [], today: fromInput('2026-12-20') };
  app.floors = byId({ floor_id: 'down', name: 'Beneden', level: 0 });
  app.areas = byId(area('Woonkamer', 'down'), area('Toilet', 'down'), area('Tuin'));
  const ticked = (groups) => groups.map((g) => [g.name, g.rooms.filter((r) => r.usual).map((r) => r.name)]);
  assert.deepEqual(ticked(proposals({ minimal: true }).groups), [['Beneden', ['Toilet']], ['Overig', ['Tuin', 'Hele huis']]]);
  assert.deepEqual(ticked(proposals().groups), [['Beneden', ['Woonkamer', 'Toilet']], ['Overig', []]]);
  app.s.rooms = [{ name: 'Hele huis', areaId: null }];
  assert.deepEqual(ticked(proposals({ minimal: true }).groups)[1], ['Overig', ['Tuin']]);
  app.s.rooms = [];
  app.areas = {};
  assert.deepEqual(ticked(proposals({ minimal: true }).groups), [[null, ['Keuken', 'Badkamer', 'Slaapkamer', 'Hele huis']]]);
  assert.ok(!names(proposals().groups)[0][1].includes('Hele huis'));
});

test('minimal: the same first days as the schedule it comes from', () => {
  setLanguage('en');
  const all = roomKinds().flatMap((k) => essentials(k, fromInput('2026-12-20')));
  assert.equal(all.length, 14);
  const first = Object.fromEntries(all.map((t) => [t.name, toInput(t.start)]));
  assert.deepEqual(first, {
    'Clean the toilet': '2026-12-26', 'Take the robot vacuum upstairs and start it': '2026-12-26',
    'Deep clean the bathroom': '2027-01-02', 'Clean the grease filter': '2027-01-09',
    'Deep clean the oven and microwave': '2027-01-16', 'Deep clean the fridge': '2027-01-23', 'Clean the blinds': '2027-01-30',
    'Refresh the carbon filter': '2027-02-20', 'Clean the vents': '2027-02-27', 'Clean the windows inside and out': '2027-03-20',
    'Deep clean the terrace': '2027-03-27', 'Clean the patio and paving': '2027-05-29', 'Wash the duvets and pillows': '2027-06-26',
  });
});

test('minimal: whatever day you start, the big chores are spread out', () => {
  for (let today = fromInput('2027-01-01'); today < fromInput('2028-01-01'); today++) {
    const all = roomKinds().flatMap((k) => essentials(k, today));
    for (const t of all) {
      assert.ok(t.start >= today && weekday(t.start) === 5 && fallsOn(t.start, t), `${t.name} from ${toInput(today)}`);
      if (t.nth == null) assert.ok(t.start < today + 7);
    }
    const big = all.filter((t) => monthsIn(t.every) >= 3).map((t) => t.start);
    assert.ok(big.every((day) => day > today + 14), 'nothing big in the first two weeks');
    // In a month with four Saturdays the fourth is also the last, so two can meet there.
    for (const day of big) assert.ok(big.filter((other) => other === day).length <= 2, `starting ${toInput(today)}: ${big.map(toInput)}`);
  }
});
