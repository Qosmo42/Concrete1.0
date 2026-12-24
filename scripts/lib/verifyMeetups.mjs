import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { withLocalServer } from './localFixture.mjs';
import { createCityMeetups } from '../../server/CityMeetups.mjs';
import { outingAt, outingLabel } from '../../src/game/OutingLabels.js';
import { NOTES_TARGETS } from '../../src/game/NotesWalk.js';
import { BUSKER } from '../../src/map/urban/GubuStreetPlan.js';
import { DISTRICTS } from '../../src/game/CityNotes.js';
import { MEETING_PLACES, meetingPlace, meetDestination, togetherHere } from '../../src/game/MeetingPlaces.js';
import { levelChanged, nextLeg, nextLevel, nextStop, hasMeetupTarget } from '../../src/ui/RouteLegs.js';
import { waypointCaption } from '../../src/ui/CityAtlas.js';

function checkTransfers() {
  assert.deepEqual(Object.keys(MEETING_PLACES), DISTRICTS);
  for (const place of DISTRICTS) {
    const point = meetingPlace(place);
    const { x, y, z, name, spot } = point;
    assert.equal(outingAt(x, z, y)?.spot, spot);
    assert.equal(outingAt(x, z, y + 5), null);
    assert.equal(outingLabel(x, z, y), name + ' · ' + spot);
    assert.ok(togetherHere(place, point, { ...point, x: point.x - 4.6 }));
    assert.ok(!togetherHere(place, point, { ...point, y: point.y + 3.4 }));
    assert.ok(!togetherHere(place, point, { ...point, ind: true }));
    assert.ok(!togetherHere(place, { ...point, z: point.z + 4 }, { ...point, z: point.z - 3 }));
    assert.equal(waypointCaption(meetDestination(place, 'M'), point).startsWith('已到达'), true);
  }
  const { port, hill, east, food, star } = MEETING_PLACES;
  assert.ok(Math.hypot(food.x - BUSKER[0], food.z - BUSKER[1]) > 1.3);
  assert.equal(food.x, NOTES_TARGETS.song.x);
  assert.equal(star.z, NOTES_TARGETS.concert.z);
  const scenic = {
    isActive: () => false,
    isOnMaanshanSummit: (p) => p.y > 165,
    getElevatorStations: () => ({ summit: hill, northGate: { x: -254, z: 1243.5, y: 1.88 } }),
  };
  const down = nextLeg(meetDestination('east', 'A'), hill, scenic);
  assert.ok(down.lift === 'down' && hasMeetupTarget(down, 'A'));
  assert.ok(levelChanged(down, port, scenic));
  const atStop = nextLevel(down, port, scenic);
  assert.ok(hasMeetupTarget(atStop, 'A') && atStop.afterTrip.localTrip);
  assert.equal(nextStop(atStop, east, scenic, true, false).meet, 'A');
  const back = nextLeg(meetDestination('hill', 'B'), east, scenic);
  const north = nextStop(back, port, scenic, false, true);
  assert.ok(north.lift === 'up' && hasMeetupTarget(north, 'B'));
  assert.equal(nextStop(back, port, scenic, false, false), null);
  assert.ok(levelChanged(north, hill, scenic));
  const summit = nextLevel(north, hill, scenic);
  assert.ok(summit.onSummit && !summit.lift && summit.meet === 'B');
  assert.equal(waypointCaption(north, { x: -257, y: 2, z: 1245 }), '从北门乘电梯上山');
  assert.ok(waypointCaption({ ...port, note: 'breeze' }, { ...port, y: -1.88 }).startsWith('在上层'));
}

function simulation() {
  const citizens = new Map(
    ['A', 'B', 'C'].map((userId) => [
      userId,
      {
        userId,
        welcomed: true,
        cityWalkReady: true,
        hasPosition: true,
        walkPacketAt: 0,
        inbox: [],
        ...MEETING_PLACES.port,
      },
    ])
  );
  let now = 10000,
    accepted = true,
    count = 0;
  const [a, b, c] = citizens.values();
  const walks = createCityMeetups({
    connection: (id) => citizens.get(id),
    areFriends: () => accepted,
    muted: (x) => x.mutedUntil || 0,
    send: (x, msg) => x.inbox.push(msg),
    onMeet: () => count++,
  });
  const last = (x) => x.inbox[x.inbox.length - 1];
  const invite = { op: 'invite', place: 'port', target: b.userId };
  const act = (from, msg) => walks.receive(from, { owner: from.userId, ...msg }, now);
  const advance = (ms = 1000, fresh = true) => {
    now += ms;
    if (fresh) a.walkPacketAt = b.walkPacketAt = now;
    walks.tick(now);
  };
  act(a, { ...invite, place: '__proto__' });
  assert.equal(last(a).reason, 'invalid');
  act(a, { ...invite, owner: b.userId });
  assert.equal(b.inbox.length, 0);
  a.mutedUntil = now + 1001;
  act(a, invite);
  assert.equal(last(a).reason, 'muted');
  advance(2000);
  act(a, invite);
  const id = last(b).id;
  act(c, { op: 'accept', id });
  assert.equal(last(c).reason, 'stale');
  act(a, { op: 'accept', id });
  assert.equal(last(a).reason, 'invalid');
  act(b, { op: 'cancel', id });
  assert.equal(last(a).reason, 'declined');
  act(a, invite);
  assert.equal(last(a).reason, 'cooldown');
  advance(40000);
  act(a, invite);
  advance(91000);
  assert.equal(last(b).reason, 'timeout');
  act(a, invite);
  act(b, { op: 'accept', id: last(b).id });
  accepted = false;
  advance(3100);
  assert.equal(last(a).reason, 'offline');
  accepted = true;
  advance(40000);
  act(a, invite);
  act(b, { op: 'accept', id: last(b).id });
  advance(9000, false);
  advance(2000, false);
  assert.equal(count, 0);
  advance();
  b.ind = true;
  advance();
  b.ind = false;
  advance();
  assert.equal(count, 0);
  advance();
  advance();
  assert.equal(count, 1);
  assert.equal(last(b).reason, 'met');
  advance(40000);
  act(a, invite);
  act(b, { op: 'accept', id: last(b).id });
  walks.drop(a);
  assert.equal(last(b).reason, 'offline');
  walks.close();
}

async function livePair({ api, url, invite, credential }) {
  const clients = [];
  async function register(username) {
    const actor = await api('/api/auth/register', null, { username, password: credential, inviteCode: invite });
    assert.ok(actor.token && actor.user?.id, actor.error);
    const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url });
    const inbox = [];
    clients.push(ws);
    ws.on('message', (data) => {
      const msg = JSON.parse(String(data));
      if (msg.t === 'city_walk' || msg.t === 'welcome') inbox.push(msg);
    });
    const send = (msg) => ws.send(JSON.stringify(msg));
    const take = async (phase) => {
      for (let n = 0; n < 100; n++) {
        if (inbox.length) {
          const msg = inbox.shift();
          assert.equal(msg.phase || msg.t, phase, msg.reason);
          assert.equal(msg.owner || msg.self?.userId, actor.user.id);
          return msg;
        }
        await delay(55);
      }
      assert.fail('约伴回包超时 ' + phase);
    };
    await once(ws, 'open', { signal: AbortSignal.timeout(4500) });
    send({ t: 'hello', token: actor.token, cityWalk: true });
    assert.ok((await take('welcome')).self.cityWalk);
    const action = (msg) => send({ t: 'city_walk', owner: actor.user.id, ...msg });
    const move = (dx) => send({ t: 'm', x: MEETING_PLACES.east.x + dx, y: 2, z: 4265, ind: false });
    return { ...actor, action, take, move, inbox };
  }
  try {
    const a = await register('walkqa1'),
      b = await register('walkqa2');
    const ask = () => a.action({ op: 'invite', target: b.user.id, place: 'east' });
    ask();
    assert.equal((await a.take('error')).reason, 'unavailable');
    assert.equal(b.inbox.length, 0);
    assert.ok((await api('/api/friends/request', a, { targetUserId: b.user.id })).ok);
    assert.ok((await api('/api/friends/respond', b, { requesterId: a.user.id, accept: true })).ok);
    const balance = async (c) => (await api('/api/auth/me', c)).profile.coins;
    const before = await Promise.all([balance(a), balance(b)]);
    ask();
    const sent = await a.take('invite'),
      got = await b.take('invite');
    assert.ok(sent.host && !got.host && sent.id === got.id && got.place === 'east');
    for (const field of ['x', 'y', 'z', 'position', 'state', 'token']) assert.ok(!(field in got));
    b.action({ op: 'accept', id: sent.id });
    await Promise.all([a.take('walking'), b.take('walking')]);
    a.move(-1);
    b.move(2);
    const [x, y] = await Promise.all([a.take('end'), b.take('end')]);
    assert.ok(x.reason === 'met' && y.reason === 'met');
    assert.deepEqual(await Promise.all([balance(a), balance(b)]), before);
    b.action({ op: 'invite', target: a.user.id, place: 'port' });
    await Promise.all([a.take('invite'), b.take('invite')]);
    clients[1].close();
    assert.equal((await a.take('end')).reason, 'offline');
  } finally {
    for (const socket of clients) socket.terminate();
  }
}

export async function verifyMeetups() {
  checkTransfers();
  simulation();
  await withLocalServer(livePair);
  console.log('九处相约、跨区换乘、双账号联机、权限、拒绝、超时、换号、断线及柳币余额通过');
}
