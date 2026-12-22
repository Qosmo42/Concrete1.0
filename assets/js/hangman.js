// Save the heart — a hangman game with the site's love words.
// Guess the word one letter at a time. Six wrong guesses and the heart
// breaks; save it and you earn 5 tokens. No timer, no rush — just the
// word, the keyboard, and the heart.
//
// The pure game logic is exported so tests/hangman.test.mjs can check it
// without a browser. The DOM wiring at the bottom only runs in a browser.

export const WORDS = ['HEART', 'SWEET', 'ANGEL', 'ADORE', 'HONEY', 'CANDY', 'SMILE', 'LOVED', 'DREAM', 'MAGIC', 'CHARM', 'ROSES', 'CUPID', 'DATES', 'PEACH', 'BLISS', 'TRUST', 'CRUSH', 'FLIRT', 'AMOUR', 'MUSHY', 'LOVES', 'SUGAR', 'BERRY', 'SUNNY', 'TULIP', 'DAISY', 'WALTZ', 'SONGS', 'HAPPY'];

export const MAX_WRONG = 6;
export const WIN_TOKENS = 5;

export function pickWord(random) {
  const r = random || Math.random;
  return WORDS[Math.floor(r() * WORDS.length)];
}

export function newGame(word) {
  return { word, guessed: new Set(), wrong: 0 };
}

// Returns 'correct', 'wrong', 'already', 'invalid', or 'over'.
export function guessLetter(state, letter) {
  if (!state || isOver(state)) return 'over';
  const ch = String(letter || '').toUpperCase();
  if (!/^[A-Z]$/.test(ch)) return 'invalid';
  if (state.guessed.has(ch)) return 'already';
  state.guessed.add(ch);
  if (state.word.includes(ch)) return 'correct';
  state.wrong += 1;
  return 'wrong';
}

export function maskedWord(state) {
  return state.word.split('').map((ch) => (state.guessed.has(ch) ? ch : '_')).join(' ');
}

export function isWon(state) {
  return state.word.split('').every((ch) => state.guessed.has(ch));
}

export function isLost(state) {
  return state.wrong >= MAX_WRONG;
}

export function isOver(state) {
  return isWon(state) || isLost(state);
}

export function wrongLetters(state) {
  return [...state.guessed].filter((ch) => !state.word.includes(ch));
}

export function livesLeft(state) {
  return Math.max(0, MAX_WRONG - state.wrong);
}

// ---- Browser wiring below: only runs where `document` exists. ----

if (typeof document !== 'undefined') {
  const user = (localStorage.getItem('charlotte-user') || 'Unknown').trim() || 'Unknown';

  const tokenEl = document.getElementById('tokenCount');
  const winsEl = document.getElementById('winCount');
  const streakEl = document.getElementById('streakCount');
  const bestStreakEl = document.getElementById('bestStreak');
  const savedEl = document.getElementById('wordsSaved');
  const bigHeartEl = document.getElementById('bigHeart');
  const pipsEl = document.getElementById('heartPips');
  const slotsEl = document.getElementById('wordSlots');
  const keyboardEl = document.getElementById('keyboard');
  const wrongEl = document.getElementById('wrongLetters');
  const statusEl = document.getElementById('status');
  const newWordBtn = document.getElementById('newWordBtn');

  let tokenBalance = 0;
  let pendingTokens = 0;
  let flushTimer = null;
  let wins = readNum('hangman-wins');
  let streak = readNum('hangman-streak');
  let bestStreak = readNum('hangman-best-streak');
  let state = null;
  let keys = {};

  function readNum(key) {
    try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveNum(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) {}
  }
  function updateTokenCount() { if (tokenEl) tokenEl.textContent = tokenBalance; }
  function flushTokens() {
    if (pendingTokens <= 0) return;
    const amount = pendingTokens;
    pendingTokens = 0;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    fetch('/api/question-room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'playful-award', user, amount: Math.min(amount, 50) }) })
      .then((r) => r.json())
      .then((j) => { if (j && j.state) { tokenBalance = (j.state.tokens && j.state.tokens[user]) || 0; updateTokenCount(); } })
      .catch(() => { pendingTokens += amount; }); // re-queue on failure
  }
  function scheduleFlush() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flushTokens, 800);
  }
  function addTokens(n) {
    tokenBalance += n;
    pendingTokens += n;
    updateTokenCount();
    scheduleFlush();
  }
  function loadTokens() {
    fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
      .then((r) => r.json())
      .then((s) => { tokenBalance = (s.tokens && s.tokens[user]) || 0; updateTokenCount(); })
      .catch(() => {});
  }
  window.addEventListener('beforeunload', flushTokens);

  function renderStats() {
    if (winsEl) winsEl.textContent = wins;
    if (streakEl) streakEl.textContent = streak;
    if (bestStreakEl) bestStreakEl.textContent = bestStreak;
    if (savedEl) savedEl.textContent = wins;
    updateTokenCount();
  }

  function renderHeart() {
    const lives = livesLeft(state);
    if (bigHeartEl) bigHeartEl.textContent = isWon(state) ? '💖' : isLost(state) ? '💔' : '💗';
    if (pipsEl) {
      pipsEl.textContent = '';
      for (let i = 0; i < MAX_WRONG; i++) {
        const pip = document.createElement('span');
        pip.textContent = i < lives ? '🩷' : '🤍';
        pip.setAttribute('aria-hidden', 'true');
        pipsEl.appendChild(pip);
      }
    }
  }

  function renderWord() {
    if (!slotsEl) return;
    slotsEl.textContent = '';
    state.word.split('').forEach((ch) => {
      const slot = document.createElement('span');
      slot.className = 'slot' + (state.guessed.has(ch) ? ' revealed' : '');
      slot.textContent = state.guessed.has(ch) ? ch : '';
      slotsEl.appendChild(slot);
    });
  }

  function renderKeys() {
    Object.values(keys).forEach((key) => {
      const ch = key.dataset.letter;
      key.disabled = isOver(state) || state.guessed.has(ch);
      key.classList.toggle('correct', state.guessed.has(ch) && state.word.includes(ch));
      key.classList.toggle('wrong', state.guessed.has(ch) && !state.word.includes(ch));
    });
  }

  function renderWrong() {
    const wrong = wrongLetters(state);
    if (wrongEl) wrongEl.textContent = wrong.length ? 'Wrong guesses: ' + wrong.join(' · ') : 'No wrong guesses yet — good luck!';
  }

  function render() {
    renderHeart();
    renderWord();
    renderKeys();
    renderWrong();
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function startGame() {
    let next = pickWord();
    if (state) { while (next === state.word) next = pickWord(); }
    state = newGame(next);
    setStatus('Guess a letter to start saving the heart.');
    render();
  }

  function onGuess(letter) {
    if (!state || isOver(state)) return;
    const result = guessLetter(state, letter);
    if (result === 'already' || result === 'invalid') return;
    render();
    if (isWon(state)) {
      wins += 1;
      streak += 1;
      if (streak > bestStreak) bestStreak = streak;
      saveNum('hangman-wins', wins);
      saveNum('hangman-streak', streak);
      saveNum('hangman-best-streak', bestStreak);
      addTokens(WIN_TOKENS);
      renderStats();
      setStatus(`You saved the heart! The word was ${state.word}. +${WIN_TOKENS} tokens 💖`);
    } else if (isLost(state)) {
      streak = 0;
      saveNum('hangman-streak', streak);
      renderStats();
      setStatus(`The heart broke… the word was ${state.word}. Tap “New word” to try again.`);
    } else if (result === 'wrong') {
      setStatus(`No ${letter} in there — ${livesLeft(state)} ${livesLeft(state) === 1 ? 'chance' : 'chances'} left.`);
    } else {
      setStatus(`Nice — ${letter} is in the word!`);
    }
  }

  ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach((letters) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'kb-row';
    letters.split('').forEach((ch) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'key';
      key.textContent = ch;
      key.dataset.letter = ch;
      key.setAttribute('aria-label', 'Guess letter ' + ch);
      key.addEventListener('click', () => onGuess(ch));
      keys[ch] = key;
      rowEl.appendChild(key);
    });
    keyboardEl.appendChild(rowEl);
  });

  document.addEventListener('keydown', (e) => {
    if (!state || isOver(state)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[a-zA-Z]$/.test(e.key)) onGuess(e.key.toUpperCase());
  });

  if (newWordBtn) newWordBtn.addEventListener('click', startGame);

  renderStats();
  loadTokens();
  startGame();
}
