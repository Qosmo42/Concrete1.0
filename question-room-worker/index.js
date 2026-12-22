const DEFAULT_SPOTIFY_PLAYLIST = 'https://open.spotify.com/playlist/0nd5Ut2ixgw4RfV0EfQHwx';

// --- Actors ---
// Alex & Chloe are the partners. 'dev' is the test login: it may act on
// its own per-person records (mood, bathroom, stickers, ...), but never
// on shared couple state (the vault, shared accounts, the two-player
// games, question night). Partner-only logic still keys on the two
// partners — twoTruthsNormalizePerson stays partner-only, and there is
// no separate normalizePerson in this file.
export const ACTORS = ['Alex', 'Chloe', 'dev'];
export function isActor(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev';
}
export function normalizeActor(value) {
  if (value === 'Alex') return 'Alex';
  if (value === 'Chloe') return 'Chloe';
  if (value === 'dev') return 'dev';
  return 'Unknown';
}

function bathroomDayKey(value) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Perth', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const get = type => parts.find(part => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function bathroomHasOpenBreak(events, user) {
  let open = false;
  for (const event of [...events].filter(item => item.user === user).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (event.action === 'start') open = true;
    else if (event.action === 'return') open = false;
  }
  return open;
}

// A check-in added within 10 minutes of when it happened is not really
// "added later" — we just forgot to tap in time — so it gets no tag.
function bathroomAddedLater(time) {
  return time.getTime() < Date.now() - 10 * 60 * 1000;
}

// Bouncy-balls wave progress: 0 means the wave is finished, so it must
// survive — but a missing, null or empty value means "never set", which
// defaults to a full wave of 40. (Number(null) and Number('') are both 0,
// so a plain Number.isFinite check would read those back as finished.)
function normalizeWave(value) {
  if (value === null || value === undefined || value === '') return 40;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(40, n)) : 40;
}

// --- Four in a Row (live two-player game) ---
// One shared game for Alex & Chloe. The board, the turn, the wins
// tally and the disc colours all live in the room, so both phones see
// the same game. The room is the referee: only the player whose turn
// it is can drop a disc, and only each player can change their own
// disc colour. The game has its own presence session (like question
// night's 2000-01-02): a player is "online" while the game page is open.
const FOUR_SESSION = '2000-01-03';
const FOUR_ROWS = 6;
const FOUR_COLS = 7;
const FOUR_WIN_TOKENS = 5;
const FOUR_DRAW_TOKENS = 1;

function fourEmptyBoard() {
  return Array.from({ length: FOUR_ROWS }, () => Array(FOUR_COLS).fill(null));
}

function fourLowestEmptyRow(board, col) {
  for (let row = FOUR_ROWS - 1; row >= 0; row--) if (!board[row][col]) return row;
  return -1;
}

function fourBoardFull(board) {
  for (let col = 0; col < FOUR_COLS; col++) if (fourLowestEmptyRow(board, col) >= 0) return false;
  return true;
}

function fourFindWinner(board) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let row = 0; row < FOUR_ROWS; row++) {
    for (let col = 0; col < FOUR_COLS; col++) {
      const player = board[row][col];
      if (!player) continue;
      for (const [dr, dc] of dirs) {
        const cells = [[row, col]];
        let ok = true;
        for (let step = 1; step < 4; step++) {
          const r = row + dr * step, c = col + dc * step;
          if (r < 0 || r >= FOUR_ROWS || c < 0 || c >= FOUR_COLS || board[r][c] !== player) { ok = false; break; }
          cells.push([r, c]);
        }
        if (ok) return { player, cells };
      }
    }
  }
  return null;
}

function fourFreshGame(startingPlayer) {
  return {
    board: fourEmptyBoard(), current: startingPlayer, startingPlayer,
    over: false, winner: null, winningCells: [], lastMove: null,
    wins: { Alex: 0, Chloe: 0 },
    colours: { Alex: '#2a78a8', Chloe: '#e56b9d' },
    gameId: crypto.randomUUID(), moves: 0, updatedAt: new Date().toISOString()
  };
}

// --- Our Word (live shared daily word) ---
// One five-letter word a day, the same for both of them. Each player
// guesses on their own board, but their guesses and results live here
// so the other phone sees them live ("Chloe got it in 3").
// The room is the record, not the referee for the word itself: the
// page holds the word lists and scores each guess, then reports the
// guess and its result. The room enforces the parts it can — only
// your own guesses, at most six, only while you are still playing,
// and a win or loss counts toward your streak exactly once.
const WORD_SESSION = '2000-01-04';

function ourWordEmptyPlayer() {
  return { guesses: [], status: 'playing' };
}

function ourWordEmptyStreak() {
  return { current: 0, best: 0, lastWonDate: null };
}

function ourWordRecordWin(streak, dateKey) {
  const next = { current: streak.current, best: streak.best, lastWonDate: streak.lastWonDate };
  if (next.lastWonDate === dateKey) return next; // already counted today
  const yesterday = bathroomDayKey(new Date(Date.now() - 86400000));
  next.current = next.lastWonDate === yesterday ? next.current + 1 : 1;
  next.best = Math.max(next.best, next.current);
  next.lastWonDate = dateKey;
  return next;
}

function ourWordRecordLoss(streak) {
  return { current: 0, best: streak.best, lastWonDate: streak.lastWonDate };
}

// --- Two truths & a lie (live two-player guessing game) ---
// Each of them writes three things about themselves: two true, one a
// fib. The other reads the three (shuffled, so the lie is never in the
// same spot) and taps the one they think is the lie. A right guess
// earns 3 tokens, awarded by the page like the other games.
// The game state lives in the room, so the other phone sees a new set
// or a guess live. The room is the referee and the secret-keeper: the
// lie is hidden from the guesser in every view and broadcast, so
// peeking at the network reply cannot spoil the game.
const TWO_TRUTHS_SESSION = '2000-01-05';
export const TWO_TRUTHS_MAX_STATEMENT_LENGTH = 140;
const TWO_TRUTHS_MAX_GUESSES = 50;
export const TWO_TRUTHS_CORRECT_GUESS_TOKENS = 3;

export function twoTruthsOtherUser(user) {
  if (user === 'Alex') return 'Chloe';
  if (user === 'Chloe') return 'Alex';
  return null;
}

export function twoTruthsNormalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' ? value : 'Unknown';
}

export function twoTruthsDefaultState() {
  return {
    sets: { Alex: null, Chloe: null },
    guesses: [],
    score: { Alex: 0, Chloe: 0 }
  };
}

function twoTruthsIsValidOrder(order) {
  return Array.isArray(order) && order.length === 3 &&
    order.slice().sort().join(',') === '0,1,2';
}

// A stored set may be missing fields (older shape, or a hand-edited
// file); fill the gaps so the page never breaks. A set that fails
// validation is dropped, never trusted.
function twoTruthsNormalizeSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.statements) || raw.statements.length !== 3) return null;
  const statements = raw.statements.map(s => (typeof s === 'string' ? s.trim() : ''));
  if (statements.some(s => !s || s.length > TWO_TRUTHS_MAX_STATEMENT_LENGTH)) return null;
  if (new Set(statements.map(s => s.toLowerCase())).size !== 3) return null;
  // lie may be null when the room stripped it for the guesser — the
  // set is still playable, the answer is just hidden.
  if (raw.lie !== null && (!Number.isInteger(raw.lie) || raw.lie < 0 || raw.lie > 2)) return null;
  if (!twoTruthsIsValidOrder(raw.order)) return null;
  let guessed = null;
  if (raw.guessed && typeof raw.guessed === 'object' && !Array.isArray(raw.guessed)) {
    const by = twoTruthsNormalizePerson(raw.guessed.by);
    const pick = raw.guessed.pick;
    if (by !== 'Unknown' && Number.isInteger(pick) && pick >= 0 && pick <= 2 &&
      typeof raw.guessed.correct === 'boolean' && typeof raw.guessed.at === 'string') {
      guessed = { by, pick, correct: raw.guessed.correct, at: raw.guessed.at };
    }
  }
  return {
    statements,
    lie: raw.lie,
    order: raw.order.slice(),
    at: typeof raw.at === 'string' ? raw.at : '',
    guessed
  };
}

export function twoTruthsNormalizeState(raw) {
  const state = twoTruthsDefaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (raw.sets && typeof raw.sets === 'object' && !Array.isArray(raw.sets)) {
    state.sets.Alex = twoTruthsNormalizeSet(raw.sets.Alex);
    state.sets.Chloe = twoTruthsNormalizeSet(raw.sets.Chloe);
  }
  if (Array.isArray(raw.guesses)) {
    state.guesses = raw.guesses
      .filter(g => g && typeof g === 'object' && !Array.isArray(g) &&
        twoTruthsNormalizePerson(g.by) !== 'Unknown' &&
        twoTruthsNormalizePerson(g.about) !== 'Unknown' &&
        Number.isInteger(g.pick) && g.pick >= 0 && g.pick <= 2 &&
        typeof g.correct === 'boolean' && typeof g.at === 'string')
      .map(g => ({ by: twoTruthsNormalizePerson(g.by), about: twoTruthsNormalizePerson(g.about), pick: g.pick, correct: g.correct, at: g.at }))
      .slice(-TWO_TRUTHS_MAX_GUESSES);
  }
  if (raw.score && typeof raw.score === 'object' && !Array.isArray(raw.score)) {
    if (Number.isFinite(raw.score.Alex) && raw.score.Alex >= 0) state.score.Alex = Math.floor(raw.score.Alex);
    if (Number.isFinite(raw.score.Chloe) && raw.score.Chloe >= 0) state.score.Chloe = Math.floor(raw.score.Chloe);
  }
  return state;
}

// Check three statements before they are saved. Returns
// { ok: true, statements } with the trimmed statements, or
// { ok: false, error } with a plain-word reason.
export function twoTruthsValidateStatements(statements) {
  if (!Array.isArray(statements) || statements.length !== 3) {
    return { ok: false, error: 'Write three things about yourself.' };
  }
  const clean = statements.map(s => (typeof s === 'string' ? s.trim() : ''));
  if (clean.some(s => !s)) {
    return { ok: false, error: 'Fill in all three — two truths and one lie.' };
  }
  if (clean.some(s => s.length > TWO_TRUTHS_MAX_STATEMENT_LENGTH)) {
    return { ok: false, error: 'Keep each one under 140 characters.' };
  }
  if (new Set(clean.map(s => s.toLowerCase())).size !== 3) {
    return { ok: false, error: 'Make all three different from each other.' };
  }
  return { ok: true, statements: clean };
}

// A shuffled display order, so the lie is never in the same spot.
export function twoTruthsRandomOrder(randomFn) {
  const rnd = randomFn || Math.random;
  const order = [0, 1, 2];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The statements as the guesser sees them: in display order.
export function twoTruthsDisplayStatements(set) {
  if (!set) return [];
  return set.order.map(i => set.statements[i]);
}

// You can only write a new set when you have none waiting to be
// guessed — one puzzle at a time, so nothing gets lost.
export function twoTruthsCanWriteSet(state, user) {
  const person = twoTruthsNormalizePerson(user);
  if (person === 'Unknown') return false;
  const mine = twoTruthsNormalizeState(state).sets[person];
  return !mine || Boolean(mine.guessed);
}

// Save a set of three statements. Returns { ok: true, state } or
// { ok: false, error }.
export function twoTruthsApplySet(state, user, statements, lie, at, randomFn) {
  const person = twoTruthsNormalizePerson(user);
  if (person === 'Unknown') return { ok: false, error: 'Sign in as Alex or Chloe first.' };
  const checked = twoTruthsValidateStatements(statements);
  if (!checked.ok) return checked;
  if (!Number.isInteger(lie) || lie < 0 || lie > 2) {
    return { ok: false, error: 'Pick which one is the lie.' };
  }
  const next = twoTruthsNormalizeState(state);
  if (!twoTruthsCanWriteSet(next, person)) {
    return { ok: false, error: `${twoTruthsOtherUser(person)} hasn't guessed your last one yet.` };
  }
  next.sets[person] = {
    statements: checked.statements,
    lie,
    order: twoTruthsRandomOrder(randomFn),
    at: at || new Date().toISOString(),
    guessed: null
  };
  return { ok: true, state: next };
}

// The other person's set is ready to guess when it exists and has
// not been guessed yet.
export function twoTruthsCanGuess(state, user) {
  const person = twoTruthsNormalizePerson(user);
  if (person === 'Unknown') return false;
  const other = twoTruthsOtherUser(person);
  const set = twoTruthsNormalizeState(state).sets[other];
  return Boolean(set && !set.guessed);
}

// Guess the lie. `pick` is the display position tapped (0, 1 or 2).
// Returns { ok: true, state, correct } or { ok: false, error }.
export function twoTruthsApplyGuess(state, user, pick, at) {
  const person = twoTruthsNormalizePerson(user);
  if (person === 'Unknown') return { ok: false, error: 'Sign in as Alex or Chloe first.' };
  if (!Number.isInteger(pick) || pick < 0 || pick > 2) {
    return { ok: false, error: 'Tap one of the three to guess.' };
  }
  const next = twoTruthsNormalizeState(state);
  const other = twoTruthsOtherUser(person);
  const set = next.sets[other];
  if (!set) return { ok: false, error: `${other} hasn't written one yet — nudge them!` };
  if (set.guessed) return { ok: false, error: 'You already guessed this one.' };
  const correct = set.order[pick] === set.lie;
  set.guessed = { by: person, pick, correct, at: at || new Date().toISOString() };
  next.guesses = [...next.guesses, { by: person, about: other, pick, correct, at: set.guessed.at }]
    .slice(-TWO_TRUTHS_MAX_GUESSES);
  if (correct) next.score[person] += 1;
  return { ok: true, state: next, correct };
}

// What one person is allowed to see. The other person's unguessed
// lie is blanked out, so the answer cannot leak through the API.
export function twoTruthsPublicState(state, user) {
  const next = twoTruthsNormalizeState(state);
  const person = twoTruthsNormalizePerson(user);
  const other = twoTruthsOtherUser(person);
  if (other && next.sets[other] && !next.sets[other].guessed) {
    next.sets[other] = { ...next.sets[other], lie: null };
  }
  if (person === 'Unknown') {
    if (next.sets.Alex && !next.sets.Alex.guessed) next.sets.Alex = { ...next.sets.Alex, lie: null };
    if (next.sets.Chloe && !next.sets.Chloe.guessed) next.sets.Chloe = { ...next.sets.Chloe, lie: null };
  }
  return next;
}

const TRUTH_DARE_PROMPTS = {
  text: {
    truth: [
      'What tiny thing I do always makes you smile?', 'What song feels a little like us?', 'What is a small moment together you wish you could replay?',
      'What is something you would love us to try on our next date?', 'What is your favorite way for me to show I care?', 'What silly thing are you secretly very good at?',
      'What is one thing you have been looking forward to lately?', 'Which photo of us makes you happiest, and why?', 'What is a cozy evening together in your imagination?',
      'What is something you appreciate about how we talk to each other?', 'What snack would you pick for our perfect movie night?', 'What is a little dream you would like us to make time for?'
    ],
    dare: [
      'Send me a photo of something nearby that matches your mood.', 'Write me a three-line love note using three emojis I choose.', 'Send a voice note saying one kind thing about yourself.',
      'Pick a song for us and send me the link with a one-sentence review.', 'Draw a tiny picture of our ideal date and send it.', 'Send me your best dramatic reaction to an imaginary plot twist.',
      'Make up a two-line theme song for us and type it out.', 'Choose a color; send me three things around you in that color.', 'Send me a wholesome meme that feels like us.',
      'Give our next date a movie title and a tagline.', 'Send a voice note reading a very ordinary sentence like a movie trailer.', 'Invent a ridiculous award and tell me what I win it for.'
    ]
  },
  call: {
    truth: [
      'What was your first impression of me?', 'What small thing helps you feel cared for when we are apart?', 'What is one favorite memory from one of our calls?',
      'What would you like more of in our time together?', 'What is a place you would enjoy exploring with me?', 'What is something new you learned about yourself recently?',
      'What kind of date feels most relaxing to you?', 'What is something about us that makes you proud?', 'What is one thing you would like me to ask you more often?',
      'Which shared memory makes you laugh the most?', 'What is a comfort show, game, or song you would share with me?', 'What is one small goal you would like us to cheer each other on with?'
    ],
    dare: [
      'Give me your best impression of a sleepy cat for five seconds.', 'Hum a song and let me guess it.', 'Describe your favorite snack like a fancy restaurant critic.',
      'Show me an object nearby and make up its dramatic backstory.', 'Say something sweet about yourself in your most confident voice.', 'Make up a silly handshake using only words and sound effects.',
      'Tell a tiny story about our next adventure in three sentences.', 'Do your best game-show host introduction for me.', 'Pick an emoji and explain why it is today’s official us emoji.',
      'Invent a new holiday for us and describe how we celebrate it.', 'Try to make me laugh using only a very serious voice.', 'Give a 10-second tour of one favorite thing in your room, if you feel comfortable.'
    ]
  }
};

export class QuestionNightRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.galleryQueue = Promise.resolve();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const sessionDate = url.searchParams.get('sessionDate') || '';

    if (url.pathname.endsWith('/internal/gallery')) return this.handleGalleryInternal(request);

    if (url.pathname.endsWith('/state')) {
      return Response.json(await this.getState(sessionDate));
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'meta') {
      const user = url.searchParams.get('user');
      if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      const data = await this.getQuestionData();
      const questionCounts = {
        Chloe: data.questions.filter(item => item.author === 'Chloe').length,
        Alex: data.questions.filter(item => item.author === 'Alex').length
      };
      return Response.json({
        questionSchedule: data.schedule,
        questionCounts,
        questionItems: data.questions.filter(item => item.author === user).map(item => ({ id: item.id, body: item.body, createdAt: item.createdAt })),
        questionSessions: Object.fromEntries(Object.entries(data.sessions).map(([key, value]) => [key, { questionIds: value.questionIds }]))
      });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'bathroom') {
      return Response.json(await this.getBathroomData(), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'truth-dare') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getTruthDareView(user), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'preferences') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getPreferences(user), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'journal') {
      return Response.json(await this.getJournalData(), { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'discoveries') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getDiscoveryData(user), { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'mood') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getMoodData(), { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'stickers') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getStickerData(user), { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'playful-state') {
      return Response.json(await this.getPlayfulState(), { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'playful-points') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json({ points: await this.getPlayfulPoints(user) }, { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method === 'GET' && url.searchParams.get('view') === 'bouncy-balls') {
      const user = url.searchParams.get('user');
      if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
      return Response.json(await this.getBouncyBallsState(user), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'love-tasks') {
      return Response.json(await this.getLoveTasks(), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'four-in-a-row') {
      const state = await this.getFourInARowData();
      const online = (await this.getState(FOUR_SESSION)).online;
      return Response.json({ ...state, online }, { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'our-word') {
      const data = await this.getOurWordData();
      const online = (await this.getState(WORD_SESSION)).online;
      return Response.json({ ...data, online }, { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'two-truths') {
      const user = url.searchParams.get('user') || '';
      return Response.json(await this.getTwoTruthsView(user), { headers: { 'cache-control': 'no-store' } });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'questions') {
      const requestedSession = url.searchParams.get('sessionDate') || '';
      if (!(await this.getState(requestedSession)).open) return Response.json({ error: 'We both need to be online and ready before our questions open' }, { status: 423 });
      const data = await this.getQuestionData();
      const session = data.sessions[requestedSession] || { questionIds: [], questions: {} };
      const questions = session.questionIds.map(id => {
        const saved = session.questions?.[id];
        const bankItem = data.questions.find(item => item.id === id);
        return { id, body: typeof saved === 'string' ? saved : (saved?.body || bankItem?.body || ''), author: (typeof saved === 'object' && saved?.author) || bankItem?.author || '' };
      }).filter(item => item.body);
      return new Response(JSON.stringify({ questions, questionSessions: { [requestedSession]: session }, questionResponses: { [requestedSession]: data.responses[requestedSession] || {} } }), {
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
      });
    }

    if (request.method === 'GET' && url.searchParams.get('view') === 'history') {
      const data = await this.getQuestionData();
      const sessions = Object.fromEntries(Object.entries(data.sessions).map(([date, session]) => {
        const questions = Object.fromEntries((session.questionIds || []).map(id => {
          const saved = session.questions?.[id];
          const bankItem = data.questions.find(item => item.id === id);
          return [id, { body: typeof saved === 'string' ? saved : (saved?.body || bankItem?.body || ''), author: (typeof saved === 'object' && saved?.author) || bankItem?.author || '' }];
        }));
        return [date, { questionIds: session.questionIds || [], questions }];
      }));
      return new Response(JSON.stringify({ questionSessions: sessions, questionResponses: data.responses }), {
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
      });
    }

    if (request.method === 'POST') return this.mutateQuestions(request);

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }


    const user = url.searchParams.get('user');
    if (!['Chloe', 'Alex'].includes(user)) return new Response('Unknown room member', { status: 403 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return new Response('Invalid question session', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.serializeAttachment({ user, sessionDate });
    this.ctx.acceptWebSocket(server);

    const ready = await this.ctx.storage.get(`ready:${sessionDate}`) || {};
    ready[user] = false;
    await this.ctx.storage.put(`ready:${sessionDate}`, ready);
    await this.broadcast(sessionDate);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleGalleryInternal(request) {
    const result = this.galleryQueue.then(() => this.handleGalleryInternalLocked(request));
    this.galleryQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  async handleGalleryInternalLocked(request) {
    const supplied = request.headers.get('x-gallery-internal-secret') || '';
    const expected = this.env?.GALLERY_INTERNAL_SECRET || '';
    let mismatch = supplied.length ^ expected.length;
    for (let i = 0; i < Math.max(supplied.length, expected.length); i++) mismatch |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
    if (!expected || mismatch) return Response.json({ error: 'Not found' }, { status: 404 });
    const data = await this.ctx.storage.get('galleryData') || { photos: [], pendingUploads: {} };
    if (request.method === 'GET') return Response.json({ ok: true, photos: data.photos, googlePhotos: data.googlePhotos || [], pendingUploads: data.pendingUploads, vault: await this.ctx.storage.get('sharedVault') || null }, { headers: { 'cache-control': 'no-store' } });
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    let body;
    try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request' }, { status: 400 }); }

    if (body.action === 'get-calendar-feed-link' || body.action === 'rotate-calendar-feed-link') {
      let token = body.action === 'get-calendar-feed-link' ? await this.ctx.storage.get('calendarFeedToken') : '';
      if (!token) {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        await this.ctx.storage.put('calendarFeedToken', token);
      }
      return Response.json({ ok: true, token });
    }
    if (body.action === 'verify-calendar-feed-link') {
      const token = String(body.token || '');
      const saved = await this.ctx.storage.get('calendarFeedToken') || '';
      let diff = token.length ^ saved.length;
      for (let i = 0; i < Math.max(token.length, saved.length); i++) diff |= (token.charCodeAt(i) || 0) ^ (saved.charCodeAt(i) || 0);
      return Response.json({ ok: Boolean(saved) && diff === 0 });
    }
    if (body.action === 'get-shared-accounts') {
      let accounts = await this.ctx.storage.get('sharedAccounts');
      if (!Array.isArray(accounts)) {
        accounts = []; // Alex & Chloe: add your own shared accounts from the site.
        await this.ctx.storage.put('sharedAccounts', accounts);
      }
      const youtubeAccount = accounts.find(account => account.id === 'youtube');
      if (youtubeAccount?.visibility === 'Private videos') {
        youtubeAccount.visibility = 'Unlisted videos · anyone with the link can watch';
        await this.ctx.storage.put('sharedAccounts', accounts);
      }
      return Response.json({ ok: true, accounts });
    }
    if (body.action === 'save-shared-accounts') {
      if (!Array.isArray(body.accounts) || body.accounts.length > 30) return Response.json({ error: 'Keep up to 30 shared account cards.' }, { status: 400 });
      const accounts = body.accounts.map(account => ({
        id: String(account.id || crypto.randomUUID()).slice(0, 80),
        name: String(account.name || '').trim().slice(0, 80),
        platform: String(account.platform || 'Other').trim().slice(0, 40),
        handle: String(account.handle || '').trim().slice(0, 100),
        profileUrl: String(account.profileUrl || '').trim().slice(0, 500),
        visibility: String(account.visibility || '').trim().slice(0, 80),
        note: String(account.note || '').trim().slice(0, 300),
        updatedBy: ['Alex', 'Chloe'].includes(body.updatedBy) ? body.updatedBy : 'Unknown',
        updatedAt: new Date().toISOString()
      }));
      await this.ctx.storage.put('sharedAccounts', accounts);
      return Response.json({ ok: true, accounts });
    }
    if (body.action === 'save-vault') {
      const vault = body.vault || {};
      const base64Url = (value, min, max) => typeof value === 'string' && value.length >= min && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value);
      if (vault.version !== 1 || vault.kdf !== 'PBKDF2-SHA256' || !Number.isInteger(vault.iterations) || vault.iterations < 100000 || vault.iterations > 2000000 || !base64Url(vault.salt, 16, 64) || !base64Url(vault.iv, 12, 32) || !base64Url(vault.ciphertext, 16, 90000) || !['Alex', 'Chloe'].includes(body.updatedBy)) {
        return Response.json({ error: 'That safe could not be saved.' }, { status: 400 });
      }
      const savedAt = new Date().toISOString();
      const existing = await this.ctx.storage.get('sharedVault');
      const saved = {
        version: 1,
        kdf: 'PBKDF2-SHA256',
        iterations: vault.iterations,
        salt: vault.salt,
        iv: vault.iv,
        ciphertext: vault.ciphertext,
        updatedBy: body.updatedBy,
        updatedAt: savedAt,
        createdAt: existing?.createdAt || savedAt
      };
      await this.ctx.storage.put('sharedVault', saved);
      return Response.json({ ok: true, vault: saved });
    }
    if (body.action === 'erase-vault') {
      await this.ctx.storage.delete('sharedVault');
      return Response.json({ ok: true });
    }
    if (body.action === 'get-youtube-client-id') {
      // No hardcoded fallback: the client ID comes from the Worker's
      // GOOGLE_OAUTH_CLIENT_ID secret, or from a value Alex/Chloe set
      // on the settings page (/api/youtube-config). Empty until one of
      // those is configured — never another couple's client ID.
      const saved = await this.ctx.storage.get('youtubeClientId') || '';
      const clientId = saved || this.env?.GOOGLE_OAUTH_CLIENT_ID || '';
      return Response.json({ ok: true, clientId });
    }
    if (body.action === 'set-youtube-client-id') {
      const clientId = String(body.clientId || '').trim();
      if (clientId && (!clientId.endsWith('.apps.googleusercontent.com') || clientId.length > 300)) return Response.json({ error: 'Enter a valid Google OAuth web client ID.' }, { status: 400 });
      await this.ctx.storage.put('youtubeClientId', clientId);
      return Response.json({ ok: true, clientId });
    }
    if (body.action === 'get-youtube-videos') {
      const videos = (await this.ctx.storage.get('youtubeVideos') || []).map(video => ({ ...video, albums: Array.isArray(video.albums) && video.albums.length ? video.albums : [video.album || 'General'] }));
      return Response.json({ ok: true, videos });
    }
    if (body.action === 'add-youtube-video') {
      const video = body.video || {};
      if (!/^[A-Za-z0-9_-]{11}$/.test(String(video.videoId || '')) || !isActor(body.uploader)) return Response.json({ error: 'Invalid YouTube video.' }, { status: 400 });
      const videos = await this.ctx.storage.get('youtubeVideos') || [];
      if (videos.some(item => item.videoId === video.videoId)) return Response.json({ ok: true, video: videos.find(item => item.videoId === video.videoId), videos });
      if (videos.length >= 1000) return Response.json({ error: 'Our shared video list is full.' }, { status: 413 });
      const saved = {
        videoId: video.videoId,
        title: String(video.title || 'Our video').trim().slice(0, 100),
        description: String(video.description || '').trim().slice(0, 1000),
        uploader: body.uploader,
        uploadedAt: new Date().toISOString(),
        privacy: 'unlisted',
        albums: [typeof video.album === 'string' && video.album.trim() ? video.album.trim().slice(0, 80) : 'General']
      };
      videos.unshift(saved);
      await this.ctx.storage.put('youtubeVideos', videos);
      return Response.json({ ok: true, video: saved, videos });
    }
    if (body.action === 'move-youtube-video-to-album') {
      const videoId = String(body.videoId || '');
      const album = typeof body.album === 'string' ? body.album.trim().slice(0, 80) : '';
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || !album || /[\\/\u0000-\u001f]/.test(album) || ['.', '..'].includes(album)) return Response.json({ error: 'Choose a valid video and album.' }, { status: 400 });
      const videos = await this.ctx.storage.get('youtubeVideos') || [];
      const video = videos.find(item => item.videoId === videoId);
      if (!video) return Response.json({ error: 'Video not found.' }, { status: 404 });
      // A dev move only touches videos dev added. The move call carries
      // no actor of its own, so the caller passes user/uploader 'dev'.
      const mover = body.user || body.uploader || '';
      if (mover === 'dev' && video.uploader !== 'dev') return Response.json({ error: 'You can only move videos you added.' }, { status: 403 });
      const albums = Array.isArray(video.albums) && video.albums.length ? video.albums : [video.album || 'General'];
      video.albums = [...new Set([...albums, album])];
      delete video.album;
      await this.ctx.storage.put('youtubeVideos', videos);
      return Response.json({ ok: true, videos: videos.map(item => ({ ...item, albums: item.albums?.length ? item.albums : [item.album || 'General'] })) });
    }

    if (body.action === 'clear-dev') {
      // Wipe everything the dev test login created — and nothing else.
      // Only reachable through this internal route (the
      // x-gallery-internal-secret header), which Pages functions call.
      // Gallery index entries are removed only: the media item itself
      // stays in the shared Google Photos library, because the Photos
      // Library API has no delete — a cleared dev photo is unlinked
      // from the site but still exists in Google Photos until it is
      // removed there.
      const removed = {};
      const countRemoved = (key, n) => { if (n > 0) removed[key] = n; };

      const moods = await this.ctx.storage.get('moodData') || {};
      if (moods.dev && typeof moods.dev === 'object') {
        countRemoved('moodData', Object.values(moods.dev).reduce((sum, day) => sum + (Array.isArray(day) ? day.length : (day ? 1 : 0)), 0));
        delete moods.dev;
        await this.ctx.storage.put('moodData', moods);
      }

      const bathroom = await this.ctx.storage.get('bathroomData');
      if (bathroom && typeof bathroom === 'object') {
        let n = 0;
        if (bathroom.status && bathroom.status.dev) { delete bathroom.status.dev; n += 1; }
        if (Array.isArray(bathroom.events)) {
          const before = bathroom.events.length;
          bathroom.events = bathroom.events.filter(event => event.user !== 'dev');
          n += before - bathroom.events.length;
        }
        if (bathroom.stats?.allTime) delete bathroom.stats.allTime.dev;
        if (bathroom.stats?.daily) for (const day of Object.values(bathroom.stats.daily)) delete day.dev;
        countRemoved('bathroomData', n);
        if (n > 0) await this.ctx.storage.put('bathroomData', bathroom);
      }

      const points = await this.ctx.storage.get('playfulPoints') || {};
      if (Object.prototype.hasOwnProperty.call(points, 'dev')) {
        delete points.dev;
        countRemoved('playfulPoints', 1);
        await this.ctx.storage.put('playfulPoints', points);
      }

      const stickers = await this.ctx.storage.get('stickerData') || {};
      let stickerCount = 0;
      if (Array.isArray(stickers.placements)) {
        const before = stickers.placements.length;
        stickers.placements = stickers.placements.filter(p => p.user !== 'dev');
        stickerCount += before - stickers.placements.length;
      }
      if (stickers.owned && Array.isArray(stickers.owned.dev)) {
        stickerCount += stickers.owned.dev.length;
        delete stickers.owned.dev;
      }
      countRemoved('stickerData', stickerCount);
      if (stickerCount > 0) await this.ctx.storage.put('stickerData', stickers);
      // Imported stickers dev added live under their own waSticker:*
      // keys. Only dev's own placements were removed above — a partner
      // placement of a dev-imported sticker is the partner's record
      // and stays, even though its sticker is now gone.
      if (typeof this.ctx.storage.list === 'function') {
        const imported = await this.ctx.storage.list({ prefix: 'waSticker:' });
        let deleted = 0;
        for (const [key, value] of imported) {
          if (value && value.addedBy === 'dev') { await this.ctx.storage.delete(key); deleted += 1; }
        }
        countRemoved('waSticker', deleted);
      }

      const discoveries = await this.ctx.storage.get('discoveries:dev');
      if (Array.isArray(discoveries) && discoveries.length) {
        countRemoved('discoveries:dev', discoveries.length);
        await this.ctx.storage.delete('discoveries:dev');
      }

      const truthDare = await this.ctx.storage.get('truthDareData');
      if (truthDare && typeof truthDare === 'object') {
        let n = 0;
        if (Array.isArray(truthDare.customPrompts)) {
          const devIds = new Set(truthDare.customPrompts.filter(p => p.author === 'dev').map(p => p.id));
          if (devIds.size) {
            truthDare.customPrompts = truthDare.customPrompts.filter(p => p.author !== 'dev');
            n += devIds.size;
            if (Array.isArray(truthDare.usedPrompts)) truthDare.usedPrompts = truthDare.usedPrompts.filter(id => !devIds.has(id));
          }
        }
        if (Array.isArray(truthDare.history)) {
          const before = truthDare.history.length;
          truthDare.history = truthDare.history.filter(h => h.by !== 'dev' && h.pickedBy !== 'dev' && h.addedBy !== 'dev');
          n += before - truthDare.history.length;
        }
        if (truthDare.pending && truthDare.pending.requestedBy === 'dev') { truthDare.pending = null; n += 1; }
        countRemoved('truthDareData', n);
        if (n > 0) await this.ctx.storage.put('truthDareData', truthDare);
      }

      const videos = await this.ctx.storage.get('youtubeVideos') || [];
      if (Array.isArray(videos) && videos.length) {
        const kept = videos.filter(v => v.uploader !== 'dev');
        countRemoved('youtubeVideos', videos.length - kept.length);
        if (kept.length !== videos.length) await this.ctx.storage.put('youtubeVideos', kept);
      }

      let galleryChanged = false;
      if (Array.isArray(data.photos)) {
        const before = data.photos.length;
        data.photos = data.photos.filter(p => p.uploadedBy !== 'dev');
        countRemoved('galleryData.photos', before - data.photos.length);
        galleryChanged ||= data.photos.length !== before;
      }
      if (Array.isArray(data.googlePhotos)) {
        const before = data.googlePhotos.length;
        data.googlePhotos = data.googlePhotos.filter(p => p.uploadedBy !== 'dev');
        countRemoved('galleryData.googlePhotos', before - data.googlePhotos.length);
        galleryChanged ||= data.googlePhotos.length !== before;
      }
      if (galleryChanged) await this.ctx.storage.put('galleryData', data);

      const rates = await this.ctx.storage.get('gallery-upload-rate:dev');
      if (Array.isArray(rates) && rates.length) {
        countRemoved('gallery-upload-rate:dev', rates.length);
        await this.ctx.storage.delete('gallery-upload-rate:dev');
      }

      const journal = await this.ctx.storage.get('journalData');
      if (journal && Array.isArray(journal.entries)) {
        const before = journal.entries.length;
        journal.entries = journal.entries.filter(e => e.user !== 'dev');
        countRemoved('journalData', before - journal.entries.length);
        if (journal.entries.length !== before) await this.ctx.storage.put('journalData', journal);
      }

      const tasksState = await this.ctx.storage.get('loveTasks');
      if (tasksState && Array.isArray(tasksState.tasks)) {
        const before = tasksState.tasks.length;
        tasksState.tasks = tasksState.tasks.filter(t => t.buyer !== 'dev' && t.assignee !== 'dev');
        countRemoved('loveTasks', before - tasksState.tasks.length);
        if (tasksState.tasks.length !== before) await this.ctx.storage.put('loveTasks', tasksState);
      }

      const streaks = await this.ctx.storage.get('ourWordStreaks') || {};
      if (Object.prototype.hasOwnProperty.call(streaks, 'dev')) {
        delete streaks.dev;
        countRemoved('ourWordStreaks', 1);
        await this.ctx.storage.put('ourWordStreaks', streaks);
      }

      const prefs = await this.ctx.storage.get('profilePreferences') || {};
      if (Object.prototype.hasOwnProperty.call(prefs, 'dev')) {
        delete prefs.dev;
        countRemoved('profilePreferences', 1);
        await this.ctx.storage.put('profilePreferences', prefs);
      }

      const balls = await this.ctx.storage.get('bouncyBallsState') || {};
      if (Object.prototype.hasOwnProperty.call(balls, 'dev')) {
        delete balls.dev;
        countRemoved('bouncyBallsState', 1);
        await this.ctx.storage.put('bouncyBallsState', balls);
      }

      const playful = await this.ctx.storage.get('playfulState');
      if (playful && typeof playful === 'object') {
        let n = 0;
        if (playful.tokens && Object.prototype.hasOwnProperty.call(playful.tokens, 'dev')) { delete playful.tokens.dev; n += 1; }
        if (Array.isArray(playful.finds)) {
          const before = playful.finds.length;
          playful.finds = playful.finds.filter(f => f.user !== 'dev');
          n += before - playful.finds.length;
        }
        if (playful.fidget && playful.fidget.user === 'dev') { playful.fidget = null; n += 1; }
        countRemoved('playfulState', n);
        if (n > 0) await this.ctx.storage.put('playfulState', playful);
      }

      // sharedMusic is one shared record, not per-person: it is only
      // dev's when dev set it (dev cannot join the room socket, so in
      // practice this never fires) — anything else stays untouched.
      const music = await this.ctx.storage.get('sharedMusic');
      if (music && music.user === 'dev') {
        await this.ctx.storage.delete('sharedMusic');
        countRemoved('sharedMusic', 1);
      }

      return Response.json({ ok: true, removed });
    }
    if (body.action === 'attempt-login') {
      const ip = String(body.ip || 'unknown').slice(0, 100);
      const user = String(body.user || 'unknown').slice(0, 20);
      const key = `login:${ip}:${user}`;
      const now = Date.now();
      const attempts = (await this.ctx.storage.get(key) || []).filter(time => now - time < 15 * 60 * 1000);
      if (attempts.length >= 8) return Response.json({ allowed: false });
      if (body.success === true) await this.ctx.storage.delete(key);
      else { attempts.push(now); await this.ctx.storage.put(key, attempts); }
      return Response.json({ allowed: true });
    }

    const now = Date.now();
    for (const [id, pending] of Object.entries(data.pendingUploads || {})) {
      if (now - pending.createdMs > 60 * 60 * 1000) delete data.pendingUploads[id];
    }
    if (body.action === 'begin-upload') {
      if (!body.upload || !['Chloe', 'Alex'].includes(body.upload.user) || !/^photos\/[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(body.upload.objectKey)) return Response.json({ error: 'Invalid upload reservation' }, { status: 400 });
      const rates = await this.ctx.storage.get(`gallery-upload-rate:${body.upload.user}`) || [];
      const recent = rates.filter(time => now - time < 24 * 60 * 60 * 1000);
      if (recent.length >= 25) return Response.json({ error: 'We have reached today’s photo upload limit. Try again tomorrow.' }, { status: 429 });
      const indexedBytes = [...new Map(data.photos.flatMap(photo => [[photo.objectKey, Number(photo.size) || 0], ...(photo.thumbnailObjectKey ? [[photo.thumbnailObjectKey, Number(photo.thumbnailSize) || 0]] : [])])).values()].reduce((sum, size) => sum + size, 0);
      const pendingBytes = Object.values(data.pendingUploads).reduce((sum, pending) => sum + (Number(pending.size) || 0) + (Number(pending.thumbnailSize) || 0), 0);
      const storageFloor = Math.max(indexedBytes, Number(body.bucketBytes) || 0);
      const newUploadBytes = (Number(body.upload.size) || 0) + (Number(body.upload.thumbnailSize) || 0);
      if (storageFloor + pendingBytes + newUploadBytes > 10_000_000_000) return Response.json({ error: 'This upload would take our bucket over the 10 GB free storage allowance. Remove files in Backblaze or wait for the monthly allowance to reset.' }, { status: 413 });
      data.pendingUploads[body.upload.id] = { ...body.upload, createdMs: now };
      await this.ctx.storage.put('galleryData', data);
      recent.push(now);
      await this.ctx.storage.put(`gallery-upload-rate:${body.upload.user}`, recent);
      const reservedBytes = Object.values(data.pendingUploads).reduce((sum, pending) => sum + (Number(pending.size) || 0) + (Number(pending.thumbnailSize) || 0), 0);
      return Response.json({ ok: true, reservedBytes });
    }
    if (body.action === 'complete-upload') {
      const pending = data.pendingUploads?.[body.uploadId];
      if (!pending || pending.user !== body.user) return Response.json({ error: 'Upload reservation not found.' }, { status: 404 });
      const existing = data.photos.find(photo => photo.id === body.photo?.id);
      if (!body.photo || body.photo.objectKey !== pending.objectKey || body.photo.size !== pending.size || body.photo.thumbnailObjectKey !== pending.thumbnailObjectKey || body.photo.thumbnailSize !== pending.thumbnailSize) return Response.json({ error: 'Upload details did not match the reservation.' }, { status: 400 });
      if (!existing && data.photos.length >= 1000) return Response.json({ error: 'The gallery index is full. Please contact support.' }, { status: 413 });
      if (!existing) data.photos.push({ ...body.photo, albums: [...new Set(pending.albums)], uploadedBy: pending.user, uploadedAt: pending.uploadedAt });
      delete data.pendingUploads[body.uploadId];
      await this.ctx.storage.put('galleryData', data);
      return Response.json({ ok: true, photo: existing || data.photos[data.photos.length - 1] });
    }
    if (body.action === 'register-google-photo') {
      const photo = body.photo || {};
      if (photo.provider !== 'google-photos' || !/^[A-Za-z0-9_-]{1,200}$/.test(String(photo.mediaItemId || '')) || !/^[a-f0-9-]{36}$/.test(String(photo.id || '')) || !isActor(photo.uploadedBy) || !Number.isSafeInteger(photo.size) || photo.size < 1 || !Array.isArray(photo.albums) || !photo.albums.length || photo.albums.length > 20 || photo.albums.some(album => typeof album !== 'string' || !album.trim() || album.length > 80 || /[\\/\u0000-\u001f]/.test(album))) return Response.json({ error: 'Invalid Google Photos record.' }, { status: 400 });
      data.googlePhotos ||= [];
      const existing = data.googlePhotos.find(item => item.mediaItemId === photo.mediaItemId);
      if (!existing && data.photos.length + data.googlePhotos.length >= 1000) return Response.json({ error: 'Our gallery index is full.' }, { status: 413 });
      if (!existing) data.googlePhotos.push({ ...photo, albums: [...new Set(photo.albums.map(album => album.trim()))] });
      await this.ctx.storage.put('galleryData', data);
      return Response.json({ ok: true, photo: existing || data.googlePhotos[data.googlePhotos.length - 1] });
    }
    if (body.action === 'cancel-upload') {
      const pending = data.pendingUploads?.[body.uploadId];
      if (pending && pending.user !== body.user) return Response.json({ error: 'Upload reservation not found.' }, { status: 404 });
      if (pending) { delete data.pendingUploads[body.uploadId]; await this.ctx.storage.put('galleryData', data); }
      return Response.json({ ok: true, canceled: Boolean(pending), pending });
    }
    if (body.action === 'copy-to-album') {
      const photo = [...data.photos, ...(data.googlePhotos || [])].find(item => item.id === body.photoId);
      if (!photo || typeof body.album !== 'string' || !body.album.trim() || body.album.length > 80) return Response.json({ error: 'Photo or album not found.' }, { status: 404 });
      if (!(photo.albums || []).includes(body.album.trim()) && [...new Set([...data.photos, ...(data.googlePhotos || [])].flatMap(item => item.albums || []))].length >= 100) return Response.json({ error: 'The gallery already has 100 albums.' }, { status: 413 });
      photo.albums = [...new Set([...(photo.albums || []), body.album.trim()])];
      await this.ctx.storage.put('galleryData', data);
      return Response.json({ ok: true });
    }
    if (body.action === 'seed-migration') {
      if (!Array.isArray(body.photos) || body.photos.length > 1000) return Response.json({ error: 'Invalid migration manifest.' }, { status: 400 });
      if (body.photos.some(photo => !photo || !/^legacy-[a-f0-9]{64}$/.test(photo.id) || !/^photos\/legacy\/[a-f0-9]{64}$/.test(photo.objectKey) || !/^photos\/thumbnails\/[a-f0-9]{64}\.webp$/.test(photo.thumbnailObjectKey) || !Number.isSafeInteger(photo.size) || !Number.isSafeInteger(photo.thumbnailSize) || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(photo.contentType) || !['Chloe', 'Alex', 'Unknown'].includes(photo.uploadedBy) || typeof photo.album !== 'string' || photo.album.length > 80 || typeof photo.name !== 'string' || photo.name.length > 160 || typeof photo.uploadedAt !== 'string' || typeof photo.sha256 !== 'string' || typeof photo.thumbnailSha256 !== 'string')) return Response.json({ error: 'Invalid migration manifest.' }, { status: 400 });
      const known = new Set(data.photos.map(photo => photo.id));
      if (data.photos.length + new Set(body.photos.map(photo => photo.id).filter(id => !known.has(id))).size > 1000) return Response.json({ error: 'The gallery index cannot store this migration batch.' }, { status: 413 });
      let added = 0;
      for (const photo of body.photos) {
        if (known.has(photo.id)) continue;
        data.photos.push({ ...photo, albums: [photo.album] });
        known.add(photo.id);
        added++;
      }
      await this.ctx.storage.put('galleryData', data);
      return Response.json({ ok: true, added, total: data.photos.length });
    }
    return Response.json({ error: 'Unknown gallery metadata action.' }, { status: 400 });
  }


  async getQuestionData() {
    return await this.ctx.storage.get('questionData') || { schedule: null, questions: [], sessions: {}, responses: {} };
  }

  async getBathroomData() {
    const bathroom = await this.ctx.storage.get('bathroomData') || { status: {}, events: [] };
    bathroom.status ||= {};
    bathroom.events ||= [];
    if (!bathroom.stats?.daily || !bathroom.stats?.allTime) {
      const allTime = { Chloe: 0, Alex: 0 };
      const daily = {};
      const seen = new Set();
      for (const event of bathroom.events) {
        if (event.action !== 'start' || !isActor(event.user)) continue;
        if (event.addedLater) {
          const signature = `${event.user}:${event.action}:${Math.floor(Date.parse(event.at) / 60_000)}`;
          if (seen.has(signature)) continue;
          seen.add(signature);
        }
        const day = bathroomDayKey(event.at);
        allTime[event.user]++;
        daily[day] ||= { Chloe: 0, Alex: 0 };
        daily[day][event.user]++;
      }
      bathroom.stats = { allTime, daily, baselineLimited: bathroom.events.length >= 250 };
      await this.ctx.storage.put('bathroomData', bathroom);
    }
    bathroom.stats.allTime.Chloe ||= 0;
    bathroom.stats.allTime.Alex ||= 0;
    bathroom.stats.allTime.Chloe = Number(bathroom.stats.allTime.Chloe) || 0;
    bathroom.stats.allTime.Alex = Number(bathroom.stats.allTime.Alex) || 0;
    return bathroom;
  }

  recordBathroomEvent(bathroom, event) {
    bathroom.events.push(event);
    bathroom.events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    bathroom.events = bathroom.events.slice(0, 5000);
    if (event.action === 'start') {
      bathroom.stats.allTime[event.user] = (Number(bathroom.stats.allTime[event.user]) || 0) + 1;
      const day = bathroomDayKey(event.at);
      bathroom.stats.daily[day] ||= { Chloe: 0, Alex: 0 };
      bathroom.stats.daily[day][event.user] = (Number(bathroom.stats.daily[day][event.user]) || 0) + 1;
    }
  }

  async getFourInARowData() {
    const state = await this.ctx.storage.get('fourInARow');
    if (state && Array.isArray(state.board) && state.board.length === FOUR_ROWS && Array.isArray(state.board[0])) {
      state.wins ||= { Alex: 0, Chloe: 0 };
      state.colours ||= { Alex: '#2a78a8', Chloe: '#e56b9d' };
      state.winningCells ||= [];
      return state;
    }
    const fresh = fourFreshGame('Alex');
    await this.ctx.storage.put('fourInARow', fresh);
    return fresh;
  }

  async broadcastFourInARow(state) {
    const message = JSON.stringify({ type: 'four-in-a-row', state });
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment && attachment.sessionDate === FOUR_SESSION) {
        try { socket.send(message); } catch { /* closed socket */ }
      }
    }
  }

  async getOurWordData() {
    const today = bathroomDayKey(new Date());
    let data = await this.ctx.storage.get('ourWord');
    if (!data || data.date !== today) {
      data = {
        date: today,
        players: { Alex: ourWordEmptyPlayer(), Chloe: ourWordEmptyPlayer() }
      };
      await this.ctx.storage.put('ourWord', data);
    }
    const streaks = await this.ctx.storage.get('ourWordStreaks') || {};
    return {
      date: data.date,
      players: data.players,
      streaks: {
        Alex: { ...ourWordEmptyStreak(), ...(streaks.Alex || {}) },
        Chloe: { ...ourWordEmptyStreak(), ...(streaks.Chloe || {}) }
      }
    };
  }

  async broadcastOurWord(data) {
    const message = JSON.stringify({ type: 'our-word', ...data });
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment && attachment.sessionDate === WORD_SESSION) {
        try { socket.send(message); } catch { /* closed socket */ }
      }
    }
  }

  async getTwoTruthsData() {
    const stored = await this.ctx.storage.get('twoTruths');
    return twoTruthsNormalizeState(stored);
  }

  async getTwoTruthsView(user) {
    const state = await this.getTwoTruthsData();
    const online = (await this.getState(TWO_TRUTHS_SESSION)).online;
    return { ...twoTruthsPublicState(state, user), online };
  }

  async broadcastTwoTruths(state) {
    // Each socket gets its own public view: the lie is hidden from
    // the guesser but visible to the author, so one shared message
    // cannot carry the answer.
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment && attachment.sessionDate === TWO_TRUTHS_SESSION) {
        const view = twoTruthsPublicState(state, attachment.user);
        try { socket.send(JSON.stringify({ type: 'two-truths', state: view })); } catch { /* closed socket */ }
      }
    }
  }

  async getTruthDareData() {
    return await this.ctx.storage.get('truthDareData') || {
      rules: { maxDaresInRow: 3, dareAfterTruths: 5 },
      customPrompts: [], usedPrompts: [], history: [], current: null, pending: null,
      stats: { lastType: '', dareStreak: 0, truthsSinceDare: 0 }
    };
  }

  async getTruthDareView(user, storedData = null) {
    const data = storedData || await this.getTruthDareData();
    const online = (await this.getState('2000-01-02')).online;
    const bothOnline = online.includes('Chloe') && online.includes('Alex');
    return {
      ...data,
      customPrompts: data.customPrompts.filter(item => item.author === user),
      current: bothOnline ? data.current || null : null,
      pending: data.pending || null
    };
  }

  getTruthDarePool(data, chooser, target, type, mode) {
    const modes = mode === 'both' ? ['text', 'call'] : [mode];
    const presets = modes.flatMap(promptMode => TRUTH_DARE_PROMPTS[promptMode][type].map((prompt, index) => ({
      id: `preset-${promptMode}-${type}-${index}`, prompt, type, mode: promptMode, preset: true
    })));
    const custom = data.customPrompts.filter(item => item.author === chooser && (item.assignedTo === target || (!item.assignedTo && item.author !== target)) && item.type === type && (mode === 'both' || item.mode === 'both' || item.mode === mode));
    return [...custom, ...presets];
  }

  async getPreferences(user) {
    const preferences = await this.ctx.storage.get('profilePreferences') || {};
    const stored = { ...(preferences[user] || {}) };
    delete stored.darkMode; // Dark mode was removed; never hand the old flag back.
    return {
      theme: 'blue', accent: '#347fa3',
      reminderLeadDays: 1, reminderTime: '09:00', textSize: 'normal',
      reducedMotion: false, compactLayout: false, showReactions: true, // Only consumed by the Android Profile screen (reaction button toggle); kept for API compatibility.
      showPresence: true,
      homeLayout: 'calm', playfulExtras: true,
      ...stored, birthdayReminders: true
    };
  }

  async getPlayfulState() {
    const state = await this.ctx.storage.get('playfulState') || {};
    return {
      tokens: { Chloe: 0, Alex: 0, ...(state.tokens || {}) },
      finds: Array.isArray(state.finds) ? state.finds : [],
      fidget: state.fidget && typeof state.fidget === 'object' ? { x: Number(state.fidget.x) || 0, y: Number(state.fidget.y) || 0, size: Number(state.fidget.size) || 1 } : null
    };
  }
  async getMoodData() {
    const all = await this.ctx.storage.get('moodData') || {};
    const result = {};
    for (const u of ACTORS) {
      result[u] = (all && all[u] && typeof all[u] === 'object') ? all[u] : {};
    }
    return { moods: result };
  }
  async getStickerData(user) {
    const all = await this.ctx.storage.get('stickerData') || {};
    const owned = (all.owned && all.owned[user]) || [];
    const placements = Array.isArray(all.placements) ? all.placements : [];
    // Imported WhatsApp stickers live under waSticker:* keys (shared library).
    const stickerEntries = await this.ctx.storage.list({ prefix: 'waSticker:' });
    const stickers = [];
    for (const [key, value] of stickerEntries) {
      if (value && value.id && value.dataUrl) stickers.push(value);
    }
    stickers.sort((a, b) => String(a.addedAt || '').localeCompare(String(b.addedAt || '')));
    return { owned, stickers, placements };
  }


  async getJournalData() {
    const journal = await this.ctx.storage.get('journalData') || {};
    return { entries: Array.isArray(journal.entries) ? journal.entries : [] };
  }

  async getPlayfulPoints(user) {
    const all = await this.ctx.storage.get('playfulPoints') || {};
    return Math.max(0, Number(all[user]) || 0);
  }

  async savePlayfulPoints(user, points) {
    const all = await this.ctx.storage.get('playfulPoints') || {};
    all[user] = Math.max(0, Number(points) || 0);
    await this.ctx.storage.put('playfulPoints', all);
  }


  async getBouncyBallsState(user) {
    const all = await this.ctx.storage.get('bouncyBallsState') || {};
    const s = all[user] || {};
    const shopIds = ['trails', 'theme-sunset', 'theme-ocean', 'gravity-moon', 'shape-star', 'shape-heart'];
    return {
      tokens: Math.max(0, Number(s.tokens) || 0),
      // Spawning balls is free — there is no upgradeCost any more.
      // spawnBatch is a free setting (1–12 balls per spawn tick).
      spawnBatch: Math.max(1, Math.min(12, Number(s.spawnBatch) || 3)),
      collected: Math.max(0, Number(s.collected) || 0),
      wave: Math.max(1, Number(s.wave) || 1),
      waveRemaining: normalizeWave(s.waveRemaining),
      pile: Array.isArray(s.pile) ? s.pile.slice(0, 80) : [],
      theme: ['classic', 'sunset', 'ocean'].includes(s.theme) ? s.theme : 'classic',
      trails: s.trails === true,
      gravity: ['earth', 'moon'].includes(s.gravity) ? s.gravity : 'earth',
      shape: ['round', 'star', 'heart'].includes(s.shape) ? s.shape : 'round',
      unlocks: Array.isArray(s.unlocks) ? s.unlocks.filter(id => shopIds.includes(id)) : []
    };
  }

  async saveBouncyBallsState(user, state) {
    const all = await this.ctx.storage.get('bouncyBallsState') || {};
    const shopIds = ['trails', 'theme-sunset', 'theme-ocean', 'gravity-moon', 'shape-star', 'shape-heart'];
    all[user] = {
      tokens: Math.max(0, Number(state.tokens) || 0),
      // Spawning balls is free — there is no upgradeCost any more.
      // spawnBatch is a free setting (1–12 balls per spawn tick).
      spawnBatch: Math.max(1, Math.min(12, Number(state.spawnBatch) || 3)),
      collected: Math.max(0, Number(state.collected) || 0),
      wave: Math.max(1, Number(state.wave) || 1),
      waveRemaining: normalizeWave(state.waveRemaining),
      pile: Array.isArray(state.pile) ? state.pile.slice(0, 80) : [],
      theme: ['classic', 'sunset', 'ocean'].includes(state.theme) ? state.theme : 'classic',
      trails: state.trails === true,
      gravity: ['earth', 'moon'].includes(state.gravity) ? state.gravity : 'earth',
      shape: ['round', 'star', 'heart'].includes(state.shape) ? state.shape : 'round',
      unlocks: Array.isArray(state.unlocks) ? state.unlocks.filter(id => shopIds.includes(id)) : []
    };
    await this.ctx.storage.put('bouncyBallsState', all);
  }

  // Secrets puzzle progress: which discovery ids this user has found.
  // (The secrets page calls GET view=discoveries and POST action=discover;
  // both were missing, so progress was never actually saved server-side.)
  async getDiscoveryData(user) {
    const found = (await this.ctx.storage.get('discoveries:' + user)) || [];
    return { found: Array.isArray(found) ? found : [] };
  }

  async getLoveTasks() {
    const state = await this.ctx.storage.get('loveTasks') || {};
    return { tasks: Array.isArray(state.tasks) ? state.tasks : [] };
  }

  async mutateQuestions(request) {
    try {
      const body = await request.json();
      if (body.action === 'truth-dare') return await this.mutateTruthDare(body);
      if (body.action === 'preferences') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const allowedThemes = ['blue', 'midnight', 'lavender', 'sage', 'sunset'];
        const theme = allowedThemes.includes(body.preferences?.theme) ? body.preferences.theme : '';
        const accent = /^#[0-9a-fA-F]{6}$/.test(String(body.preferences?.accent || '')) ? body.preferences.accent : '';
        const reminderLeadDays = Number(body.preferences?.reminderLeadDays);
        const reminderTime = String(body.preferences?.reminderTime || '');
        const textSize = ['normal', 'large'].includes(body.preferences?.textSize) ? body.preferences.textSize : '';
        const homeLayout = ['calm', 'doors', 'dyslexia-a', 'dyslexia-b', 'dyslexia-c', 'dyslexia-d', 'dyslexia-e'].includes(body.preferences?.homeLayout) ? body.preferences.homeLayout : 'calm';
        const playfulExtras = body.preferences?.playfulExtras !== false;
        if (!theme || !accent || ![0, 1, 3, 7, 14].includes(reminderLeadDays) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime) || !textSize) return Response.json({ error: 'Choose a valid theme, accent, text size, and reminder time.' }, { status: 400 });
        const all = await this.ctx.storage.get('profilePreferences') || {};
        all[user] = {
          theme, accent, birthdayReminders: true, reminderLeadDays, reminderTime, textSize, homeLayout, playfulExtras,
          reducedMotion: Boolean(body.preferences?.reducedMotion), compactLayout: Boolean(body.preferences?.compactLayout),
          showReactions: body.preferences?.showReactions !== false, showPresence: body.preferences?.showPresence !== false
        };
        await this.ctx.storage.put('profilePreferences', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true, preferences: all[user] });
      }
      if (body.action === 'journal-save') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const entry = body.entry || {};
        const title = String(entry.title || '').slice(0, 120);
        const bodyText = String(entry.body || '').slice(0, 5000);
        const mood = String(entry.mood || '').slice(0, 4);
        const tags = Array.isArray(entry.tags) ? entry.tags.map(t => String(t).slice(0, 30)).slice(0, 10) : [];
        const photo = typeof entry.photo === 'string' ? entry.photo.slice(0, 500) : '';
        const date = String(entry.date || new Date().toISOString());
        const journal = await this.getJournalData();
        const newEntry = { id: crypto.randomUUID(), user, title, body: bodyText, mood, tags, photo, date, createdAt: new Date().toISOString() };
        journal.entries.unshift(newEntry);
        if (journal.entries.length > 500) journal.entries = journal.entries.slice(0, 500);
        await this.ctx.storage.put('journalData', journal);
        await this.broadcastRefresh();
        return Response.json({ ok: true, entries: journal.entries });
      }
      if (body.action === 'journal-delete') {
        const user = body.user;
        const id = String(body.id || '');
        if (!isActor(user) || !id) return Response.json({ error: 'Choose a valid entry' }, { status: 400 });
        const journal = await this.getJournalData();
        journal.entries = journal.entries.filter(e => !(e.id === id && e.user === user));
        await this.ctx.storage.put('journalData', journal);
        await this.broadcastRefresh();
        return Response.json({ ok: true, entries: journal.entries });
      }
      if (body.action === 'sticker-place') {
        const user = body.user;
        const placement = body.placement || {};
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const all = await this.ctx.storage.get('stickerData') || {};
        if (!all.placements) all.placements = [];
        const placementId = crypto.randomUUID();
        all.placements.push({ id: placementId, user, stickerId: String(placement.stickerId || placement.id || '').slice(0, 60), kind: placement.kind === 'image' ? 'image' : 'emoji', page: String(placement.page || 'stickers').slice(0, 60), size: Math.max(0.4, Math.min(4, Number(placement.size) || 1)), x: Number(placement.x) || 0, y: Number(placement.y) || 0, at: new Date().toISOString() });
        if (all.placements.length > 500) all.placements = all.placements.slice(-500);
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true, placementId });
      }
      if (body.action === 'sticker-unlock') {
        const user = body.user;
        const stickerId = String(body.stickerId || '').slice(0, 30);
        if (!isActor(user) || !stickerId) return Response.json({ error: 'Choose a valid sticker' }, { status: 400 });
        const all = await this.ctx.storage.get('stickerData') || {};
        if (!all.owned) all.owned = {};
        if (!all.owned[user]) all.owned[user] = [];
        if (!all.owned[user].includes(stickerId)) all.owned[user].push(stickerId);
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true, owned: all.owned[user] });
      }
      if (body.action === 'sticker-import') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const name = String(body.name || 'Sticker').slice(0, 40).trim() || 'Sticker';
        const dataUrl = String(body.dataUrl || '');
        if (!/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
          return Response.json({ error: 'Import a valid image file.' }, { status: 400 });
        }
        if (dataUrl.length > 350000) {
          return Response.json({ error: 'That sticker is too large. Please use a smaller image.' }, { status: 413 });
        }
        const existing = await this.ctx.storage.list({ prefix: 'waSticker:' });
        if (existing.size >= 80) return Response.json({ error: 'Sticker library is full.' }, { status: 413 });
        const id = crypto.randomUUID();
        const sticker = { id, name, dataUrl, addedBy: user, addedAt: new Date().toISOString() };
        await this.ctx.storage.put(`waSticker:${id}`, sticker);
        await this.broadcastRefresh();
        return Response.json({ ok: true, sticker });
      }
      if (body.action === 'sticker-delete') {
        const user = body.user;
        const stickerId = String(body.stickerId || '');
        if (!isActor(user) || !stickerId) return Response.json({ error: 'Choose a valid sticker' }, { status: 400 });
        if (user === 'dev') {
          // Dev may only delete stickers dev imported — never the couple's.
          const sticker = await this.ctx.storage.get(`waSticker:${stickerId}`);
          if (sticker && sticker.addedBy !== 'dev') return Response.json({ error: 'You can only delete stickers you added.' }, { status: 403 });
        }
        await this.ctx.storage.delete(`waSticker:${stickerId}`);
        const all = await this.ctx.storage.get('stickerData') || {};
        if (Array.isArray(all.placements)) {
          // Dev's delete only clears dev's own placements of the sticker;
          // a partner placement of a dev sticker is the partner's record.
          all.placements = user === 'dev'
            ? all.placements.filter(p => !(p.stickerId === stickerId && p.kind === 'image' && p.user === 'dev'))
            : all.placements.filter(p => p.stickerId !== stickerId || p.kind !== 'image');
        }
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true });
      }
      if (body.action === 'sticker-remove') {
        const user = body.user;
        const placementId = String(body.placementId || '');
        if (!isActor(user) || !placementId) return Response.json({ error: 'Choose a valid placement' }, { status: 400 });
        const all = await this.ctx.storage.get('stickerData') || {};
        if (Array.isArray(all.placements)) {
          if (user === 'dev') {
            const placement = all.placements.find(p => p.id === placementId);
            if (placement && placement.user !== 'dev') return Response.json({ error: 'You can only remove your own stickers.' }, { status: 403 });
          }
          all.placements = all.placements.filter(p => p.id !== placementId);
        }
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true });
      }
      if (body.action === 'sticker-move') {
        const user = body.user;
        const placementId = String(body.placementId || '');
        if (!isActor(user) || !placementId) return Response.json({ error: 'Choose a valid placement' }, { status: 400 });
        const all = await this.ctx.storage.get('stickerData') || {};
        if (Array.isArray(all.placements)) {
          const p = all.placements.find(item => item.id === placementId);
          if (user === 'dev' && p && p.user !== 'dev') return Response.json({ error: 'You can only move your own stickers.' }, { status: 403 });
          if (p) { const toCoord = v => (v === null || v === undefined || v === '' || typeof v === 'boolean') ? NaN : Number(v); const newX = toCoord(body.x); if (Number.isFinite(newX)) p.x = newX; const newY = toCoord(body.y); if (Number.isFinite(newY)) p.y = newY; if (body.size !== undefined) p.size = Math.max(0.4, Math.min(4, Number(body.size) || p.size || 1)); p.movedAt = new Date().toISOString(); }
        }
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true });
      }
      if (body.action === 'sticker-clear-page') {
        const user = body.user;
        const page = String(body.page || '').slice(0, 60);
        if (!isActor(user) || !page) return Response.json({ error: 'Choose a valid page.' }, { status: 400 });
        const all = await this.ctx.storage.get('stickerData') || {};
        // Dev clears only dev's own placements on the page — never the couple's.
        if (Array.isArray(all.placements)) all.placements = user === 'dev'
          ? all.placements.filter(p => (p.page || 'stickers') !== page || p.user !== 'dev')
          : all.placements.filter(p => (p.page || 'stickers') !== page);
        await this.ctx.storage.put('stickerData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true });
      }
      if (body.action === 'discover') {
        const user = body.user;
        const id = String(body.id || '').slice(0, 30);
        if (!isActor(user) || !id) return Response.json({ error: 'Choose a valid discovery.' }, { status: 400 });
        const key = 'discoveries:' + user;
        const found = (await this.ctx.storage.get(key)) || [];
        if (Array.isArray(found) && !found.includes(id)) {
          found.push(id);
          await this.ctx.storage.put(key, found.slice(0, 100));
        }
        await this.broadcastRefresh();
        return Response.json({ ok: true, found: Array.isArray(found) ? found : [] });
      }
      if (body.action === 'mood') {
        const user = body.user;
        const date = String(body.date || '').slice(0, 10);
        const mood = String(body.mood || '').slice(0, 8);
        const intensity = Math.max(1, Math.min(5, Number(body.intensity) || 3));
        const note = String(body.note || '').slice(0, 300);
        const clientId = String(body.clientId || '').slice(0, 64);
        if (!isActor(user) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !mood) return Response.json({ error: 'Choose a valid date and mood.' }, { status: 400 });
        const all = await this.ctx.storage.get('moodData') || {};
        if (!all[user]) all[user] = {};
        if (!Array.isArray(all[user][date])) {
          // migrate single object -> array
          if (all[user][date] && typeof all[user][date] === 'object') all[user][date] = [all[user][date]];
          else all[user][date] = [];
        }
        // Idempotency: a save whose reply was lost (timeout, then retry or
        // offline-queue replay) arrives again with the same clientId. The
        // first save already landed, so answer ok without adding a duplicate.
        if (clientId && all[user][date].some(e => e && e.clientId === clientId)) {
          return Response.json({ ok: true, deduped: true, entries: all, moods: all[user] });
        }
        all[user][date].push({ id: crypto.randomUUID(), mood, intensity, note, time: new Date().toISOString(), ...(clientId ? { clientId } : {}) });
        if (all[user][date].length > 20) all[user][date] = all[user][date].slice(-20);
        await this.ctx.storage.put('moodData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true, entries: all, moods: all[user] });
      }
      if (body.action === 'mood-delete') {
        const user = body.user;
        const date = String(body.date || '').slice(0, 10);
        const id = String(body.id || '');
        if (!isActor(user) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !id) return Response.json({ error: 'Choose a valid entry.' }, { status: 400 });
        const all = await this.ctx.storage.get('moodData') || {};
        if (all[user] && Array.isArray(all[user][date])) {
          all[user][date] = all[user][date].filter(e => e.id !== id);
          if (all[user][date].length === 0) delete all[user][date];
        }
        await this.ctx.storage.put('moodData', all);
        await this.broadcastRefresh();
        return Response.json({ ok: true, entries: all, moods: (all[user] || {}) });
      }
      if (body.action === 'playful-find') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const state = await this.getPlayfulState();
        const rare = Boolean(body.rare);
        const amount = rare ? 3 : 1;
        state.tokens[user] = (state.tokens[user] || 0) + amount;
        state.finds.push({ user, emoji: String(body.emoji || ''), rare, at: new Date().toISOString() });
        if (state.finds.length > 500) state.finds = state.finds.slice(-500);
        await this.ctx.storage.put('playfulState', state);
        await this.broadcastRefresh();
        return Response.json({ ok: true, state });
      }
      if (body.action === 'playful-fidget') {
        const user = body.user;
        // The fidget is one shared widget, not a per-person record, so
        // dev cannot move the couple's fidget — partners only.
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const state = await this.getPlayfulState();
        state.fidget = { x: Number(body.x) || 0, y: Number(body.y) || 0, size: Math.max(0.5, Math.min(4, Number(body.size) || 1)), user, at: new Date().toISOString() };
        await this.ctx.storage.put('playfulState', state);
        await this.broadcastRefresh();
        return Response.json({ ok: true, fidget: state.fidget });
      }
      if (body.action === 'playful-spend') {
        const user = body.user;
        const amount = Number(body.amount);
        if (!isActor(user) || ![1, 2, 3, 5, 10].includes(amount)) return Response.json({ error: 'Choose a valid spend' }, { status: 400 });
        const state = await this.getPlayfulState();
        if ((state.tokens[user] || 0) < amount) return Response.json({ error: 'Not enough tokens' }, { status: 400 });
        state.tokens[user] -= amount;
        await this.ctx.storage.put('playfulState', state);
        await this.broadcastRefresh();
        return Response.json({ ok: true, state });
      }
      if (body.action === 'playful-award') {
        const user = body.user;
        const amount = Number(body.amount);
        if (!isActor(user) || !Number.isFinite(amount) || amount < 1 || amount > 50) return Response.json({ error: 'Choose a valid award' }, { status: 400 });
        const state = await this.getPlayfulState();
        state.tokens[user] = (state.tokens[user] || 0) + Math.floor(amount);
        await this.ctx.storage.put('playfulState', state);
        await this.broadcastRefresh();
        return Response.json({ ok: true, state });
      }
      if (body.action === 'playful-points') {
        const user = body.user;
        const points = Number(body.points);
        if (!isActor(user) || !Number.isFinite(points) || points < 0) return Response.json({ error: 'Choose a valid points value' }, { status: 400 });
        await this.savePlayfulPoints(user, points);
        return Response.json({ ok: true, points: await this.getPlayfulPoints(user) });
      }
      if (body.action === 'bouncy-balls') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const incoming = body.state && typeof body.state === 'object' ? body.state : {};
        await this.saveBouncyBallsState(user, incoming);
        return Response.json({ ok: true, state: await this.getBouncyBallsState(user) });
      }

      if (body.action === 'love-buy') {
  const user = body.user;

  if (!isActor(user)) {
    return Response.json(
      { error: 'Choose a valid account' },
      { status: 400 }
    );
  }

  const item = String(body.item || '').trim();
  const cost = Number(body.cost);

  if (!item || !Number.isFinite(cost) || cost < 1 || cost > 1000) {
    return Response.json(
      { error: 'Choose a valid item' },
      { status: 400 }
    );
  }

  // Validate date properly.
  const dueDate = String(body.dueDate || '').trim();

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);

  if (!match) {
    return Response.json(
      { error: 'Choose a valid date', received: dueDate },
      { status: 400 }
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const parsedDate = new Date(Date.UTC(year, month - 1, day));

  if (
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return Response.json(
      { error: 'Choose a valid calendar date', received: dueDate },
      { status: 400 }
    );
  }

  // Check token balance.
  const state = await this.getPlayfulState();

  if ((state.tokens[user] || 0) < cost) {
    return Response.json(
      { error: 'Not enough tokens' },
      { status: 400 }
    );
  }

  // Deduct tokens.
  state.tokens[user] -= cost;
  await this.ctx.storage.put('playfulState', state);

  // Create promise.
  // Dev buys for themself — never assign a test task to Alex or Chloe.
  const assignee = user === 'dev' ? 'dev' : user === 'Chloe' ? 'Alex' : 'Chloe';

  const tasksState = await this.getLoveTasks();

  const task = {
    id: crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now()),

    item,
    buyer: user,
    assignee,
    dueDate,
    dueTime: String(body.dueTime || '').trim(),
    note: String(body.note || '').trim(),
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  tasksState.tasks.push(task);

  await this.ctx.storage.put('loveTasks', tasksState);
  await this.broadcastRefresh();

  return Response.json({
    ok: true,
    task,
    state
  });
}
      if (body.action === 'love-complete') {
        const user = body.user;
        const id = String(body.id || '');
        if (!isActor(user)) return Response.json({ error: 'Choose a valid account' }, { status: 400 });
        const tasksState = await this.getLoveTasks();
        const task = tasksState.tasks.find(t => t.id === id);
        if (!task) return Response.json({ error: 'Task not found' }, { status: 404 });
        if (task.assignee !== user) return Response.json({ error: 'Only the assigned person can complete this' }, { status: 403 });
        task.status = 'done';
        task.completedAt = new Date().toISOString();
        await this.ctx.storage.put('loveTasks', tasksState);
        await this.broadcastRefresh();
        return Response.json({ ok: true, task });
      }

      const data = await this.getQuestionData();
      if (body.action === 'bathroom') {
        const user = body.user;
        if (!isActor(user)) return Response.json({ error: 'Choose our own profile to save a check-in' }, { status: 403 });
        const bathroom = await this.getBathroomData();
        const active = Boolean(body.active);
        const previous = bathroom.status[user] || { active: false };
        const openHistory = bathroomHasOpenBreak(bathroom.events, user);
        const shouldRecordReturn = !active && !previous.active && openHistory;
        if (Boolean(previous.active) !== active || shouldRecordReturn) {
          const at = new Date().toISOString();
          const newEvent = { id: crypto.randomUUID(), user, action: active ? 'start' : 'return', at };
          bathroom.status[user] = active ? { active: true, startedAt: at } : { active: false, startedAt: null, returnedAt: at };
          this.recordBathroomEvent(bathroom, newEvent);
          await this.ctx.storage.put('bathroomData', bathroom);
          await this.broadcastBathroom(bathroom, newEvent);
          return Response.json({ ok: true, bathroom: { status: bathroom.status, stats: bathroom.stats }, event: newEvent });
        }
        return Response.json({ ok: true, bathroom: { status: bathroom.status, stats: bathroom.stats } });
      } else if (body.action === 'bathroom-history-session') {
        const user = body.user;
        const startAt = new Date(body.startAt || '');
        const returnAt = body.returnAt ? new Date(body.returnAt) : null;
        const lowerBound = Date.now() - 10 * 365 * 24 * 60 * 60 * 1000;
        if (!isActor(user) || Number.isNaN(startAt.getTime()) || startAt.getTime() > Date.now() + 5 * 60 * 1000 || startAt.getTime() < lowerBound || (returnAt && (Number.isNaN(returnAt.getTime()) || returnAt.getTime() <= startAt.getTime() || returnAt.getTime() > Date.now() + 5 * 60 * 1000 || returnAt.getTime() < lowerBound))) {
          return Response.json({ error: 'Choose a valid time for when we left and, if known, when we got back.' }, { status: 400 });
        }
        const bathroom = await this.getBathroomData();
        const duplicateAt = (action, time) => bathroom.events.some(event => event.user === user && event.action === action && Math.floor(Date.parse(event.at) / 60_000) === Math.floor(time.getTime() / 60_000));
        if (duplicateAt('start', startAt) || (returnAt && duplicateAt('return', returnAt))) return Response.json({ ok: true, duplicate: true, bathroom: { status: bathroom.status, stats: bathroom.stats } });
        const newEvents = [];
        const startEvent = { id: crypto.randomUUID(), user, action: 'start', at: startAt.toISOString(), ...(bathroomAddedLater(startAt) ? { addedLater: true } : {}) };
        this.recordBathroomEvent(bathroom, startEvent);
        newEvents.push(startEvent);
        if (returnAt) {
          const returnEvent = { id: crypto.randomUUID(), user, action: 'return', at: returnAt.toISOString(), ...(bathroomAddedLater(returnAt) ? { addedLater: true } : {}) };
          this.recordBathroomEvent(bathroom, returnEvent);
          newEvents.push(returnEvent);
        }
        await this.ctx.storage.put('bathroomData', bathroom);
        await this.broadcastBathroom(bathroom, newEvents.length === 1 ? newEvents[0] : newEvents);
        return Response.json({ ok: true, bathroom: { status: bathroom.status, stats: bathroom.stats }, events: newEvents });
      } else if (body.action === 'bathroom-edit-session') {
        // Fix the times of one break already in our history (we tapped
        // at the wrong time, or typed it wrong when adding it later).
        // Only the person whose break it is can change it. A break
        // with no start (or no return) only sends the time it has.
        const user = body.user;
        const hasStart = Boolean(body.startEventId);
        const hasEnd = Boolean(body.endEventId);
        const startAt = hasStart ? new Date(body.startAt || '') : null;
        const returnAt = hasEnd && body.returnAt ? new Date(body.returnAt) : null;
        const lowerBound = Date.now() - 10 * 365 * 24 * 60 * 60 * 1000;
        const badTime = time => !time || Number.isNaN(time.getTime()) || time.getTime() > Date.now() + 5 * 60 * 1000 || time.getTime() < lowerBound;
        if (!isActor(user) || (hasStart && badTime(startAt)) || (hasEnd && badTime(returnAt)) || (hasStart && hasEnd && returnAt.getTime() <= startAt.getTime())) {
          return Response.json({ error: 'Choose a valid time for when we left and, if known, when we got back.' }, { status: 400 });
        }
        const bathroom = await this.getBathroomData();
        const startEvent = body.startEventId ? bathroom.events.find(event => event.id === body.startEventId) : null;
        const endEvent = body.endEventId ? bathroom.events.find(event => event.id === body.endEventId) : null;
        if (!startEvent && !endEvent) return Response.json({ error: 'That check-in is no longer in our history.' }, { status: 404 });
        if ((startEvent && startEvent.user !== user) || (endEvent && endEvent.user !== user)) return Response.json({ error: 'You can only change your own check-in times.' }, { status: 403 });
        if ((startEvent && startEvent.action !== 'start') || (endEvent && endEvent.action !== 'return')) return Response.json({ error: 'That check-in does not look like a break we can edit.' }, { status: 400 });
        const clash = (action, time, skipId) => bathroom.events.some(event => event.id !== skipId && event.user === user && event.action === action && Math.floor(Date.parse(event.at) / 60_000) === Math.floor(time.getTime() / 60_000));
        if (startEvent && clash('start', startAt, startEvent.id)) return Response.json({ error: 'There is already a leaving time at that minute.' }, { status: 400 });
        if (endEvent && returnAt && clash('return', returnAt, endEvent.id)) return Response.json({ error: 'There is already a return time at that minute.' }, { status: 400 });
        const updated = [];
        if (startEvent) {
          // A start that moves to another day moves its leaderboard
          // count with it; the all-time total does not change.
          const oldDay = bathroomDayKey(startEvent.at);
          const newDay = bathroomDayKey(startAt.toISOString());
          if (oldDay !== newDay) {
            bathroom.stats.daily[oldDay] ||= { Chloe: 0, Alex: 0 };
            bathroom.stats.daily[oldDay][user] = Math.max(0, (Number(bathroom.stats.daily[oldDay][user]) || 0) - 1);
            bathroom.stats.daily[newDay] ||= { Chloe: 0, Alex: 0 };
            bathroom.stats.daily[newDay][user] = (Number(bathroom.stats.daily[newDay][user]) || 0) + 1;
          }
          if (bathroom.status[user]?.active && bathroom.status[user].startedAt === startEvent.at) bathroom.status[user].startedAt = startAt.toISOString();
          startEvent.at = startAt.toISOString();
          updated.push(startEvent);
        }
        if (endEvent && returnAt) {
          if (!bathroom.status[user]?.active && bathroom.status[user]?.returnedAt === endEvent.at) bathroom.status[user].returnedAt = returnAt.toISOString();
          endEvent.at = returnAt.toISOString();
          updated.push(endEvent);
        }
        bathroom.events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
        await this.ctx.storage.put('bathroomData', bathroom);
        await this.broadcastBathroom(bathroom, updated.length === 1 ? updated[0] : updated);
        return Response.json({ ok: true, bathroom: { status: bathroom.status, stats: bathroom.stats }, events: updated });
      } else if (body.action === 'bathroom-history') {
        const user = body.user;
        const action = body.eventAction === 'return' ? 'return' : body.eventAction === 'start' ? 'start' : '';
        const at = new Date(body.at || '');
        if (!isActor(user) || !action || Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 5 * 60 * 1000 || at.getTime() < Date.now() - 10 * 365 * 24 * 60 * 60 * 1000) {
          return Response.json({ error: 'Choose whether we stepped away or came back, and enter a valid recent date and time.' }, { status: 400 });
        }
        const bathroom = await this.getBathroomData();
        const atIso = at.toISOString();
        const duplicate = bathroom.events.some(event => event.user === user && event.action === action && Math.floor(Date.parse(event.at) / 60_000) === Math.floor(at.getTime() / 60_000));
        if (duplicate) return Response.json({ ok: true, duplicate: true, bathroom: { status: bathroom.status, stats: bathroom.stats } });
        const newEvent = { id: crypto.randomUUID(), user, action, at: atIso, ...(bathroomAddedLater(at) ? { addedLater: true } : {}) };
        this.recordBathroomEvent(bathroom, newEvent);
        await this.ctx.storage.put('bathroomData', bathroom);
        await this.broadcastBathroom(bathroom, newEvent);
        return Response.json({ ok: true, bathroom: { status: bathroom.status, stats: bathroom.stats }, event: newEvent });
      } else if (body.action === 'four-in-a-row-move') {
        // Drop a disc. The room is the referee: the game must be live,
        // it must be your turn, and the column must have room.
        const user = body.user;
        const col = Number(body.col);
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        if (!Number.isInteger(col) || col < 0 || col >= FOUR_COLS) return Response.json({ error: 'Pick a column from 1 to 7.' }, { status: 400 });
        const state = await this.getFourInARowData();
        if (state.over) return Response.json({ error: 'That game is over — tap Play again for a rematch.' }, { status: 400 });
        if (state.current !== user) return Response.json({ error: `It's ${state.current}'s turn — wait for them to drop.` }, { status: 400 });
        const row = fourLowestEmptyRow(state.board, col);
        if (row < 0) return Response.json({ error: 'That column is full — pick another one.' }, { status: 400 });
        state.board[row][col] = user;
        state.moves += 1;
        state.lastMove = { row, col, player: user };
        state.updatedAt = new Date().toISOString();
        let tokens = null;
        const winner = fourFindWinner(state.board);
        if (winner) {
          state.over = true;
          state.winner = winner.player;
          state.winningCells = winner.cells;
          state.wins[winner.player] = (Number(state.wins[winner.player]) || 0) + 1;
          const playful = await this.getPlayfulState();
          playful.tokens[winner.player] = (Number(playful.tokens[winner.player]) || 0) + FOUR_WIN_TOKENS;
          await this.ctx.storage.put('playfulState', playful);
          tokens = playful.tokens;
        } else if (fourBoardFull(state.board)) {
          state.over = true;
          state.winner = null;
          const playful = await this.getPlayfulState();
          playful.tokens[user] = (Number(playful.tokens[user]) || 0) + FOUR_DRAW_TOKENS;
          await this.ctx.storage.put('playfulState', playful);
          tokens = playful.tokens;
        } else {
          state.current = user === 'Alex' ? 'Chloe' : 'Alex';
        }
        await this.ctx.storage.put('fourInARow', state);
        await this.broadcastFourInARow(state);
        return Response.json({ ok: true, state, tokens });
      } else if (body.action === 'four-in-a-row-new') {
        // Start a fresh game. Allowed when the last game is over, when
        // no disc has been dropped yet, or when the other player is not
        // online — so a live game can never be wiped from under them.
        const user = body.user;
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        const state = await this.getFourInARowData();
        const other = user === 'Alex' ? 'Chloe' : 'Alex';
        const online = (await this.getState(FOUR_SESSION)).online;
        if (!state.over && state.moves > 0 && online.includes(other)) return Response.json({ error: `${other} is here and this game is still going — finish it first.` }, { status: 400 });
        const next = fourFreshGame(state.startingPlayer === 'Alex' ? 'Chloe' : 'Alex');
        next.wins = state.wins;
        next.colours = state.colours;
        await this.ctx.storage.put('fourInARow', next);
        await this.broadcastFourInARow(next);
        return Response.json({ ok: true, state: next });
      } else if (body.action === 'four-in-a-row-colour') {
        // Change your own disc colour only — never the other player's.
        const user = body.user;
        const colour = String(body.colour || '');
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        if (!/^#[0-9a-fA-F]{6}$/.test(colour)) return Response.json({ error: 'Pick a valid disc colour.' }, { status: 400 });
        const state = await this.getFourInARowData();
        state.colours[user] = colour;
        state.updatedAt = new Date().toISOString();
        await this.ctx.storage.put('fourInARow', state);
        await this.broadcastFourInARow(state);
        return Response.json({ ok: true, state });
      } else if (body.action === 'four-in-a-row-reset-tally') {
        const user = body.user;
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        const state = await this.getFourInARowData();
        state.wins = { Alex: 0, Chloe: 0 };
        state.updatedAt = new Date().toISOString();
        await this.ctx.storage.put('fourInARow', state);
        await this.broadcastFourInARow(state);
        return Response.json({ ok: true, state });
      } else if (body.action === 'our-word-guess') {
        // Save one of your own guesses for today, with the result your
        // page scored for it. Only your own slot, at most six guesses,
        // only while you are still playing — and a win or loss moves
        // your streak exactly once, when it happens.
        const user = body.user;
        const guess = String(body.guess || '').toLowerCase();
        const status = body.status === 'won' || body.status === 'lost' ? body.status : 'playing';
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        if (!/^[a-z]{5}$/.test(guess)) return Response.json({ error: 'Guesses are five letters.' }, { status: 400 });
        const today = bathroomDayKey(new Date());
        let data = await this.ctx.storage.get('ourWord');
        if (!data || data.date !== today) {
          data = { date: today, players: { Alex: ourWordEmptyPlayer(), Chloe: ourWordEmptyPlayer() } };
        }
        const player = data.players[user];
        if (player.status !== 'playing') return Response.json({ error: 'You have already finished today’s word.' }, { status: 400 });
        if (player.guesses.length >= 6) return Response.json({ error: 'That was your sixth guess — today’s word is done.' }, { status: 400 });
        if (player.guesses.includes(guess)) return Response.json({ error: 'That guess is already on the board.' }, { status: 400 });
        if (status === 'lost' && player.guesses.length + 1 < 6) return Response.json({ error: 'That word is not lost yet — keep guessing.' }, { status: 400 });
        player.guesses.push(guess);
        if (status !== 'playing') {
          player.status = status;
          const streaks = await this.ctx.storage.get('ourWordStreaks') || {};
          const streak = { ...ourWordEmptyStreak(), ...(streaks[user] || {}) };
          streaks[user] = status === 'won' ? ourWordRecordWin(streak, today) : ourWordRecordLoss(streak);
          await this.ctx.storage.put('ourWordStreaks', streaks);
        }
        await this.ctx.storage.put('ourWord', data);
        const view = await this.getOurWordData();
        await this.broadcastOurWord(view);
        return Response.json({ ok: true, ...view });
      } else if (body.action === 'two-truths-set') {
        // Write your three. The room validates them and shuffles the
        // display order, so the lie is never in the same spot.
        const user = body.user;
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        const result = twoTruthsApplySet(await this.getTwoTruthsData(), user, body.statements, body.lie);
        if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
        await this.ctx.storage.put('twoTruths', result.state);
        await this.broadcastTwoTruths(result.state);
        return Response.json({ ok: true, ...twoTruthsPublicState(result.state, user) });
      } else if (body.action === 'two-truths-guess') {
        // Guess the other's lie. The room checks the answer and
        // reveals the lie to the guesser in the reply; the tokens
        // are awarded by the page, like the other games.
        const user = body.user;
        const pick = Number(body.pick);
        if (!['Chloe', 'Alex'].includes(user)) return Response.json({ error: 'Choose our own profile to play' }, { status: 403 });
        const result = twoTruthsApplyGuess(await this.getTwoTruthsData(), user, pick);
        if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
        await this.ctx.storage.put('twoTruths', result.state);
        await this.broadcastTwoTruths(result.state);
        const other = twoTruthsOtherUser(user);
        const set = result.state.sets[other];
        return Response.json({ ok: true, correct: result.correct, lieStatement: set ? set.statements[set.lie] : null, ...twoTruthsPublicState(result.state, user) });
      } else if (body.action === 'configure') {
        const day = Number(body.day);
        if (!Number.isInteger(day) || day < 0 || day > 6 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.openTime || ''))) return Response.json({ error: 'Choose a valid opening day and time' }, { status: 400 });
        data.schedule = { day, time: body.openTime, configuredAt: new Date().toISOString() };
      } else if (body.action === 'add') {
        const text = typeof body.question === 'string' ? body.question.trim().slice(0, 300) : '';
        const author = body.author;
        if (!text || !['Chloe', 'Alex'].includes(author)) return Response.json({ error: 'Write a question for our next night' }, { status: 400 });
        if (data.questions.length >= 500) return Response.json({ error: 'The question bank is full' }, { status: 400 });
        data.questions.unshift({ id: crypto.randomUUID(), body: text, author, recipient: author === 'Chloe' ? 'Alex' : 'Chloe', createdAt: new Date().toISOString() });
      } else if (body.action === 'delete') {
        const index = data.questions.findIndex(item => item.id === body.id);
        if (index < 0) return Response.json({ error: 'Question not found' }, { status: 404 });
        if (data.questions[index].author !== body.author) return Response.json({ error: 'That question belongs to the other person’s private list' }, { status: 403 });
        data.questions.splice(index, 1);
      } else if (body.action === 'draw') {
        const date = String(body.sessionDate || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(await this.getState(date)).open) return Response.json({ error: 'We both need to be online and ready first' }, { status: 423 });
        const session = data.sessions[date] || { questionIds: [], questions: {} };
        session.questions = session.questions || {};
        const pool = {
          Chloe: data.questions.filter(item => item.author === 'Chloe' && !session.questionIds.includes(item.id)),
          Alex: data.questions.filter(item => item.author === 'Alex' && !session.questionIds.includes(item.id))
        };
        const initialRound = !session.questionIds.length;
        const perPerson = initialRound ? 3 : 1;
        if (initialRound && (pool.Chloe.length < 3 || pool.Alex.length < 3)) return Response.json({ error: 'We each need at least three questions before we start' }, { status: 400 });
        if (!initialRound && (!pool.Chloe.length || !pool.Alex.length)) return Response.json({ error: 'We each need another unused question before drawing a pair' }, { status: 400 });
        const selected = ['Chloe', 'Alex'].flatMap(author => pool[author].sort(() => Math.random() - .5).slice(0, Math.min(perPerson, pool[author].length)));
        if (!selected.length) return Response.json({ error: 'There are no unused questions left for this night' }, { status: 400 });
        selected.forEach(item => { session.questionIds.push(item.id); session.questions[item.id] = { body: item.body, author: item.author }; });
        data.sessions[date] = session;
      } else if (body.action === 'answer') {
        const date = String(body.sessionDate || ''), questionId = String(body.questionId || '');
        if (!(await this.getState(date)).open) return Response.json({ error: 'We both need to be online and ready first' }, { status: 423 });
        const session = data.sessions[date];
        if (!session?.questionIds.includes(questionId)) return Response.json({ error: 'Question session not found' }, { status: 404 });
        const savedQuestion = session.questions?.[questionId];
        const questionAuthor = (typeof savedQuestion === 'object' && savedQuestion?.author) || data.questions.find(item => item.id === questionId)?.author;
        const author = body.author, answer = typeof body.response === 'string' ? body.response.trim().slice(0, 1200) : '';
        if (!answer || !['Chloe', 'Alex'].includes(author)) return Response.json({ error: 'Add an answer before saving it' }, { status: 400 });
        if (questionAuthor && author === questionAuthor) return Response.json({ error: 'The person who wrote the question asks it; their partner answers' }, { status: 403 });
        data.responses[date] = data.responses[date] || {};
        data.responses[date][questionId] = data.responses[date][questionId] || {};
        data.responses[date][questionId][author] = { text: answer, answeredAt: new Date().toISOString() };
      } else return Response.json({ error: 'Unknown question-room action' }, { status: 400 });

      await this.ctx.storage.put('questionData', data);
      await this.broadcastRefresh();
      return Response.json({ ok: true });
    } catch (error) {
      return Response.json({ error: error.message || 'Could not save the question room' }, { status: 500 });
    }
  }

  async mutateTruthDare(body) {
    const data = await this.getTruthDareData();
    const user = isActor(body.user) ? body.user : '';
    if (!user) return Response.json({ error: 'Choose our own profile first' }, { status: 400 });
    if (body.operation === 'rules') {
      // The rules are shared couple settings, not a per-person record.
      if (user === 'dev') return Response.json({ error: 'Only Alex or Chloe can change our rules.' }, { status: 403 });
      const maxDaresInRow = Number(body.rules?.maxDaresInRow);
      const dareAfterTruths = Number(body.rules?.dareAfterTruths);
      if (!Number.isInteger(maxDaresInRow) || maxDaresInRow < 1 || maxDaresInRow > 10 || !Number.isInteger(dareAfterTruths) || dareAfterTruths < 1 || dareAfterTruths > 20) {
        return Response.json({ error: 'Rules must be between 1 and 10 dares in a row, and 1 and 20 truths between dares.' }, { status: 400 });
      }
      data.rules = { maxDaresInRow, dareAfterTruths };
    } else if (body.operation === 'add-prompt') {
      const prompt = String(body.prompt || '').trim().slice(0, 300);
      const type = body.promptType === 'dare' ? 'dare' : body.promptType === 'truth' ? 'truth' : '';
      const mode = ['text', 'call', 'both'].includes(body.mode) ? body.mode : '';
      if (!prompt || !type || !mode) return Response.json({ error: 'Add a truth or dare and choose text, call, or both.' }, { status: 400 });
      if (data.customPrompts.length >= 300) return Response.json({ error: 'Our custom prompt list is full.' }, { status: 400 });
      data.customPrompts.unshift({ id: crypto.randomUUID(), prompt, type, mode, author: user, assignedTo: user === 'dev' ? 'dev' : user === 'Chloe' ? 'Alex' : 'Chloe', createdAt: new Date().toISOString() });
    } else if (body.operation === 'remove-prompt') {
      const index = data.customPrompts.findIndex(item => item.id === body.id);
      if (index < 0) return Response.json({ error: 'Custom prompt not found.' }, { status: 404 });
      if (data.customPrompts[index].author !== user) return Response.json({ error: 'Only the person who added a prompt can remove it.' }, { status: 403 });
      data.customPrompts.splice(index, 1);
    } else if (body.operation === 'request-prompt') {
      const mode = ['text', 'call', 'both'].includes(body.mode) ? body.mode : '';
      const type = body.promptType === 'dare' ? 'dare' : body.promptType === 'truth' ? 'truth' : '';
      if (!mode || !type) return Response.json({ error: 'Choose text, call, or both, then truth or dare.' }, { status: 400 });
      const online = (await this.getState('2000-01-02')).online;
      if (!online.includes('Chloe') || !online.includes('Alex')) return Response.json({ error: 'We both need to be online before we draw a prompt.' }, { status: 423 });
      if (data.pending) return Response.json({ error: 'We already have a prompt waiting for the other person to choose.' }, { status: 409 });
      const { maxDaresInRow, dareAfterTruths } = data.rules;
      if (type === 'dare' && data.stats.dareStreak >= maxDaresInRow) return Response.json({ error: `Let’s do a truth before another dare (our limit is ${maxDaresInRow} dares in a row).` }, { status: 409 });
      if (type === 'truth' && data.stats.truthsSinceDare >= dareAfterTruths) return Response.json({ error: `Our rule says to choose at least one dare every ${dareAfterTruths} truths.` }, { status: 409 });
      const chooser = user === 'Chloe' ? 'Alex' : 'Chloe';
      const pool = this.getTruthDarePool(data, chooser, user, type, mode);
      const unusedPool = pool.filter(item => !data.usedPrompts.includes(item.id));
      if (!unusedPool.length) {
        const ids = new Set(pool.map(item => item.id));
        data.usedPrompts = data.usedPrompts.filter(id => !ids.has(id));
      }
      data.current = null;
      data.pending = { id: crypto.randomUUID(), requestedBy: user, assignedTo: user, chooser, type, mode, createdAt: new Date().toISOString() };
    } else if (body.operation === 'select-prompt') {
      const pending = data.pending;
      if (!pending) return Response.json({ error: 'There is no prompt waiting for us to choose.' }, { status: 404 });
      if (pending.chooser !== user) return Response.json({ error: 'This prompt is for the other person to choose.' }, { status: 403 });
      const online = (await this.getState('2000-01-02')).online;
      if (!online.includes('Chloe') || !online.includes('Alex')) return Response.json({ error: 'We both need to be in the game room to choose a prompt.' }, { status: 423 });
      const { maxDaresInRow, dareAfterTruths } = data.rules;
      if (pending.type === 'dare' && data.stats.dareStreak >= maxDaresInRow) return Response.json({ error: `Let’s do a truth before another dare (our limit is ${maxDaresInRow} dares in a row).` }, { status: 409 });
      if (pending.type === 'truth' && data.stats.truthsSinceDare >= dareAfterTruths) return Response.json({ error: `Our rule says to choose at least one dare every ${dareAfterTruths} truths.` }, { status: 409 });
      const pool = this.getTruthDarePool(data, user, pending.requestedBy, pending.type, pending.mode);
      let selected;
      if (body.random === true) {
        let available = pool.filter(item => !data.usedPrompts.includes(item.id));
        if (!available.length) {
          const ids = new Set(pool.map(item => item.id));
          data.usedPrompts = data.usedPrompts.filter(id => !ids.has(id));
          available = pool;
        }
        selected = available[Math.floor(Math.random() * available.length)];
      } else {
        selected = pool.find(item => item.id === body.promptId);
        if (selected && data.usedPrompts.includes(selected.id)) return Response.json({ error: 'That prompt was already used this round. Choose another one or let us pick randomly.' }, { status: 409 });
      }
      if (!selected) return Response.json({ error: 'That prompt is not available for this round.' }, { status: 404 });
      data.usedPrompts.push(selected.id);
      data.stats.lastType = pending.type;
      data.stats.dareStreak = pending.type === 'dare' ? data.stats.dareStreak + 1 : 0;
      data.stats.truthsSinceDare = pending.type === 'truth' ? data.stats.truthsSinceDare + 1 : 0;
      data.history.unshift({ id: crypto.randomUUID(), promptId: selected.id, prompt: selected.prompt, type: pending.type, mode: selected.mode, by: pending.requestedBy, assignedTo: pending.assignedTo, pickedBy: user, addedBy: selected.author || '', source: selected.preset ? 'preset' : 'custom', at: new Date().toISOString() });
      data.history = data.history.slice(0, 100);
      data.current = data.history[0];
      data.pending = null;
    } else if (body.operation === 'draw') {
      return Response.json({ error: 'Ask the other person to choose a prompt first.' }, { status: 400 });
    } else if (body.operation === 'clear-current') {
      // The current prompt is shared — dev cannot clear the couple's.
      if (user === 'dev') return Response.json({ error: 'Only Alex or Chloe can clear the current prompt.' }, { status: 403 });
      data.current = null;
    } else return Response.json({ error: 'Unknown Truth or Dare action.' }, { status: 400 });

    await this.ctx.storage.put('truthDareData', data);
    await this.broadcastRefresh();
    return Response.json({ ok: true, data: await this.getTruthDareView(user, data) });
  }

  async webSocketMessage(socket, message) {
    let payload;
    try { payload = JSON.parse(message); } catch { return; }
    const attachment = socket.deserializeAttachment();
    if (!attachment) return;
    if (payload.type === 'ping') {
      socket.send(JSON.stringify({ type: 'pong' }));
      await this.broadcastMusic();
      return;
    }
    if (payload.type === 'ready') {
      const ready = await this.ctx.storage.get(`ready:${attachment.sessionDate}`) || {};
      ready[attachment.user] = Boolean(payload.ready);
      await this.ctx.storage.put(`ready:${attachment.sessionDate}`, ready);
      await this.broadcast(attachment.sessionDate);
    }
    if (payload.type === 'music') {
      const music = {
        trackId: String(payload.trackId || ''),
        position: Math.max(0, Number(payload.position) || 0),
        paused: Boolean(payload.paused),
        user: attachment.user,
        updatedAt: Date.now()
      };
      await this.ctx.storage.put('sharedMusic', music);
      await this.broadcastMusic();
    }
    if (payload.type === 'spotify-playlist') {
      let playlist = '';
      try {
        const url = new URL(String(payload.url || ''));
        const match = url.hostname === 'open.spotify.com' && url.pathname.match(/^\/playlist\/([A-Za-z0-9]+)\/?$/);
        if (match) playlist = `https://open.spotify.com/playlist/${match[1]}`;
      } catch { /* invalid playlist link */ }
      if (playlist) {
        await this.ctx.storage.put('spotifyPlaylist', playlist);
        await this.broadcastSpotifyPlaylist(playlist);
      }
    }
    if (payload.type === 'spotify-play-request') {
      await this.broadcastSpotifyPlayback({ type: 'spotify-play-request', user: attachment.user });
    }
    if (payload.type === 'game-move') {
      const game = String(payload.game || '').slice(0, 30);
      const move = payload.move && typeof payload.move === 'object' ? payload.move : {};
      if (game) {
        await this.broadcastGameMove({ type: 'game-move', game, user: attachment.user, move, sentAt: Date.now() });
      }
      return;
    }
    if (payload.type === 'game-reset') {
      const game = String(payload.game || '').slice(0, 30);
      if (game) {
        await this.broadcastGameMove({ type: 'game-reset', game, user: attachment.user, sentAt: Date.now() });
      }
      return;
    }
    if (payload.type === 'spotify-playback') {
      const music = {
        trackId: String(payload.track || '').slice(0, 200),
        position: Math.min(86400, Math.max(0, Number(payload.position) || 0)),
        paused: !Boolean(payload.playing),
        user: attachment.user,
        updatedAt: Date.now()
      };
      await this.ctx.storage.put('sharedMusic', music);
      await this.broadcastSpotifyPlayback({
        type: 'spotify-playback',
        ...music,
        playing: !music.paused,
        track: music.trackId
      });
    }
    if (payload.type === 'refresh') {
      await this.broadcast(attachment.sessionDate);
      await this.broadcastRefresh();
    }
  }

  async webSocketClose(socket) {
    const attachment = socket.deserializeAttachment();
    if (!attachment) return;
    const ready = await this.ctx.storage.get(`ready:${attachment.sessionDate}`) || {};
    ready[attachment.user] = false;
    await this.ctx.storage.put(`ready:${attachment.sessionDate}`, ready);
    await this.broadcast(attachment.sessionDate);
  }

  async webSocketError(socket) {
    await this.webSocketClose(socket);
  }

  async getState(sessionDate) {
    const online = new Set();
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment && attachment.sessionDate === sessionDate) online.add(attachment.user);
    }
    const ready = await this.ctx.storage.get(`ready:${sessionDate}`) || {};
    const bothOnline = online.has('Chloe') && online.has('Alex');
    const open = bothOnline && ready.Chloe === true && ready.Alex === true;
    const music = await this.ctx.storage.get('sharedMusic') || { trackId: '', position: 0, paused: true, user: '', updatedAt: Date.now() };
    const spotifyPlaylist = await this.ctx.storage.get('spotifyPlaylist') || DEFAULT_SPOTIFY_PLAYLIST;
    return { type: 'state', sessionDate, online: [...online], ready, open, music, spotifyPlaylist };
  }

  async broadcast(sessionDate) {
    const state = JSON.stringify(await this.getState(sessionDate));
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment && attachment.sessionDate === sessionDate) {
        try { socket.send(state); } catch { /* closed socket */ }
      }
    }
  }

  async broadcastMusic() {
    const music = await this.ctx.storage.get('sharedMusic');
    const message = JSON.stringify({ type: 'music', music });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }

  async broadcastSpotifyPlaylist(url) {
    const message = JSON.stringify({ type: 'spotify-playlist', url });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }

  async broadcastSpotifyPlayback(state) {
    const message = JSON.stringify(state);
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }

  async broadcastBathroom(bathroom, event = null) {
    const message = JSON.stringify({ type: 'bathroom', status: bathroom.status, stats: bathroom.stats, event });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }

  async broadcastRefresh() {
    const message = JSON.stringify({ type: 'refresh' });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }

  async broadcastGameMove(msg) {
    const message = JSON.stringify(msg);
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(message); } catch { /* closed socket */ }
    }
  }
}

export default {
  async fetch(request, env) {
    const id = env.QUESTION_ROOM.idFromName('couples-relationships-question-night');
    return env.QUESTION_ROOM.get(id).fetch(request);
  }
};
