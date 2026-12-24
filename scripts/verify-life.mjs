// 角色档案、时间和地图互动。所有外部依赖均使用本地临时世界。
import { checkCityWalk } from './lib/checkCityWalk.mjs';
import { checkTrafficYield } from './lib/checkTrafficYield.mjs';
import { isPrimaryTouchDevice } from '../src/player/TouchControls.js';
import {
  sampleTerraces,
  TERRACE_STAIRS,
  amphitheaterPoint,
} from '../src/map/landmarks/maanshan-yufeng/SummitTerraces.js';
import assert from 'node:assert/strict';
import { createPlayerProgressStore } from '../src/game/PlayerProgressStore.js';
import { readScenicStamps, markScenicStamp } from '../src/game/ScenicStamps.js';
import { mergeProfile, normalizeProfile } from '../server/SqliteStore.mjs';

function checkStamps() {
  const s = createPlayerProgressStore();
  const a = normalizeProfile(null, 'A');
  s.hydrateFromServer(a, 'A', 1);
  const start = s.getCoins();
  for (const id of ['diwang', 'yaobu', 'wenhui', 'fountain']) {
    assert.ok(s.earnScenicStamp('sight', id));
    assert.equal(s.earnScenicStamp('sight', id), null);
  }
  assert.equal(s.getCoins(), start + 4 * 45 + 120);
  assert.equal(s.getSpottedLandmarksCount(), 4);
  assert.equal(s.earnScenicStamp('photo', 'heart_frame_portrait').coins, 60);
  assert.equal(s.earnScenicStamp('photo', 'heart_portrait'), null);
  assert.equal(s.earnScenicStamp('photo', 'unknown'), null);
  assert.equal(s.earnScenicStamp('sight', 'unknown'), null);
  const p = s.getProfile();
  p.scenicStamps.sights.pop();
  assert.equal(s.getSpottedLandmarksCount(), 4);
  const saved = mergeProfile(a, s.getProfile(), 'A');
  s.hydrateFromServer(normalizeProfile(null, 'B'), 'B', 1);
  assert.equal(s.getSpottedLandmarksCount(), 0);
  assert.equal(s.earnScenicStamp('photo', 'heart_frame_portrait').coins, 60);
  assert.equal(s.earnScenicStamp('sight', 'yaobu').count, 1);
  const returned = mergeProfile(saved, { scenicStamps: { sights: [], lastAt: 0, shots: [] } }, 'A');
  s.hydrateFromServer(returned, 'A', 3);
  assert.equal(s.getSpottedLandmarksCount(), 4);
  assert.equal(s.earnScenicStamp('photo', 'heart_frame_portrait'), null);
  assert.equal(s.earnScenicStamp('sight', 'diwang'), null);
  const old = readScenicStamps(null, [{ id: 'maanshan_tea_twilight_1', takenAt: 100 }]);
  assert.equal(markScenicStamp(old, 'photo', 'tea_bar_twilight', 45100), null);
  assert.equal(markScenicStamp(old, 'photo', 'tea_bar_twilight', 45101).coins, 15);
  assert.deepEqual(
    readScenicStamps({ sights: ['wenhui', 'wenhui', false, 42, '__proto__'], shots: [null, {}, []], lastAt: -1 }),
    { sights: ['wenhui'], shots: [], lastAt: 0 }
  );
  console.log('马鞍山印章、首拍、重复奖励冷却、换号与旧档合并通过');
}

function checkSummit() {
  let count = 0;
  for (const { a, b, stepCount, y0, y1 } of TERRACE_STAIRS) {
    for (let i = 0; i < stepCount - 1; i++) {
      const t = (i + 0.5) / (stepCount - 1);
      const p = sampleTerraces(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      assert.equal(p.zone, 'stone_steps');
      assert.ok(Math.abs(p.y - (y0 + ((y1 - y0) * (i + 1)) / stepCount)) < 0.001);
      count++;
    }
  }
  for (const ang of [-0.345, -0.22, 0, 0.28, 0.39]) {
    for (const [r, y] of [
      [25.5, 179.6],
      [32, 180.4],
      [37, 181.2],
    ]) {
      assert.equal(sampleTerraces(...amphitheaterPoint(r, ang)).y, y);
      count++;
    }
  }
  assert.equal(sampleTerraces(-254.83, 1456.2).y, 181.6);
  assert.equal(sampleTerraces(-255.8, 1430.1), null);
  console.log('马鞍山看台 ' + count + ' 处踏面及亭台高差通过');
}

checkStamps();
checkSummit();
import {
  DISTRICTS,
  MOMENTS,
  ENCORES,
  JOURNEY_TITLES,
  boatId,
  cityNotesSummary,
  hasLetterKeepsake,
  mergeCityNotes,
  readCityNotes,
} from '../src/game/CityNotes.js';

function checkNotes() {
  const store = createPlayerProgressStore();
  const a = normalizeProfile(null, 'A');
  store.hydrateFromServer(a, 'A', 1);
  const coins = store.getCoins(),
    xp = store.getProfile().xp;
  const read = () => store.getCityNotes();
  const wear = (title) => store.setActiveTitle(title).ok;
  const odd = ['x', null, {}, 23, ['song'], '__proto__', 'toString'];
  for (const key of odd) assert.equal(store.noteMoment(key), false);
  assert.equal(readCityNotes(null).length, 0);
  assert.deepEqual(mergeCityNotes(['ride'], ['ride', 'taste', ...odd]), ['ride', 'taste']);
  assert.deepEqual(readCityNotes(['song', ...odd], { sights: ['diwang'] }), ['song', 'scope']);
  assert.deepEqual(read(), []);
  assert.equal(MOMENTS.length, 27);
  assert.equal(new Set(MOMENTS).size, 27);
  for (const { title } of JOURNEY_TITLES) assert.equal(wear(title), false);
  for (const place of DISTRICTS) {
    const key = boatId(place);
    assert.equal(store.noteMoment(key), true);
    assert.equal(store.noteMoment(key), false);
  }
  assert.ok(hasLetterKeepsake(read()));
  assert.ok(!hasLetterKeepsake(read().slice(1)));
  for (const { title } of JOURNEY_TITLES) {
    const blank = normalizeProfile({ life: { title } }, 'A');
    assert.equal(blank.life.title, '柳州新市民');
    const earned = mergeProfile(blank, { cityNotes: [...MOMENTS, ...ENCORES], life: { title } }, 'A');
    assert.equal(earned.life.title, title);
  }
  assert.ok(wear('柳江拾信人'));
  assert.ok(wear('龙城漫游家'));
  assert.ok(wear('沿江寄梦人'));
  assert.equal(wear('柳州百事通'), false);
  const old = mergeProfile(a, store.getProfile(), 'A');
  const copy = store.getProfile();
  copy.cityNotes.length = 0;
  read().length = 0;
  assert.equal(read().length, 9);
  for (const key of MOMENTS) store.noteMoment(key);
  assert.equal(cityNotesSummary(read()).filled, 9);
  assert.ok(wear('柳州百事通'));
  assert.equal(wear('柳江二重奏'), false);
  for (const key of ENCORES) store.noteMoment(key);
  for (const { title } of JOURNEY_TITLES) assert.ok(wear(title));
  assert.equal(store.getCoins(), coins);
  assert.equal(store.getProfile().xp, xp);
  const saved = mergeProfile(old, store.getProfile(), 'A');
  const stale = mergeProfile(saved, { cityNotes: ['hello', ...odd] }, 'A');
  assert.deepEqual(stale.cityNotes, read());
  const b = normalizeProfile({ cityNotes: { length: 29 } }, 'B');
  store.hydrateFromServer(b, 'B', 1);
  assert.equal(store.hasCityNote('star-boat'), false);
  assert.equal(wear('柳州百事通'), false);
  assert.deepEqual(read(), []);
  store.hydrateFromServer(stale, 'A', 3);
  assert.ok(store.hasCityNote('star-boat'));
  assert.equal(store.getLevelMilestonesState().activeTitle, '柳州好搭子');
  const archive = normalizeProfile({ savedPhotos: [{ id: 'maanshan_wide_river_panorama_211', takenAt: 211 }] }, 'A');
  assert.deepEqual(archive.cityNotes, ['postcard']);
  console.log('九页手记、27 段回忆、独立合奏和赴约、6 个称号、无经济改动、换号与旧档通过');
}
checkNotes();

import { rushParticipation } from '../src/game/RushParticipation.js';
{
  let starts = 0,
    finishes = 0;
  const r = rushParticipation(
    () => starts++,
    () => finishes++
  );
  const emit = (events) => events.split(' ').forEach((phase) => r.observe({ phase }));
  emit('idle flyover countdown idle');
  assert.deepEqual([starts, finishes], [0, 0]);
  emit('countdown running running wipeout running idle');
  assert.deepEqual([starts, finishes], [1, 0]);
  emit('running wipeout spectating finished');
  assert.deepEqual([starts, finishes], [2, 0]);
  emit('flyover countdown running wipeout running celebration podium_wait finished finished idle');
  assert.deepEqual([starts, finishes], [3, 1]);
  emit('countdown running');
  r.reset();
  emit('finished');
  assert.deepEqual([starts, finishes], [4, 1]);
  console.log('冲关中断、落水重试、淘汰观战、重复结算与换号通过');
}

import { PLANS } from '../src/game/PersonalPlans.js';
import { savings } from '../src/ui/notebook/PersonalGoals.js';
import { MEETING_PLACES } from '../src/game/MeetingPlaces.js';
import { LETTERS } from '../src/ui/notebook/Letters.js';
import { readWalkGuide, destination, recommendPage } from '../src/ui/notebook/WalkGuide.js';
import { NOTES_TARGETS, createNoteWalk, findPaperBoat, neighbourMoment } from '../src/game/NotesWalk.js';

function checkJournal() {
  const s = createPlayerProgressStore();
  s.hydrateFromServer(normalizeProfile(null, 'A'), 'A', 1);
  const coins = s.getCoins();
  const snapshot = JSON.stringify(s.getPropertiesState());
  const keys = Object.keys(PLANS);
  for (const key of keys) {
    assert.ok(s.setSavingsPlan(key));
    const p = savings(s);
    assert.ok(p.selected && p.key === key && Number.isFinite(p.price) && p.price > 0 && p.missing >= 0);
    assert.equal(p.missing + p.current, p.price);
    assert.equal(s.getCoins(), coins);
  }
  assert.equal(s.setSavingsPlan('__proto__'), false);
  assert.equal(JSON.stringify(s.getPropertiesState()), snapshot);
  const saved = mergeProfile(null, s.getProfile(), 'A');
  assert.equal(mergeProfile(saved, {}, 'A').savingFor, keys[keys.length - 1]);
  s.hydrateFromServer(normalizeProfile(null, 'B'), 'B', 1);
  assert.equal(s.getSavingsPlan(), '');
  assert.equal(normalizeProfile({ savingFor: { value: 'nightvan' } }, 'B').savingFor, '');
  assert.equal(s.setSavingsPlan(''), true);
  for (const area of DISTRICTS) {
    assert.ok(LETTERS[area].name && LETTERS[area].name === MEETING_PLACES[area].name);
    assert.ok(LETTERS[area].clue && LETTERS[area].text.length === 3);
    const list = readWalkGuide(area, 2.5, true, new Set());
    assert.equal(list.length, 3);
    assert.ok(list[2].letter && list[2].ready);
    for (const row of list) {
      const t = destination(area, row.id);
      assert.ok([t.x, t.y, t.z].every(Number.isFinite));
      if (row.letter) {
        assert.equal(findPaperBoat(t).id, row.id);
        assert.equal(findPaperBoat({ ...t, y: t.y + 8 }), null);
      }
    }
  }
  const active = (place, h, w = false) => readWalkGuide(place, h, w, new Set())[1].ready;
  assert.ok(active('old', 1.95) && !active('old', 2) && active('old', 18.5) && !active('old', 21, true));
  assert.ok(active('park', 6) && !active('park', 9));
  assert.equal(neighbourMoment('resident-park-hands-3'), 'taichi');
  assert.equal(neighbourMoment('resident-yao-tour'), null);
  assert.equal(neighbourMoment('gb-music'), null);
  assert.equal(recommendPage(NOTES_TARGETS.octave, 10, false, new Set()), 'east');
  const seen = [];
  const trip = createNoteWalk(s, (id) => {
    if (s.noteMoment(id)) seen.push(id);
  });
  const player = { position: { ...NOTES_TARGETS.breeze }, mode: 'foot', enabled: true };
  const move = (x) => {
    player.position.x = x;
    trip.update(0.1, player, true);
  };
  move(-470);
  move(-498);
  move(-451);
  assert.deepEqual(seen, []);
  for (let i = 1; i < 61; i++) move(-451 - 0.5 * i);
  assert.deepEqual(seen, ['breeze']);
  trip.clear();
  player.position = { ...NOTES_TARGETS.ride };
  for (let i = 0; i < 24; i++) move(-84 + i);
  assert.deepEqual(seen, ['breeze']);
  player.mode = 'ride';
  for (let i = 0; i < 24; i++) move(-84 + i);
  assert.deepEqual(seen, ['breeze', 'ride']);
  assert.equal(s.getCoins(), coins);
  console.log(keys.length + ' 个心愿、地点、时间窗、居民互动、步行与骑行里程通过');
}
function checkTouchDetection() {
  function device(coarse, points, fine, hover, gestures) {
    const env = {
      navigator: { maxTouchPoints: points },
      matchMedia: (query) => ({
        matches: { '(pointer: coarse)': coarse, '(any-pointer: fine)': fine, '(hover: none)': !hover }[query],
      }),
    };
    if (gestures) {
      env.ontouchstart = null;
      env.TouchEvent = class {};
    }
    return isPrimaryTouchDevice(env);
  }
  assert(device(true, 5, false, false, true));
  assert(device(true, 0, false, false, true));
  assert(device(true, undefined, false, false, true));
  assert(!device(false, 5, true, true, true));
  assert(!device(true, 0, true, false, true));
  assert(!device(true, 0, false, true, true));
  assert(!device(true, 0, false, false, false));
  assert(!isPrimaryTouchDevice({}));
  console.log('触屏、零触点上报、精细指针、悬停及键鼠等 8 组输入判断通过');
}

checkJournal();
checkTouchDetection();
checkTrafficYield();
import { verifyMeetups } from './lib/verifyMeetups.mjs';
await verifyMeetups();

await checkCityWalk();
