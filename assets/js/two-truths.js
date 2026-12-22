// Two truths & a lie — write two true things and one fib about
// yourself, and spot the fib in the other person's three. Pure
// helpers are exported so tests can check the display and demo-mode
// logic without a DOM.
//
// The shared game lives in the question room (the Durable Object),
// like Four in a Row and Our Word: the page fetches the live view
// and stays connected over a WebSocket, so a new set or guess shows
// up without a reload. On previews the room has no live game, so the
// page falls back to a per-device game: write a set, hand the phone
// over, and the other person guesses on the same device.

export const LOCAL_KEY = 'two-truths-local-v1';
export const MAX_STATEMENT_LENGTH = 140;
export const CORRECT_GUESS_TOKENS = 3;

export function otherUser(user) {
  if (user === 'Alex') return 'Chloe';
  if (user === 'Chloe') return 'Alex';
  return null;
}

export function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' ? value : 'Unknown';
}

export function defaultState() {
  return {
    sets: { Alex: null, Chloe: null },
    guesses: [],
    score: { Alex: 0, Chloe: 0 }
  };
}

function isValidOrder(order) {
  return Array.isArray(order) && order.length === 3 &&
    order.slice().sort().join(',') === '0,1,2';
}

function normalizeSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.statements) || raw.statements.length !== 3) return null;
  const statements = raw.statements.map(s => (typeof s === 'string' ? s.trim() : ''));
  if (statements.some(s => !s || s.length > MAX_STATEMENT_LENGTH)) return null;
  if (new Set(statements.map(s => s.toLowerCase())).size !== 3) return null;
  // lie may be null when the API stripped it for the guesser — the
  // set is still playable, the answer is just hidden.
  if (raw.lie !== null && (!Number.isInteger(raw.lie) || raw.lie < 0 || raw.lie > 2)) return null;
  if (!isValidOrder(raw.order)) return null;
  let guessed = null;
  if (raw.guessed && typeof raw.guessed === 'object' && !Array.isArray(raw.guessed)) {
    const by = normalizePerson(raw.guessed.by);
    if (by !== 'Unknown' && Number.isInteger(raw.guessed.pick) &&
      raw.guessed.pick >= 0 && raw.guessed.pick <= 2 &&
      typeof raw.guessed.correct === 'boolean' && typeof raw.guessed.at === 'string') {
      guessed = { by, pick: raw.guessed.pick, correct: raw.guessed.correct, at: raw.guessed.at };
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

export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (raw.sets && typeof raw.sets === 'object' && !Array.isArray(raw.sets)) {
    state.sets.Alex = normalizeSet(raw.sets.Alex);
    state.sets.Chloe = normalizeSet(raw.sets.Chloe);
  }
  if (Array.isArray(raw.guesses)) {
    state.guesses = raw.guesses
      .filter(g => g && typeof g === 'object' && !Array.isArray(g) &&
        normalizePerson(g.by) !== 'Unknown' &&
        normalizePerson(g.about) !== 'Unknown' &&
        Number.isInteger(g.pick) && g.pick >= 0 && g.pick <= 2 &&
        typeof g.correct === 'boolean' && typeof g.at === 'string')
      .map(g => ({ by: normalizePerson(g.by), about: normalizePerson(g.about), pick: g.pick, correct: g.correct, at: g.at }))
      .slice(-50);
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
export function validateStatements(statements) {
  if (!Array.isArray(statements) || statements.length !== 3) {
    return { ok: false, error: 'Write three things about yourself.' };
  }
  const clean = statements.map(s => (typeof s === 'string' ? s.trim() : ''));
  if (clean.some(s => !s)) {
    return { ok: false, error: 'Fill in all three — two truths and one lie.' };
  }
  if (clean.some(s => s.length > MAX_STATEMENT_LENGTH)) {
    return { ok: false, error: 'Keep each one under 140 characters.' };
  }
  if (new Set(clean.map(s => s.toLowerCase())).size !== 3) {
    return { ok: false, error: 'Make all three different from each other.' };
  }
  return { ok: true, statements: clean };
}

export function randomOrder(randomFn) {
  const rnd = randomFn || Math.random;
  const order = [0, 1, 2];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The statements as the guesser sees them: in display order.
export function displayStatements(set) {
  if (!set) return [];
  return set.order.map(i => set.statements[i]);
}

// Demo-mode (per-device) mutations, mirroring the API so the preview
// plays exactly like the shared game. `pick` is the display position.
export function applyLocalSet(state, user, statements, lie, at, randomFn) {
  const person = normalizePerson(user);
  if (person === 'Unknown') return { ok: false, error: 'Sign in as Alex or Chloe first.' };
  const checked = validateStatements(statements);
  if (!checked.ok) return checked;
  if (!Number.isInteger(lie) || lie < 0 || lie > 2) {
    return { ok: false, error: 'Pick which one is the lie.' };
  }
  const next = normalizeState(state);
  const mine = next.sets[person];
  if (mine && !mine.guessed) {
    return { ok: false, error: `${otherUser(person)} hasn't guessed your last one yet.` };
  }
  next.sets[person] = {
    statements: checked.statements,
    lie,
    order: randomOrder(randomFn),
    at: at || new Date().toISOString(),
    guessed: null
  };
  return { ok: true, state: next };
}

export function applyLocalGuess(state, user, pick, at) {
  const person = normalizePerson(user);
  if (person === 'Unknown') return { ok: false, error: 'Sign in as Alex or Chloe first.' };
  if (!Number.isInteger(pick) || pick < 0 || pick > 2) {
    return { ok: false, error: 'Tap one of the three to guess.' };
  }
  const next = normalizeState(state);
  const other = otherUser(person);
  const set = next.sets[other];
  if (!set) return { ok: false, error: `${other} hasn't written one yet — nudge them!` };
  if (set.guessed) return { ok: false, error: 'You already guessed this one.' };
  const correct = set.order[pick] === set.lie;
  set.guessed = { by: person, pick, correct, at: at || new Date().toISOString() };
  next.guesses = [...next.guesses, { by: person, about: other, pick, correct, at: set.guessed.at }]
    .slice(-50);
  if (correct) next.score[person] += 1;
  return { ok: true, state: next, correct, lieStatement: set.statements[set.lie] };
}

// --- Page wiring ---

if (typeof document !== 'undefined') {
  (function () {
    var storage = window.localStorage;
    var user = (storage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown';
    var other = otherUser(user);

    var demoNoteEl = document.getElementById('demoNote');
    var scoreEl = document.getElementById('scoreLine');
    var guessPanel = document.getElementById('guessPanel');
    var guessTitle = document.getElementById('guessTitle');
    var guessHint = document.getElementById('guessHint');
    var guessBtns = document.getElementById('guessBtns');
    var guessResult = document.getElementById('guessResult');
    var writePanel = document.getElementById('writePanel');
    var writeTitle = document.getElementById('writeTitle');
    var writeForm = document.getElementById('writeForm');
    var writeStatus = document.getElementById('writeStatus');
    var mySetView = document.getElementById('mySetView');
    var mySetList = document.getElementById('mySetList');
    var mySetNote = document.getElementById('mySetNote');
    var roundsEl = document.getElementById('roundsList');
    var roundsEmpty = document.getElementById('roundsEmpty');
    var statusEl = document.getElementById('pageStatus');

    var state = defaultState();
    var demoMode = false;
    var busy = false;
    var live = false;
    var socket = null;
    var reconnectTimer = null;
    var pingTimer = null;
    var LIVE_SESSION = '2000-01-05';

    function saveLocal() {
      try { storage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) {}
    }

    function loadLocal() {
      try {
        var raw = storage.getItem(LOCAL_KEY);
        return raw ? normalizeState(JSON.parse(raw)) : null;
      } catch (e) {
        return null;
      }
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
      if (writeStatus) writeStatus.textContent = text || '';
    }

    function awardTokens(amount) {
      try {
        fetch('/api/question-room', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'playful-award', user: user, amount: Math.min(amount, 50) })
        }).catch(function () {});
      } catch (e) {}
    }

    function render() {
      var me = user === 'Unknown' ? null : state.sets[user];
      var theirs = other ? state.sets[other] : null;

      if (scoreEl) {
        scoreEl.textContent = 'Alex ' + state.score.Alex + ' · Chloe ' + state.score.Chloe +
          ' correct guesses · ' + state.guesses.length + ' round' + (state.guesses.length === 1 ? '' : 's') + ' played';
      }

      // --- Guess their three ---
      if (guessPanel) {
        if (user === 'Unknown') {
          guessTitle.textContent = 'Sign in to play';
          guessHint.textContent = 'Sign in as Alex or Chloe to guess.';
          guessBtns.innerHTML = '';
          guessResult.hidden = true;
        } else if (!theirs) {
          guessTitle.textContent = 'Nothing to guess yet';
          guessHint.textContent = other + ' hasn\u2019t written their three yet — nudge them!';
          guessBtns.innerHTML = '';
          guessResult.hidden = true;
        } else if (theirs.guessed) {
          guessTitle.textContent = 'You guessed ' + other + '\u2019s three';
          guessHint.textContent = theirs.guessed.correct
            ? 'You got it right! The lie was: \u201c' + theirs.statements[theirs.lie] + '\u201d'
            : 'Not quite — the lie was: \u201c' + theirs.statements[theirs.lie] + '\u201d';
          renderGuessButtons(theirs, true);
          guessResult.hidden = true;
        } else {
          guessTitle.textContent = 'Spot ' + other + '\u2019s lie 🤥';
          guessHint.textContent = 'Two of these are true. One is a fib. Which one?';
          renderGuessButtons(theirs, false);
          guessResult.hidden = true;
        }
      }

      // --- Your three ---
      if (writePanel) {
        if (user === 'Unknown') {
          writeTitle.textContent = 'Write your three';
          writeForm.hidden = true;
          mySetView.hidden = true;
        } else if (!me) {
          writeTitle.textContent = 'Write your three ✍️';
          writeForm.hidden = false;
          mySetView.hidden = true;
        } else {
          writeTitle.textContent = 'Your three';
          writeForm.hidden = true;
          mySetView.hidden = false;
          mySetList.innerHTML = '';
          me.statements.forEach(function (s, i) {
            var li = document.createElement('li');
            li.textContent = s + (i === me.lie ? '  — your lie 🤥' : '  — true ✓');
            if (i === me.lie) li.className = 'is-lie';
            mySetList.appendChild(li);
          });
          mySetNote.textContent = me.guessed
            ? (me.guessed.correct
              ? other + ' spotted your lie! 🎉'
              : other + ' guessed wrong — your lie fooled them! 😄')
            : 'Waiting for ' + other + ' to guess…';
        }
      }

      // --- Recent rounds ---
      if (roundsEl) {
        roundsEl.innerHTML = '';
        var recent = state.guesses.slice(-5).reverse();
        roundsEmpty.hidden = recent.length > 0;
        recent.forEach(function (g) {
          var li = document.createElement('li');
          li.textContent = g.by + ' guessed ' + g.about + '\u2019s lie — ' +
            (g.correct ? 'right! 🎉' : 'wrong 😄');
          roundsEl.appendChild(li);
        });
      }
    }

    function renderGuessButtons(set, done) {
      guessBtns.innerHTML = '';
      displayStatements(set).forEach(function (text, displayIndex) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'guess-btn';
        btn.textContent = text;
        btn.disabled = done || busy;
        if (done && set.guessed) {
          var picked = set.guessed.pick === displayIndex;
          var isLie = set.order[displayIndex] === set.lie;
          if (isLie) btn.classList.add('is-lie');
          if (picked && !set.guessed.correct) btn.classList.add('is-wrong-pick');
          if (picked && set.guessed.correct) btn.classList.add('is-right-pick');
        }
        btn.addEventListener('click', function () { guess(displayIndex); });
        guessBtns.appendChild(btn);
      });
    }

    async function loadLiveState() {
      try {
        var res = await fetch('/api/question-room?view=two-truths&user=' + encodeURIComponent(user), { cache: 'no-store' });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Live game unavailable');
        state = normalizeState(data);
        saveLocal();
        demoMode = false;
        live = true;
        if (demoNoteEl) demoNoteEl.hidden = true;
        render();
        connect();
      } catch (e) {
        // The room has not been updated with the live game yet (or we are
        // offline): fall back to a per-device game so the page still
        // works to try out, and say so plainly.
        live = false;
        demoMode = true;
        state = loadLocal() || defaultState();
        if (demoNoteEl) demoNoteEl.hidden = false;
        render();
        setStatus('Playing on this device only for now — live play switches on once the room is updated.');
      }
    }

    function connect() {
      var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(protocol + '//' + location.host + '/api/question-room?user=' + encodeURIComponent(user) + '&sessionDate=' + LIVE_SESSION);
      socket.onmessage = function (event) {
        var message;
        try { message = JSON.parse(event.data); } catch (e) { return; }
        if (message.type === 'two-truths' && message.state) {
          state = normalizeState(message.state);
          saveLocal();
          render();
        }
      };
      socket.onopen = function () {
        clearTimeout(reconnectTimer);
        pingTimer = setInterval(function () { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' })); }, 25000);
      };
      socket.onclose = function () {
        clearInterval(pingTimer);
        reconnectTimer = setTimeout(connect, 2500);
      };
    }

    async function saveSet(statements, lie) {
      if (busy || user === 'Unknown') return;
      busy = true;
      setStatus('Saving your three…');
      if (demoMode) {
        var local = applyLocalSet(state, user, statements, lie);
        busy = false;
        if (!local.ok) { setStatus(local.error); render(); return; }
        state = local.state;
        saveLocal();
        render();
        setStatus('Saved! Hand the phone to ' + other + ' and let them guess. (Saved on this device only.)');
        return;
      }
      try {
        var res = await fetch('/api/question-room', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'two-truths-set', user: user, statements: statements, lie: lie })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not save your three');
        state = normalizeState(data);
        saveLocal();
        render();
        setStatus('Saved! ' + other + ' can guess now. 🤥');
      } catch (e) {
        setStatus(e.message || 'Could not save — try again.');
        render();
      } finally {
        busy = false;
      }
    }

    async function guess(displayIndex) {
      if (busy || user === 'Unknown') return;
      busy = true;
      setStatus('Checking…');
      if (demoMode) {
        var local = applyLocalGuess(state, user, displayIndex);
        busy = false;
        if (!local.ok) { setStatus(local.error); render(); return; }
        state = local.state;
        saveLocal();
        render();
        if (local.correct) {
          setStatus('You got it! 🎉 The lie was: \u201c' + local.lieStatement + '\u201d (+' + CORRECT_GUESS_TOKENS + ' tokens — on the live site)');
          if (guessResult) {
            guessResult.hidden = false;
            guessResult.textContent = 'You spotted the lie! 🎉';
          }
        } else {
          setStatus('Not quite! The lie was: \u201c' + local.lieStatement + '\u201d — nice try 😄');
          if (guessResult) {
            guessResult.hidden = false;
            guessResult.textContent = 'So close — that one was true!';
          }
        }
        return;
      }
      try {
        var res = await fetch('/api/question-room', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'two-truths-guess', user: user, pick: displayIndex })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not guess');
        var wasCorrect = data.correct;
        state = normalizeState(data);
        saveLocal();
        render();
        if (wasCorrect) {
          awardTokens(CORRECT_GUESS_TOKENS);
          setStatus('You got it! 🎉 The lie was: \u201c' + (data.lieStatement || '') + '\u201d (+' + CORRECT_GUESS_TOKENS + ' tokens)');
          if (guessResult) {
            guessResult.hidden = false;
            guessResult.textContent = 'You spotted the lie! 🎉';
          }
        } else {
          setStatus('Not quite! The lie was: \u201c' + (data.lieStatement || '') + '\u201d — nice try 😄');
          if (guessResult) {
            guessResult.hidden = false;
            guessResult.textContent = 'So close — that one was true!';
          }
        }
      } catch (e) {
        setStatus(e.message || 'Could not guess — try again.');
        render();
      } finally {
        busy = false;
      }
    }

    if (writeForm) {
      writeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var inputs = [1, 2, 3].map(function (n) {
          return document.getElementById('statement' + n);
        });
        var lieInput = writeForm.querySelector('input[name="lie"]:checked');
        var statements = inputs.map(function (el) { return el ? el.value : ''; });
        var lie = lieInput ? parseInt(lieInput.value, 10) : NaN;
        var checked = validateStatements(statements);
        if (!checked.ok) { setStatus(checked.error); return; }
        if (!Number.isInteger(lie) || lie < 0 || lie > 2) {
          setStatus('Tap the 🤥 next to the one that is the lie.');
          return;
        }
        saveSet(checked.statements, lie);
      });
    }

    // Last-known first: the saved game paints immediately, then the
    // live fetch refreshes it.
    var localState = loadLocal();
    if (localState) state = localState;
    render();
    loadLiveState();
  })();
}
