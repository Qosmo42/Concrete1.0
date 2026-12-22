import test from 'node:test';
import assert from 'node:assert/strict';
import { QuestionNightRoom, ACTORS, isActor, normalizeActor } from '../question-room-worker/index.js';

const internalSecret = 'test-gallery-internal-secret-not-for-production';

function makeContext(storage) {
  let gate = Promise.resolve();
  return {
    storage: {
      get: async key => storage.get(key),
      put: async (key, value) => storage.set(key, value),
      delete: async key => storage.delete(key),
      list: async ({ prefix }) => new Map([...storage].filter(([key]) => key.startsWith(prefix)))
    },
    getWebSockets: () => [],
    blockConcurrencyWhile(callback) {
      const previous = gate;
      let release;
      gate = new Promise(resolve => { release = resolve; });
      return previous.then(callback).finally(release);
    }
  };
}

const origin = 'https://room.internal';

async function post(room, body) {
  const response = await room.fetch(new Request(`${origin}/api/question-room`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  }));
  return { status: response.status, json: await response.json() };
}

async function getView(room, view, user) {
  const response = await room.fetch(new Request(`${origin}/?view=${view}&user=${user}`));
  return { status: response.status, json: await response.json() };
}

function makeRoom(storage) {
  return new QuestionNightRoom(makeContext(storage), { GALLERY_INTERNAL_SECRET: internalSecret });
}

async function internalPost(room, body, secret = internalSecret) {
  const headers = { 'content-type': 'application/json' };
  if (secret) headers['x-gallery-internal-secret'] = secret;
  const response = await room.fetch(new Request(`${origin}/internal/gallery`, {
    method: 'POST', headers, body: JSON.stringify(body)
  }));
  return { status: response.status, json: await response.json() };
}

test('actor model: ACTORS, isActor and normalizeActor', () => {
  assert.deepEqual(ACTORS, ['Alex', 'Chloe', 'dev']);
  assert.equal(isActor('Alex'), true);
  assert.equal(isActor('Chloe'), true);
  assert.equal(isActor('dev'), true);
  assert.equal(isActor('Unknown'), false);
  assert.equal(isActor('Mallory'), false);
  assert.equal(isActor(''), false);
  assert.equal(normalizeActor('Alex'), 'Alex');
  assert.equal(normalizeActor('Chloe'), 'Chloe');
  assert.equal(normalizeActor('dev'), 'dev');
  assert.equal(normalizeActor('Mallory'), 'Unknown');
  assert.equal(normalizeActor(null), 'Unknown');
});

test('dev can log a mood and see it in the mood view; Alex is untouched', async () => {
  const storage = new Map();
  const room = makeRoom(storage);
  await post(room, { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😊', intensity: 4, note: '', clientId: 'alex-1' });
  const saved = await post(room, { action: 'mood', user: 'dev', date: '2026-12-17', mood: '🥰', intensity: 5, note: 'testing', clientId: 'dev-1' });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.ok, true);
  const all = storage.get('moodData');
  assert.equal(all.dev['2026-12-17'].length, 1);
  assert.equal(all.dev['2026-12-17'][0].mood, '🥰');
  assert.equal(all.Alex['2026-12-17'].length, 1);
  const view = await getView(room, 'mood', 'dev');
  assert.equal(view.status, 200);
  assert.equal(view.json.moods.dev['2026-12-17'].length, 1);
  assert.equal(view.json.moods.Alex['2026-12-17'].length, 1);
  // Dev can delete only their own entry.
  const entryId = all.dev['2026-12-17'][0].id;
  const deleted = await post(room, { action: 'mood-delete', user: 'dev', date: '2026-12-17', id: entryId });
  assert.equal(deleted.status, 200);
  assert.equal(storage.get('moodData').dev['2026-12-17'], undefined);
  assert.equal(storage.get('moodData').Alex['2026-12-17'].length, 1);
});

test('dev bathroom check-in and return are stored per-person', async () => {
  const storage = new Map();
  storage.set('bathroomData', {
    status: {},
    events: [{ id: 'alex-start', user: 'Alex', action: 'start', at: new Date(Date.now() - 60 * 60 * 1000).toISOString() }]
  });
  const room = makeRoom(storage);
  const start = await post(room, { action: 'bathroom', user: 'dev', active: true });
  assert.equal(start.status, 200);
  assert.equal(start.json.bathroom.status.dev.active, true);
  const back = await post(room, { action: 'bathroom', user: 'dev', active: false });
  assert.equal(back.status, 200);
  assert.equal(back.json.bathroom.status.dev.active, false);
  const saved = storage.get('bathroomData');
  assert.equal(saved.events.filter(event => event.user === 'dev').length, 2);
  assert.equal(saved.events.filter(event => event.user === 'Alex').length, 1);
  assert.equal(saved.stats.allTime.dev, 1);
  assert.equal(saved.stats.allTime.Alex, 1);
  const view = await getView(room, 'bathroom', 'dev');
  assert.equal(view.status, 200);
  assert.equal(view.json.status.dev.active, false);
});

test('dev can earn and spend playful tokens without touching Alex', async () => {
  const storage = new Map();
  const room = makeRoom(storage);
  await post(room, { action: 'playful-award', user: 'Alex', amount: 4 });
  const award = await post(room, { action: 'playful-award', user: 'dev', amount: 5 });
  assert.equal(award.status, 200);
  assert.equal(award.json.state.tokens.dev, 5);
  assert.equal(award.json.state.tokens.Alex, 4);
  const balance = await getView(room, 'playful-points', 'dev');
  assert.equal(balance.json.points, 0); // playful-points is the separate store
  await post(room, { action: 'playful-points', user: 'dev', points: 7 });
  const points = await getView(room, 'playful-points', 'dev');
  assert.equal(points.json.points, 7);
  const spent = await post(room, { action: 'playful-spend', user: 'dev', amount: 2 });
  assert.equal(spent.status, 200);
  assert.equal(spent.json.state.tokens.dev, 3);
  assert.equal(spent.json.state.tokens.Alex, 4);
});

test('dev can register a Google photo and add a YouTube video', async () => {
  const storage = new Map();
  const room = makeRoom(storage);
  const photo = {
    provider: 'google-photos', mediaItemId: 'AbC123xYz',
    id: '11111111-1111-4111-8111-111111111111',
    uploadedBy: 'dev', size: 12345, albums: ['Test']
  };
  const registered = await internalPost(room, { action: 'register-google-photo', photo });
  assert.equal(registered.status, 200);
  assert.equal(registered.json.ok, true);
  assert.equal(registered.json.photo.uploadedBy, 'dev');
  const gallery = storage.get('galleryData');
  assert.equal(gallery.googlePhotos.length, 1);
  assert.equal(gallery.googlePhotos[0].mediaItemId, 'AbC123xYz');

  const video = await internalPost(room, { action: 'add-youtube-video', video: { videoId: 'dQw4w9WgXcQ', title: 'Dev test' }, uploader: 'dev' });
  assert.equal(video.status, 200);
  assert.equal(video.json.ok, true);
  assert.equal(video.json.video.uploader, 'dev');
  await internalPost(room, { action: 'add-youtube-video', video: { videoId: 'aBcDeFgHiJk', title: 'Alex video' }, uploader: 'Alex' });
  // Dev can move their own video, but not Alex's.
  const blocked = await internalPost(room, { action: 'move-youtube-video-to-album', videoId: 'aBcDeFgHiJk', album: 'Dev album', user: 'dev' });
  assert.equal(blocked.status, 403);
  const moved = await internalPost(room, { action: 'move-youtube-video-to-album', videoId: 'dQw4w9WgXcQ', album: 'Dev album', user: 'dev' });
  assert.equal(moved.status, 200);
  assert.deepEqual(storage.get('youtubeVideos').find(v => v.videoId === 'dQw4w9WgXcQ').albums, ['General', 'Dev album']);
  assert.deepEqual(storage.get('youtubeVideos').find(v => v.videoId === 'aBcDeFgHiJk').albums, ['General']);
});

test('dev per-person actions: journal, love tasks, discoveries, preferences, bouncy balls, stickers', async () => {
  const storage = new Map();
  const room = makeRoom(storage);
  const journal = await post(room, { action: 'journal-save', user: 'dev', entry: { title: 'Dev note', body: 'hello', mood: '😊', date: '2026-12-22' } });
  assert.equal(journal.status, 200);
  assert.equal(journal.json.entries[0].user, 'dev');
  const entryId = journal.json.entries[0].id;
  const removed = await post(room, { action: 'journal-delete', user: 'dev', id: entryId });
  assert.equal(removed.status, 200);
  assert.equal(removed.json.entries.length, 0);

  await post(room, { action: 'playful-award', user: 'dev', amount: 10 });
  const bought = await post(room, { action: 'love-buy', user: 'dev', item: 'Test task', cost: 5, dueDate: '2027-01-15' });
  assert.equal(bought.status, 200);
  assert.equal(bought.json.task.buyer, 'dev');
  assert.equal(bought.json.task.assignee, 'dev'); // never assigned to Alex/Chloe
  const done = await post(room, { action: 'love-complete', user: 'dev', id: bought.json.task.id });
  assert.equal(done.status, 200);
  assert.equal(done.json.task.status, 'done');

  const found = await post(room, { action: 'discover', user: 'dev', id: 'secret-1' });
  assert.equal(found.status, 200);
  assert.deepEqual(found.json.found, ['secret-1']);
  const discoveries = await getView(room, 'discoveries', 'dev');
  assert.deepEqual(discoveries.json.found, ['secret-1']);

  const prefs = await post(room, {
    action: 'preferences', user: 'dev',
    preferences: { theme: 'sage', accent: '#347fa3', reminderLeadDays: 1, reminderTime: '09:00', textSize: 'normal' }
  });
  assert.equal(prefs.status, 200);
  const prefView = await getView(room, 'preferences', 'dev');
  assert.equal(prefView.json.theme, 'sage');

  const balls = await post(room, { action: 'bouncy-balls', user: 'dev', state: { tokens: 3, collected: 2 } });
  assert.equal(balls.status, 200);
  assert.equal(balls.json.state.tokens, 3);
  const ballsView = await getView(room, 'bouncy-balls', 'dev');
  assert.equal(ballsView.json.collected, 2);

  const placed = await post(room, { action: 'sticker-place', user: 'dev', placement: { stickerId: 'heart', kind: 'emoji', page: 'stickers', x: 10, y: 20 } });
  assert.equal(placed.status, 200);
  const unlocked = await post(room, { action: 'sticker-unlock', user: 'dev', stickerId: 'star' });
  assert.equal(unlocked.status, 200);
  assert.deepEqual(unlocked.json.owned, ['star']);
  const stickerView = await getView(room, 'stickers', 'dev');
  assert.deepEqual(stickerView.json.owned, ['star']);
  assert.equal(stickerView.json.placements.length, 1);

  // Dev cannot delete Alex's imported sticker or remove Alex's placement.
  storage.set('waSticker:alex-1', { id: 'alex-1', name: 'Alex sticker', dataUrl: 'data:image/png;base64,AAAA', addedBy: 'Alex', addedAt: new Date().toISOString() });
  const blockedDelete = await post(room, { action: 'sticker-delete', user: 'dev', stickerId: 'alex-1' });
  assert.equal(blockedDelete.status, 403);
  assert.equal(storage.get('waSticker:alex-1').addedBy, 'Alex');
  await post(room, { action: 'sticker-place', user: 'Alex', placement: { stickerId: 'heart', kind: 'emoji', page: 'stickers', x: 1, y: 1 } });
  const alexPlacement = storage.get('stickerData').placements.find(p => p.user === 'Alex');
  const blockedRemove = await post(room, { action: 'sticker-remove', user: 'dev', placementId: alexPlacement.id });
  assert.equal(blockedRemove.status, 403);
  assert.equal(storage.get('stickerData').placements.some(p => p.id === alexPlacement.id), true);
});

test('dev cannot touch partner-only state', async () => {
  const storage = new Map();
  const room = makeRoom(storage);
  assert.equal((await post(room, { action: 'two-truths-set', user: 'dev', statements: ['a', 'b', 'c'], lie: 0 })).status, 403);
  assert.equal((await post(room, { action: 'four-in-a-row-move', user: 'dev', col: 0 })).status, 403);
  assert.equal((await post(room, { action: 'our-word-guess', user: 'dev', guess: 'hello', status: 'playing' })).status, 403);
  assert.equal((await post(room, { action: 'add', question: 'hi?', author: 'dev' })).status, 400);
  const vault = await internalPost(room, {
    action: 'save-vault', updatedBy: 'dev',
    vault: { version: 1, kdf: 'PBKDF2-SHA256', iterations: 310000, salt: 'A'.repeat(22), iv: 'B'.repeat(16), ciphertext: 'C'.repeat(120) }
  });
  assert.equal(vault.status, 400);
  assert.equal(storage.get('sharedVault'), undefined);
  const rules = await post(room, { action: 'truth-dare', operation: 'rules', user: 'dev', rules: { maxDaresInRow: 1, dareAfterTruths: 1 } });
  assert.equal(rules.status, 403);
  // Dev can still play truth-or-dare: add a prompt of their own.
  const prompt = await post(room, { action: 'truth-dare', operation: 'add-prompt', user: 'dev', prompt: 'Dev truth?', promptType: 'truth', mode: 'text' });
  assert.equal(prompt.status, 200);
  assert.equal(prompt.json.data.customPrompts[0].author, 'dev');
  assert.equal(prompt.json.data.customPrompts[0].assignedTo, 'dev');
  const truthView = await getView(room, 'truth-dare', 'dev');
  assert.equal(truthView.status, 200);
  assert.equal(truthView.json.customPrompts.length, 1);
});

test('clear-dev removes dev records and leaves Alex and Chloe untouched', async () => {
  const storage = new Map();
  const now = new Date().toISOString();
  storage.set('moodData', {
    Alex: { '2026-12-17': [{ id: 'a1', mood: '😊' }] },
    dev: { '2026-12-17': [{ id: 'd1', mood: '🥰' }, { id: 'd2', mood: '😴' }] }
  });
  storage.set('bathroomData', {
    status: { Alex: { active: false }, dev: { active: true, startedAt: now } },
    events: [
      { id: 'e-alex', user: 'Alex', action: 'start', at: now },
      { id: 'e-dev-1', user: 'dev', action: 'start', at: now },
      { id: 'e-dev-2', user: 'dev', action: 'return', at: now }
    ],
    stats: { allTime: { Alex: 1, dev: 1 }, daily: { '2026-12-22': { Alex: 1, dev: 1 } } }
  });
  storage.set('playfulPoints', { Alex: 10, dev: 7 });
  storage.set('stickerData', {
    placements: [
      { id: 'pl-alex', user: 'Alex', stickerId: 'heart', kind: 'emoji', page: 'stickers' },
      { id: 'pl-dev', user: 'dev', stickerId: 'star', kind: 'emoji', page: 'stickers' }
    ],
    owned: { Alex: ['heart'], dev: ['star', 'moon'] }
  });
  storage.set('waSticker:dev-1', { id: 'dev-1', name: 'Dev sticker', dataUrl: 'data:image/png;base64,AAAA', addedBy: 'dev', addedAt: now });
  storage.set('waSticker:alex-1', { id: 'alex-1', name: 'Alex sticker', dataUrl: 'data:image/png;base64,AAAA', addedBy: 'Alex', addedAt: now });
  storage.set('discoveries:dev', ['secret-1', 'secret-2']);
  storage.set('discoveries:Alex', ['secret-1']);
  storage.set('truthDareData', {
    rules: { maxDaresInRow: 3, dareAfterTruths: 5 },
    customPrompts: [
      { id: 'p-dev', prompt: 'Dev?', type: 'truth', mode: 'text', author: 'dev', assignedTo: 'dev' },
      { id: 'p-alex', prompt: 'Alex?', type: 'truth', mode: 'text', author: 'Alex', assignedTo: 'Chloe' }
    ],
    usedPrompts: ['p-dev', 'p-alex'],
    history: [
      { id: 'h-dev', prompt: 'Dev?', by: 'dev', pickedBy: 'dev', addedBy: 'dev' },
      { id: 'h-alex', prompt: 'Alex?', by: 'Alex', pickedBy: 'Chloe', addedBy: 'Alex' }
    ],
    current: null,
    pending: { id: 'pend-dev', requestedBy: 'dev', chooser: 'Chloe' },
    stats: { lastType: '', dareStreak: 0, truthsSinceDare: 0 }
  });
  storage.set('youtubeVideos', [
    { videoId: 'dQw4w9WgXcQ', title: 'Dev', uploader: 'dev' },
    { videoId: 'aBcDeFgHiJk', title: 'Alex', uploader: 'Alex' }
  ]);
  storage.set('galleryData', {
    photos: [
      { id: 'g-alex', uploadedBy: 'Alex', objectKey: 'photos/x.jpg' },
      { id: 'g-dev', uploadedBy: 'dev', objectKey: 'photos/y.jpg' }
    ],
    googlePhotos: [
      { id: 'gp-dev', uploadedBy: 'dev', mediaItemId: 'dev-media' },
      { id: 'gp-alex', uploadedBy: 'Alex', mediaItemId: 'alex-media' }
    ],
    pendingUploads: {}
  });
  storage.set('gallery-upload-rate:dev', [Date.now(), Date.now()]);
  storage.set('journalData', { entries: [{ id: 'j-alex', user: 'Alex' }, { id: 'j-dev', user: 'dev' }] });
  storage.set('loveTasks', { tasks: [
    { id: 't-alex', buyer: 'Alex', assignee: 'Chloe', status: 'pending' },
    { id: 't-dev', buyer: 'dev', assignee: 'dev', status: 'pending' }
  ] });
  storage.set('ourWordStreaks', { Alex: { current: 2, best: 3 }, dev: { current: 1, best: 1 } });
  storage.set('profilePreferences', { Alex: { theme: 'blue' }, dev: { theme: 'sage' } });
  storage.set('bouncyBallsState', { Alex: { tokens: 1 }, dev: { tokens: 4 } });
  storage.set('playfulState', {
    tokens: { Alex: 5, dev: 3 },
    finds: [{ user: 'Alex' }, { user: 'dev' }, { user: 'dev' }],
    fidget: { user: 'dev', x: 1, y: 2, size: 1 }
  });
  storage.set('sharedMusic', { trackId: 'track-1', user: 'Alex', position: 0, paused: true });
  storage.set('sharedVault', { version: 1, updatedBy: 'Alex' });
  storage.set('sharedAccounts', [{ id: 'a1', name: 'Ours' }]);
  storage.set('calendarFeedToken', 'feed-token-123');
  storage.set('questionData', { schedule: null, questions: [{ id: 'q1', author: 'Alex' }], sessions: {}, responses: {} });
  storage.set('fourInARow', { board: [[null]], wins: { Alex: 1, Chloe: 0 } });
  storage.set('ourWord', { date: '2026-12-22', players: { Alex: { guesses: ['hello'], status: 'playing' }, Chloe: { guesses: [], status: 'playing' } } });
  storage.set('twoTruths', { sets: { Alex: null, Chloe: null }, guesses: [], score: { Alex: 0, Chloe: 0 } });

  const room = makeRoom(storage);
  const denied = await internalPost(room, { action: 'clear-dev' }, null);
  assert.equal(denied.status, 404);
  assert.equal(storage.get('moodData').dev['2026-12-17'].length, 2); // nothing cleared without the secret

  const cleared = await internalPost(room, { action: 'clear-dev' });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.ok, true);
  assert.deepEqual(cleared.json.removed, {
    moodData: 2,
    bathroomData: 3,
    playfulPoints: 1,
    stickerData: 3,
    waSticker: 1,
    'discoveries:dev': 2,
    truthDareData: 3,
    youtubeVideos: 1,
    'galleryData.photos': 1,
    'galleryData.googlePhotos': 1,
    'gallery-upload-rate:dev': 2,
    journalData: 1,
    loveTasks: 1,
    ourWordStreaks: 1,
    profilePreferences: 1,
    bouncyBallsState: 1,
    playfulState: 4
  });

  // Dev is gone everywhere.
  assert.equal(storage.get('moodData').dev, undefined);
  assert.equal(storage.get('bathroomData').status.dev, undefined);
  assert.deepEqual(storage.get('bathroomData').events.map(e => e.id), ['e-alex']);
  assert.equal(storage.get('bathroomData').stats.allTime.dev, undefined);
  assert.equal(storage.get('bathroomData').stats.daily['2026-12-22'].dev, undefined);
  assert.equal(storage.get('playfulPoints').dev, undefined);
  assert.deepEqual(storage.get('stickerData').placements.map(p => p.id), ['pl-alex']);
  assert.equal(storage.get('stickerData').owned.dev, undefined);
  assert.equal(storage.get('waSticker:dev-1'), undefined);
  assert.equal(storage.get('discoveries:dev'), undefined);
  assert.deepEqual(storage.get('truthDareData').customPrompts.map(p => p.id), ['p-alex']);
  assert.deepEqual(storage.get('truthDareData').usedPrompts, ['p-alex']);
  assert.deepEqual(storage.get('truthDareData').history.map(h => h.id), ['h-alex']);
  assert.equal(storage.get('truthDareData').pending, null);
  assert.deepEqual(storage.get('youtubeVideos').map(v => v.uploader), ['Alex']);
  assert.deepEqual(storage.get('galleryData').photos.map(p => p.id), ['g-alex']);
  assert.deepEqual(storage.get('galleryData').googlePhotos.map(p => p.id), ['gp-alex']);
  assert.equal(storage.get('gallery-upload-rate:dev'), undefined);
  assert.deepEqual(storage.get('journalData').entries.map(e => e.id), ['j-alex']);
  assert.deepEqual(storage.get('loveTasks').tasks.map(t => t.id), ['t-alex']);
  assert.equal(storage.get('ourWordStreaks').dev, undefined);
  assert.equal(storage.get('profilePreferences').dev, undefined);
  assert.equal(storage.get('bouncyBallsState').dev, undefined);
  assert.deepEqual(storage.get('playfulState').tokens, { Alex: 5 });
  assert.deepEqual(storage.get('playfulState').finds.map(f => f.user), ['Alex']);
  assert.equal(storage.get('playfulState').fidget, null);

  // Alex and Chloe are untouched, including shared couple state.
  assert.equal(storage.get('moodData').Alex['2026-12-17'].length, 1);
  assert.equal(storage.get('bathroomData').stats.allTime.Alex, 1);
  assert.equal(storage.get('bathroomData').stats.daily['2026-12-22'].Alex, 1);
  assert.equal(storage.get('playfulPoints').Alex, 10);
  assert.deepEqual(storage.get('stickerData').owned.Alex, ['heart']);
  assert.equal(storage.get('waSticker:alex-1').addedBy, 'Alex');
  assert.deepEqual(storage.get('discoveries:Alex'), ['secret-1']);
  assert.equal(storage.get('sharedMusic').user, 'Alex');
  assert.equal(storage.get('sharedVault').updatedBy, 'Alex');
  assert.deepEqual(storage.get('sharedAccounts'), [{ id: 'a1', name: 'Ours' }]);
  assert.equal(storage.get('calendarFeedToken'), 'feed-token-123');
  assert.equal(storage.get('questionData').questions.length, 1);
  assert.equal(storage.get('fourInARow').wins.Alex, 1);
  assert.equal(storage.get('ourWord').players.Alex.guesses.length, 1);
  assert.deepEqual(storage.get('twoTruths').score, { Alex: 0, Chloe: 0 });
  assert.equal(storage.get('ourWordStreaks').Alex.current, 2);
  assert.equal(storage.get('profilePreferences').Alex.theme, 'blue');

  // Clearing again finds nothing left to remove.
  const again = await internalPost(room, { action: 'clear-dev' });
  assert.equal(again.status, 200);
  assert.deepEqual(again.json.removed, {});
});
