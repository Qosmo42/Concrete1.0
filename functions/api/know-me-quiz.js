// Know me quiz — "How well do you know me?" Each person answers
// multiple-choice questions about the other person and is scored
// against the answers the other person set for themselves. Stored in
// data/know-me-quiz.json on GitHub, the same way the bucket list is
// stored (see functions/api/bucket-list.js). Writes are
// read-modify-write against the GitHub file, so a save retries
// (re-reading first) when someone else saved in the same moment.
// Answers are never sent to the other person: each response carries
// only the caller's own answers, plus the list of question ids each
// person has answered — the answer values are the key to the quiz.

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    }
  });
}

function githubHeaders(token) {
  const headers = {
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'cf-pages-know-me-quiz'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function decodeContent(content) {
  const binary = atob((content || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeContent(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function newId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Slice by code point, so an emoji at the limit is dropped whole
// instead of being cut in half into a replacement character.
function truncate(value, max) {
  const chars = [...String(value || '')];
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('');
}

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' ? value : 'Unknown';
}

function cleanText(value, max) {
  return truncate(String(value || '').trim(), max || 200);
}

function isOptionIndex(value) {
  return Number.isInteger(value) && value >= 0 && value <= 3;
}

function normalizeQuestion(value) {
  if (!value || typeof value !== 'object') return null;
  const about = normalizePerson(value.about);
  if (about === 'Unknown') return null;
  if (typeof value.text !== 'string') return null;
  const text = cleanText(value.text, 200);
  if (!text) return null;
  if (!Array.isArray(value.options) || value.options.length !== 4) return null;
  // Options must be real strings — coercing anything else would
  // store "[object Object]" as an answer choice.
  if (!value.options.every(o => typeof o === 'string')) return null;
  const options = value.options.map(o => cleanText(o, 80));
  if (options.some(o => !o)) return null;
  // Two identical options would make the right answer ambiguous.
  if (new Set(options).size !== options.length) return null;
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    text,
    options,
    about
  };
}

function normalizeAnswers(value) {
  const out = { Alex: {}, Chloe: {} };
  if (!value || typeof value !== 'object') return out;
  for (const person of ['Alex', 'Chloe']) {
    const set = value[person];
    if (!set || typeof set !== 'object') continue;
    for (const [qid, index] of Object.entries(set)) {
      if (typeof qid === 'string' && isOptionIndex(index)) out[person][qid] = index;
    }
  }
  return out;
}

function normalizeAttempt(value) {
  if (!value || typeof value !== 'object') return null;
  const user = normalizePerson(value.user);
  const about = normalizePerson(value.about);
  if (user === 'Unknown' || about === 'Unknown' || user === about) return null;
  if (!Number.isInteger(value.score) || !Number.isInteger(value.total)) return null;
  if (value.score < 0 || value.total <= 0 || value.score > value.total) return null;
  return {
    user,
    about,
    score: value.score,
    total: value.total,
    at: typeof value.at === 'string' ? value.at : new Date().toISOString()
  };
}

// Is this attempt better than the stored best for its pair? Ratios
// are compared, so 3/3 beats 4/6; on an equal ratio the newer one
// wins, so a retake can replace a tie.
function isBetterAttempt(candidate, current) {
  if (!current) return true;
  return candidate.score * current.total >= current.score * candidate.total;
}

function normalizeStore(data) {
  const rawQuestions = Array.isArray(data.questions) ? data.questions : [];
  const questions = rawQuestions.map(normalizeQuestion).filter(Boolean);
  // A question that fails validation is not silently dropped: the
  // next save would erase it for good, so fail loudly instead.
  if (questions.length !== rawQuestions.length) {
    throw new Error(`${STORE_PATH} has ${rawQuestions.length - questions.length} question(s) that could not be read — fix the file instead of saving over it`);
  }
  // One question per id — a duplicate id is hand damage, not a
  // second question, so fail loudly too.
  const seen = new Set();
  for (const q of questions) {
    if (seen.has(q.id)) {
      throw new Error(`${STORE_PATH} has two questions with the id ${q.id} — fix the file instead of saving over it`);
    }
    seen.add(q.id);
  }
  const answers = normalizeAnswers(data.answers);
  // Drop answers that point at questions that no longer exist.
  const ids = new Set(questions.map(q => q.id));
  for (const person of ['Alex', 'Chloe']) {
    for (const qid of Object.keys(answers[person])) {
      if (!ids.has(qid)) delete answers[person][qid];
    }
  }
  const rawAttempts = Array.isArray(data.attempts) ? data.attempts : [];
  const attempts = rawAttempts.map(normalizeAttempt).filter(Boolean);
  if (attempts.length !== rawAttempts.length) {
    throw new Error(`${STORE_PATH} has ${rawAttempts.length - attempts.length} attempt(s) that could not be read — fix the file instead of saving over it`);
  }
  // Keep only the best attempt per (user, about) pair — older
  // attempts are superseded, not lost data, so the store stays tiny.
  const bestByPair = {};
  for (const a of attempts) {
    const key = `${a.user}|${a.about}`;
    if (!bestByPair[key] || isBetterAttempt(a, bestByPair[key])) bestByPair[key] = a;
  }
  return { questions, answers, attempts: Object.values(bestByPair) };
}

const STORE_PATH = 'data/know-me-quiz.json';

// The 8 starter questions, seeded when the store file does not exist
// yet — the same set committed in data/know-me-quiz.json. The first
// save after a seed persists them, so the file is recreated.
const STARTER_QUESTIONS = [
  { id: 'q-alex-colour', text: "What is Alex's favourite colour?", options: ['Red', 'Blue', 'Green', 'Purple'], about: 'Alex' },
  { id: 'q-alex-holiday', text: "What is Alex's dream holiday?", options: ['Beach resort', 'Mountain cabin', 'City adventure', 'Road trip'], about: 'Alex' },
  { id: 'q-alex-food', text: "What is Alex's favourite food?", options: ['Pizza', 'Pasta', 'Sushi', 'Burgers'], about: 'Alex' },
  { id: 'q-alex-song', text: "What kind of song is Alex's go-to right now?", options: ['Something pop', 'Something K-pop', 'Something chill', 'Something old-school'], about: 'Alex' },
  { id: 'q-chloe-movie', text: "What is Chloe's favourite kind of movie?", options: ['A comedy', 'A romance', 'An action film', 'An animated film'], about: 'Chloe' },
  { id: 'q-chloe-pizza', text: "What is Chloe's best pizza topping?", options: ['Pepperoni', 'Ham & pineapple', 'Mushroom', 'Extra cheese'], about: 'Chloe' },
  { id: 'q-chloe-pet', text: "What is Chloe's dream pet?", options: ['Dog', 'Cat', 'Rabbit', 'Axolotl'], about: 'Chloe' },
  { id: 'q-chloe-season', text: "What is Chloe's favourite season?", options: ['Summer', 'Autumn', 'Winter', 'Spring'], about: 'Chloe' }
];

const MAX_QUESTIONS_PER_PERSON = 20;

// An expected client error: bad input, or something that is not
// there. The handler returns its status and message as-is.
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expected = true;
  throw error;
}

async function getStore(context) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  }
  const headers = githubHeaders(token);
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers });
  if (response.status === 404) {
    // No store file yet — start from the starter questions. They
    // are only saved when the first change lands, so a read alone
    // never creates the file.
    return {
      questions: STARTER_QUESTIONS.map(normalizeQuestion).filter(Boolean),
      answers: { Alex: {}, Chloe: {} },
      attempts: [],
      sha: null
    };
  }
  if (!response.ok) {
    throw new Error(`GitHub read failed (${response.status})`);
  }
  const json = await response.json();
  if (typeof json.content !== 'string') {
    throw new Error(`Invalid ${STORE_PATH} from GitHub`);
  }
  let data;
  try {
    data = JSON.parse(decodeContent(json.content));
  } catch {
    throw new Error(`Could not parse ${STORE_PATH}`);
  }
  // A damaged file must fail loudly: silently treating it as empty
  // would let the next save wipe the questions and answers.
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
    throw new Error(`${STORE_PATH} is damaged — it has no questions list`);
  }
  return { ...normalizeStore(data), sha: json.sha };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({
    questions: store.questions,
    answers: store.answers,
    attempts: store.attempts
  }, null, 2));
  const putBody = { message, content, branch };
  if (store.sha) putBody.sha = store.sha;
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${STORE_PATH}`,
    {
      method: 'PUT',
      headers: { ...githubHeaders(token), 'content-type': 'application/json' },
      body: JSON.stringify(putBody)
    }
  );
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(json.message || 'GitHub API error');
    error.status = response.status;
    throw error;
  }
  return json.content?.sha || null;
}

// Score a set of picks against the answers the about-person set.
// Only questions the about-person has answered count; the rest are
// skipped, never guessed at.
function scorePicks(store, about, picks) {
  const answered = store.questions.filter(q => q && q.about === about && isOptionIndex(store.answers[about][q.id]));
  let score = 0;
  for (const q of answered) {
    if (picks && picks[q.id] === store.answers[about][q.id]) score += 1;
  }
  return { score, total: answered.length };
}

// Apply one action to an already-read store. Throws fail() errors
// for bad input; returns the commit message and result.
function applyAction(store, body) {
  const action = body.action || '';

  // The person a question is about sets their own answer to it —
  // that answer is what the other person is scored against.
  if (action === 'answer') {
    const about = normalizePerson(body.about);
    const by = normalizePerson(body.by);
    if (about === 'Unknown' || by === 'Unknown') fail(400, 'A known person is required');
    if (by !== about) fail(400, 'Only the person a question is about can set its answer');
    const question = store.questions.find(q => q && q.id === body.id);
    if (!question) fail(404, 'Question not found');
    if (question.about !== about) fail(400, 'That question is not about you');
    if (!isOptionIndex(body.optionIndex)) fail(400, 'Pick one of the four options');
    store.answers[about][question.id] = body.optionIndex;
    return { message: `Know me quiz: ${about} set an answer`, result: { id: question.id, about }, changed: true };
  }

  // Either person can add a question about themselves, with four
  // options, then set their own answer to it.
  if (action === 'add-question') {
    const about = normalizePerson(body.about);
    const by = normalizePerson(body.by);
    if (about === 'Unknown' || by === 'Unknown') fail(400, 'A known person is required');
    if (by !== about) fail(400, 'You can only add questions about yourself');
    const question = normalizeQuestion({
      id: newId(),
      text: body.text,
      options: body.options,
      about
    });
    if (!question) fail(400, 'Write a question with four options');
    if (!isOptionIndex(body.optionIndex)) fail(400, 'Pick which option is your answer');
    if (store.questions.filter(q => q.about === about).length >= MAX_QUESTIONS_PER_PERSON) {
      fail(400, `You already have ${MAX_QUESTIONS_PER_PERSON} questions — that is the limit for now`);
    }
    store.questions.push(question);
    store.answers[about][question.id] = body.optionIndex;
    return { message: `Know me quiz: ${about} added a question`, result: { id: question.id, question }, changed: true };
  }

  // Record a quiz attempt. The score is worked out server-side from
  // the stored answers, so a made-up score cannot be saved.
  if (action === 'attempt') {
    const user = normalizePerson(body.user);
    const about = normalizePerson(body.about);
    if (user === 'Unknown' || about === 'Unknown') fail(400, 'A known person is required');
    if (user === about) fail(400, 'You cannot take a quiz about yourself');
    if (!body.picks || typeof body.picks !== 'object' || Array.isArray(body.picks)) {
      fail(400, 'Your picks are required');
    }
    const { score, total } = scorePicks(store, about, body.picks);
    if (total === 0) fail(400, `${about} hasn't answered any questions yet`);
    const attempt = { user, about, score, total, at: new Date().toISOString() };
    // Only a better attempt is kept — the store holds at most one
    // attempt per (user, about) pair, so retakes cannot grow it.
    const previous = store.attempts.find(a => a.user === user && a.about === about) || null;
    const improved = isBetterAttempt(attempt, previous);
    if (improved) {
      store.attempts = store.attempts.filter(a => !(a.user === user && a.about === about));
      store.attempts.push(attempt);
    }
    const perfect = score === total ? ' — a perfect score!' : '';
    return { message: `Know me quiz: ${user} scored ${score}/${total} about ${about}${perfect}`, result: { attempt, score, total }, changed: improved };
  }

  fail(400, 'Unknown action');
}

// What one caller is allowed to see: their own answers, and for
// each person only the ids of the questions they have answered —
// never the other person's answer values, which would be the key
// to the quiz.
function answeredIds(store) {
  return {
    Alex: Object.keys(store.answers.Alex || {}),
    Chloe: Object.keys(store.answers.Chloe || {})
  };
}

function publicStore(store, caller) {
  return {
    questions: store.questions,
    answers: {
      Alex: caller === 'Alex' ? store.answers.Alex : {},
      Chloe: caller === 'Chloe' ? store.answers.Chloe : {}
    },
    answered: answeredIds(store),
    attempts: store.attempts,
    sha: store.sha
  };
}

export async function onRequestGet(context) {
  try {
    const { env, request } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({
        questions: [], answers: { Alex: {}, Chloe: {} }, answered: { Alex: [], Chloe: [] }, attempts: [],
        error: 'The quiz could not load right now'
      }, 500);
    }
    const caller = normalizePerson(request ? new URL(request.url).searchParams.get('user') : null);
    const store = await getStore(context);
    return jsonResponse(publicStore(store, caller));
  } catch (e) {
    console.error('know-me-quiz GET failed:', e);
    return jsonResponse({
      questions: [], answers: { Alex: {}, Chloe: {} }, answered: { Alex: [], Chloe: [] }, attempts: [],
      error: 'The quiz could not load right now'
    }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ error: 'Could not save — please try again' }, 500);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }
    const caller = normalizePerson(body.by || body.user);

    // Read-modify-write against GitHub: if someone else saved in
    // between, our write is rejected as stale. Re-read and re-apply
    // (up to three tries) instead of failing — retrying only the PUT
    // would erase the other person's save.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const store = await getStore(context);
      const outcome = applyAction(store, body);
      if (!outcome.changed) {
        // Nothing to save — the attempt did not beat the stored best.
        return jsonResponse({
          ok: true,
          ...publicStore(store, caller),
          ...outcome.result
        });
      }
      try {
        const sha = await saveStore(context, store, outcome.message);
        return jsonResponse({
          ok: true,
          ...publicStore(store, caller),
          sha,
          ...outcome.result
        });
      } catch (e) {
        const conflict = e.status === 409 || (e.status === 422 && !store.sha);
        if (!conflict || attempt === 3) throw e;
        await new Promise(resolve => setTimeout(resolve, 500 * attempt));
      }
    }
    // Unreachable: the loop either returns or throws.
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  } catch (e) {
    if (e.expected) return jsonResponse({ error: e.message }, e.status);
    console.error('know-me-quiz POST failed:', e);
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  }
}
