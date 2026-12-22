// The Grand Journey — a clue trail across the whole site.
// Five key words hide on five pages (Hub, Games, Our Story, Calendar,
// Milestones). Solve each page's riddle, collect the word, and the five
// words spell the final message on the Secrets page.
//
// Pure logic is exported for tests; the browser wiring at the bottom only
// runs when window/document exist. Progress lives in localStorage (and is
// also reported to the server best-effort via the question-room 'discover'
// action, the same channel the Secrets page uses).

export const JOURNEY_KEY = 'charlotte-journey-v1';
export const JOURNEY_REWARD_ID = 'journey';

export const JOURNEY_STOPS = [
  {
    id: 'journey-1',
    page: 'index.html',
    pageName: 'Hub',
    title: 'Clue 1 of 5 · The Hub',
    riddle:
      'I tick once a second and count the days since two became "us". ' +
      'This trail spells a sentence — and it starts with the person I count those days for. One word: who?',
    hints: [
      'The sentence starts with the person this whole site is about — well, one of the two of you.',
      'One word, three letters, starts with Y.',
    ],
    answers: ['you'],
    word: 'YOU',
    next: 'Next clue: where we play games.',
  },
  {
    id: 'journey-2',
    page: 'games.html',
    pageName: 'Games',
    title: 'Clue 2 of 5 · Games',
    riddle:
      'Four in a row, a whiteboard full of sums, a ball course built from stickers — ' +
      '___ you glad we play together?',
    hints: [
      'Say the sentence out loud — the missing word turns it into a question.',
      'Three letters, starts with A.',
    ],
    answers: ['are'],
    word: 'ARE',
    next: 'Next clue: where our story lives.',
  },
  {
    id: 'journey-3',
    page: 'story.html',
    pageName: 'Our Story',
    title: 'Clue 3 of 5 · Our Story',
    riddle:
      'Every chapter here belongs to two people — and to one heart. ' +
      'Whose heart is it? The one writing this trail.',
    hints: [
      "A little word that means 'belonging to me'.",
      'Two letters, starts with M.',
    ],
    answers: ['my'],
    word: 'MY',
    next: 'Next clue: where our plans and dates live.',
  },
  {
    id: 'journey-4',
    page: 'calendar.html',
    pageName: 'Calendar',
    title: 'Clue 4 of 5 · Calendar',
    riddle:
      'Shifts and quiet days, plans and dates — of everything on this calendar, ' +
      'which word describes the one I would pick first, every single time?',
    hints: [
      "It's the word for the thing you'd choose above all the others.",
      'Nine letters, starts with F — spelled the Australian way, like the rest of the site.',
    ],
    answers: ['favourite', 'favorite'],
    word: 'FAVOURITE',
    next: 'Last clue: where our big numbers live.',
  },
  {
    id: 'journey-5',
    page: 'milestones.html',
    pageName: 'Milestones',
    title: 'Clue 5 of 5 · Milestones',
    riddle:
      'Days together, streaks and firsts — the best one is still ahead of us. ' +
      'What do you call a big, exciting trip into the unknown?',
    hints: [
      'It starts with A and ends with E.',
      'Nine letters — think treasure maps and uncharted places.',
    ],
    answers: ['adventure'],
    word: 'ADVENTURE',
    next: "That's the last key word — head back to the Secrets page to see what they spell.",
  },
];

export const FINAL_MESSAGE = JOURNEY_STOPS.map((stop) => stop.word).join(' ');

export function normalizeAnswer(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export function isCorrectAnswer(stop, guess) {
  const normalized = normalizeAnswer(guess);
  if (!normalized) return false;
  return stop.answers.some((answer) => normalizeAnswer(answer) === normalized);
}

export function createJourneyState() {
  return { solved: {}, completed: false, completedAt: null };
}

export function loadJourney(storage) {
  const fallback = createJourneyState();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(JOURNEY_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const solved = {};
    for (const stop of JOURNEY_STOPS) {
      if (parsed.solved && parsed.solved[stop.id]) solved[stop.id] = true;
    }
    return {
      solved,
      completed: Boolean(parsed.completed) && isJourneyComplete({ solved }),
      completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : null,
    };
  } catch (e) {
    return fallback;
  }
}

export function saveJourney(storage, state) {
  if (!storage) return;
  try {
    storage.setItem(JOURNEY_KEY, JSON.stringify(state));
  } catch (e) {
    /* storage full or unavailable — progress just won't persist */
  }
}

export function markStopSolved(state, id) {
  const next = {
    solved: { ...state.solved, [id]: true },
    completed: state.completed,
    completedAt: state.completedAt,
  };
  if (isJourneyComplete(next) && !next.completed) {
    next.completed = true;
    next.completedAt = new Date().toISOString();
  }
  return next;
}

export function solvedCount(state) {
  return JOURNEY_STOPS.filter((stop) => state.solved[stop.id]).length;
}

export function isJourneyComplete(state) {
  return JOURNEY_STOPS.every((stop) => state.solved[stop.id]);
}

// Key words in trail order; null where the word hasn't been found yet.
export function collectedWords(state) {
  return JOURNEY_STOPS.map((stop) => (state.solved[stop.id] ? stop.word : null));
}

export function stopForPage(pathname) {
  const base = String(pathname || '')
    .split('/')
    .filter(Boolean)
    .pop();
  // filter(Boolean) drops empty segments, so base is a real segment or undefined.
  const page = base || 'index.html';
  return JOURNEY_STOPS.find((stop) => stop.page === page) || null;
}

export function nextUnsolvedStop(state) {
  return JOURNEY_STOPS.find((stop) => !state.solved[stop.id]) || null;
}

/* ------------------------------------------------------------------ */
/* Browser wiring — only runs on a real page, never in tests.          */
/* ------------------------------------------------------------------ */

function journeyStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('journey-styles')) return;
  const style = document.createElement('style');
  style.id = 'journey-styles';
  style.textContent = `
    .journey-marker{position:fixed;left:14px;bottom:96px;z-index:90;width:52px;height:52px;border-radius:50%;border:2px solid #fff3cf;background:linear-gradient(135deg,#f3d27a,#c9a24a);color:#5c4712;font-size:1.5rem;cursor:pointer;box-shadow:0 6px 18px rgba(29,90,128,.35);animation:journey-pulse 2.4s ease-in-out infinite}
    /* The key used to sit at bottom:14px, in the same corner as the
       reactions button (48px at bottom:18px) and the draggable
       stickers button — both covered it, so tapping it did nothing.
       It now floats above them, clear of the reaction toast too. */
    .journey-marker.solved{background:linear-gradient(135deg,#dcefe2,#a8d5b5);color:#2c6b40}
    @keyframes journey-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
    .journey-sheet{position:fixed;inset:0;z-index:200;display:grid;place-items:end center;background:rgba(13,44,68,.45);padding:16px}
    .journey-card{width:min(440px,100%);max-height:82vh;overflow:auto;background:#fff;border-radius:20px;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.3)}
    .journey-card .eyebrow{color:#c9a24a;font-size:.8rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin:0 0 6px}
    .journey-card h2{margin:0 0 10px;font-family:var(--font-display,serif);color:#123a58;font-size:1.35rem}
    .journey-card p{margin:0 0 14px;color:#4a7291;line-height:1.6;font-size:.95rem}
    .journey-card .riddle{font-style:italic}
    .journey-row{display:flex;gap:8px;flex-wrap:wrap}
    .journey-row input{flex:1;min-width:140px;padding:12px 14px;border:1px solid #c8dceb;border-radius:11px;background:#fff;color:#123a58;font:inherit}
    .journey-hint{margin:12px 0 0;font-size:.85rem;color:#8a6d2b;line-height:1.5}
    .journey-hint button{border:0;background:none;color:#8a6d2b;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;padding:0}
    .journey-status{min-height:1.4em;margin:12px 0 0;color:#73591f;font-weight:700;font-size:.9rem}
    .journey-word{margin-top:12px;padding:12px;border-radius:12px;background:#fff7df;border:1px dashed #c9a24a;text-align:center;color:#73591f;font-weight:700}
    .journey-close{margin-top:14px;width:100%}
    .journey-confetti{position:fixed;z-index:210;pointer-events:none;font-size:1.3rem;animation:journey-fall 1.5s ease-in forwards}
    @keyframes journey-fall{from{transform:translateY(-10px) rotate(0);opacity:1}to{transform:translateY(90px) rotate(160deg);opacity:0}}
    @media (prefers-reduced-motion: reduce){.journey-marker{animation:none}.journey-confetti{display:none}}
  `;
  document.head.appendChild(style);
}

function journeyConfetti() {
  if (typeof document === 'undefined') return;
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pieces = ['✨', '💛', '🗝️', '⭐', '💖'];
  for (let i = 0; i < 16; i++) {
    const el = document.createElement('span');
    el.className = 'journey-confetti';
    el.textContent = pieces[i % pieces.length];
    el.style.left = 10 + Math.random() * 80 + 'vw';
    el.style.top = 8 + Math.random() * 20 + 'vh';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
}

function reportDiscovery(id) {
  try {
    const user = localStorage.getItem('charlotte-user');
    if (!user) return;
    fetch('/api/question-room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'discover', user, id }),
    }).catch(() => {});
  } catch (e) {
    /* best-effort only */
  }
}

function openClueSheet(stop) {
  journeyStyles();
  let state = loadJourney(typeof localStorage !== 'undefined' ? localStorage : null);
  const solved = Boolean(state.solved[stop.id]);
  const old = document.querySelector('.journey-sheet');
  if (old) old.remove();

  const sheet = document.createElement('div');
  sheet.className = 'journey-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', stop.title);

  const card = document.createElement('div');
  card.className = 'journey-card';
  card.innerHTML =
    '<p class="eyebrow">🗝️ The Grand Journey</p>' +
    '<h2>' + stop.title + '</h2>' +
    '<p class="riddle">' + stop.riddle + '</p>';
  sheet.appendChild(card);

  const status = document.createElement('p');
  status.className = 'journey-status';
  status.setAttribute('role', 'status');

  if (solved) {
    const word = document.createElement('div');
    word.className = 'journey-word';
    word.textContent = 'Key word found: ' + stop.word + ' ✓';
    card.appendChild(word);
    const next = document.createElement('p');
    next.textContent = stop.next;
    card.appendChild(next);
    status.textContent = 'Already in your collection — ' + solvedCount(state) + ' of 5 found.';
    card.appendChild(status);
  } else {
    const row = document.createElement('div');
    row.className = 'journey-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'One word…';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Your answer');
    const submit = document.createElement('button');
    submit.className = 'button';
    submit.type = 'button';
    submit.textContent = 'Unlock the key word';
    row.appendChild(input);
    row.appendChild(submit);
    card.appendChild(row);

    const hint = document.createElement('p');
    hint.className = 'journey-hint';
    const hintBtn = document.createElement('button');
    hintBtn.type = 'button';
    hintBtn.textContent = 'Need a nudge?';
    const hintText = document.createElement('span');
    hint.appendChild(hintBtn);
    hint.appendChild(document.createTextNode(' '));
    hint.appendChild(hintText);
    card.appendChild(hint);

    let hintsShown = 0;
    hintBtn.addEventListener('click', () => {
      if (hintsShown < stop.hints.length) {
        hintText.textContent = stop.hints[hintsShown];
        hintsShown += 1;
        if (hintsShown >= stop.hints.length) hintBtn.textContent = "That's all the nudges — you've got this!";
      }
    });

    const tryAnswer = () => {
      if (isCorrectAnswer(stop, input.value)) {
        state = markStopSolved(state, stop.id);
        saveJourney(localStorage, state);
        reportDiscovery(stop.id);
        journeyConfetti();
        row.remove();
        hint.remove();
        const word = document.createElement('div');
        word.className = 'journey-word';
        word.textContent = 'Key word found: ' + stop.word + ' 🎉';
        card.appendChild(word);
        const next = document.createElement('p');
        next.textContent = stop.next;
        card.appendChild(next);
        const link = document.createElement('p');
        const a = document.createElement('a');
        a.href = 'secrets.html#journey';
        a.textContent = 'See the trail on the Secrets page →';
        link.appendChild(a);
        card.appendChild(link);
        status.textContent =
          isJourneyComplete(state)
            ? 'That was the last one — the final secret is waiting on the Secrets page! ✨'
            : solvedCount(state) + ' of 5 key words found.';
        card.appendChild(status);
        const marker = document.querySelector('.journey-marker');
        if (marker) marker.classList.add('solved');
      } else {
        status.textContent = 'Not quite — read the riddle once more.';
        input.select();
      }
      if (!status.parentNode) card.appendChild(status);
    };
    submit.addEventListener('click', tryAnswer);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryAnswer();
    });
    card.appendChild(status);
  }

  const close = document.createElement('button');
  close.className = 'button journey-close';
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => sheet.remove());
  card.appendChild(close);
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.remove();
  });
  document.body.appendChild(sheet);
  const firstInput = card.querySelector('input');
  if (firstInput) firstInput.focus();
}

function initJourneyPage() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!localStorage.getItem('charlotte-user')) return;
  const stop = stopForPage(window.location.pathname);
  if (!stop) return;
  journeyStyles();
  const state = loadJourney(localStorage);
  const marker = document.createElement('button');
  marker.type = 'button';
  marker.className = 'journey-marker' + (state.solved[stop.id] ? ' solved' : '');
  marker.textContent = state.solved[stop.id] ? '✅' : '🗝️';
  marker.setAttribute('aria-label', 'A hidden key — tap for a clue from the Grand Journey');
  marker.title = 'A hidden key — tap for a clue';
  marker.addEventListener('click', () => openClueSheet(stop));
  document.body.appendChild(marker);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initJourneyPage);
  } else {
    initJourneyPage();
  }
}
