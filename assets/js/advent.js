// Advent calendar — one little surprise a day until Christmas.
// Twenty-five doors, one for each day of December 2026. A door opens
// on its day and stays open after that. Each door hides a tiny
// surprise: a few tokens, a little note, something small to do
// together, or a game to play. Pure helpers are exported so tests can
// check the door dates, the surprise list and the saved state without
// a DOM. Opened doors are saved on this device only — each device
// keeps its own copy of the calendar.

export const ADVENT_YEAR = 2026;
export const DOOR_COUNT = 25;
export const STORAGE_KEY = 'advent-2026-opened';

// Token doors add to the same balance the games use (see
// /api/question-room playful-award, the same call Our Word makes).
export const TOKEN_CAP = 50;


const DECEMBER = 11; // Date#getMonth() index
const TOKEN_FLUSH_DELAY_MS = 800;

// One surprise per door. Kinds: tokens (adds tokens), note (a little
// message), do (a tiny thing to do together), game (opens a game page).
// Short, sweet and silly — nothing mean, nothing about kissing, nothing
// that needs knowing anyone else.
export const SURPRISES = [
  { day: 1, kind: 'tokens', tokens: 5, title: 'Day one! 🎄', text: 'The countdown begins — +5 tokens for opening the very first door.' },
  { day: 2, kind: 'do', title: 'Song swap 🎵', text: 'Send each other your favourite song today — the one you would play on repeat.' },
  { day: 3, kind: 'note', title: 'A little reminder 💛', text: 'Ordinary days feel special when you are spending them with your favourite person.' },
  { day: 4, kind: 'game', title: 'Four in a row 🔴', text: 'Play a round of Four in a row together — winner takes the bragging rights.', link: 'four-in-a-row.html' },
  { day: 5, kind: 'tokens', tokens: 5, title: '+5 tokens! 🪙', text: 'Five days in — +5 tokens for your Love store stash.' },
  { day: 6, kind: 'do', title: 'Silly selfie 📸', text: 'Take a silly selfie together today. Bonus points for the worst face.' },
  { day: 7, kind: 'note', title: 'Cosy thought ☕', text: 'Hot chocolate weather is better when you are sharing it with your favourite person.' },
  { day: 8, kind: 'game', title: 'Date spinner 🎡', text: 'Spin the Date spinner and let it pick your next date.', link: 'date-spinner.html' },
  { day: 9, kind: 'do', title: 'Best bit of today 💛', text: 'Tell each other your favourite thing about today.' },
  { day: 10, kind: 'tokens', tokens: 10, title: '+10 tokens! 🪙', text: 'Ten days in — +10 tokens. You are doing great at this countdown thing.' },
  { day: 11, kind: 'note', title: 'Quiet days 💛', text: 'You do not need a big occasion. A quiet day together is a good day.' },
  { day: 12, kind: 'game', title: 'Our Word 🔤', text: 'Play today’s Our Word together and compare your guesses.', link: 'our-word.html' },
  { day: 13, kind: 'do', title: 'Photo of the day 📷', text: 'Pick a photo from today and add it to the gallery, so future-you can find it.' },
  { day: 14, kind: 'note', title: 'Collectors 💛', text: 'Some people collect stamps. You two collect little moments — and this site is full of them.' },
  { day: 15, kind: 'tokens', tokens: 5, title: '+5 tokens! 🪙', text: 'Halfway through the countdown — +5 tokens, just because.' },
  { day: 16, kind: 'game', title: 'Would you rather 🤔', text: 'Answer today’s Would you rather — do you match?', link: 'would-you-rather.html' },
  { day: 17, kind: 'do', title: 'Tiny note ✉️', text: 'Leave each other a tiny note in Notes — just a line or two.' },
  { day: 18, kind: 'note', title: 'The best part 🎄', text: 'The best part of December is not the presents. It is who you are counting down with.' },
  { day: 19, kind: 'tokens', tokens: 5, title: '+5 tokens! 🪙', text: 'Nearly there now — +5 tokens for the home stretch.' },
  { day: 20, kind: 'game', title: 'Bubble Pop 🫧', text: 'Pop some bubbles together and see who gets the high score.', link: 'bubble-pop.html' },
  { day: 21, kind: 'do', title: 'Bucket list 🪣', text: 'Pick one thing from the bucket list to do together over the holidays.' },
  { day: 22, kind: 'note', title: 'Three sleeps 🎄', text: 'Three sleeps to go. The countdown is nearly done — but the fun is not.' },
  { day: 23, kind: 'game', title: 'Ball course 🎢', text: 'Build a ball course and race some balls down it.', link: 'ball-course.html' },
  { day: 24, kind: 'do', title: 'Next year ✨', text: 'Tell each other one thing you are looking forward to next year.' },
  { day: 25, kind: 'tokens', tokens: 10, title: 'Merry Christmas! 🎄', text: 'Christmas Day! +10 tokens. Merry Christmas, you two — go enjoy it together.' },
];

// The doors sit scrambled on the calendar, like a real one — the same
// order every time, so the layout is always comparable.
export const GRID_ORDER = [14, 3, 21, 8, 25, 1, 17, 6, 11, 23, 4, 19, 9, 2, 15, 24, 7, 12, 20, 5, 16, 10, 22, 13, 18];

export const KIND_EMOJI = { tokens: '🪙', note: '💌', do: '✨', game: '🎮' };

function toDate(now) {
  return now instanceof Date ? now : new Date(now);
}

function ascending(a, b) {
  return a - b;

}

// True when `d` falls in December of the advent year.
function isAdventMonth(d) {
  return d.getFullYear() === ADVENT_YEAR && d.getMonth() === DECEMBER;
}

export function surpriseForDay(day) {
  return SURPRISES.find(function (s) { return s.day === day; }) || null;
}

export function isValidDay(day) {
  return Number.isInteger(day) && day >= 1 && day <= DOOR_COUNT;
}

// A door opens on its day in December and stays open after that.
// Before December it is locked; after Christmas every door is open.
export function isDoorUnlocked(day, now) {
  if (!isValidDay(day)) return false;
  const d = toDate(now);
  if (Number.isNaN(d.getTime())) return false;
  if (d.getFullYear() > ADVENT_YEAR) return true;
  if (d.getFullYear() < ADVENT_YEAR) return false;
  if (d.getMonth() !== DECEMBER) return false;
  return d.getDate() >= day;
}

export function isToday(day, now) {
  const d = toDate(now);
  if (Number.isNaN(d.getTime())) return false;
  return isAdventMonth(d) && d.getDate() === day;
}

// What a locked door says: how long until it opens.
export function doorOpensLabel(day, now) {
  const d = toDate(now);
  const fallback = 'Opens ' + day + ' December';
  if (Number.isNaN(d.getTime()) || !isValidDay(day)) return fallback;
  if (isAdventMonth(d) && d.getDate() < day) {
    const remaining = day - d.getDate();
    return remaining === 1 ? 'Opens tomorrow' : 'Opens in ' + remaining + ' days';
  }
  return fallback;
}

// 'locked' | 'ready' | 'opened' for one door, given the saved opens.
export function doorState(day, now, opened) {
  if (!isDoorUnlocked(day, now)) return 'locked';
  if (Array.isArray(opened) && opened.indexOf(day) !== -1) return 'opened';
  return 'ready';
}

// Clean a saved opens list: only real day numbers, sorted, no repeats.
export function normalizeOpened(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch (e) {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const clean = [];

  for (const value of list) {
    const day = typeof value === 'number' ? value : parseInt(value, 10);
    if (isValidDay(day) && clean.indexOf(day) === -1) clean.push(day);
  }
  return clean.sort(ascending);
}

export function openDoor(opened, day, now) {
  const clean = normalizeOpened(opened);
  if (!isDoorUnlocked(day, now)) return clean;
  if (clean.indexOf(day) === -1) clean.push(day);
  return clean.sort(ascending);
}

export function totalTokens() {
  return SURPRISES.reduce(function (sum, s) {
    return sum + (s.kind === 'tokens' ? s.tokens : 0);
  }, 0);
}

if (typeof document !== 'undefined') {
  (function () {
    const user = localStorage.getItem('charlotte-user') || 'Alex';
    const gridEl = document.getElementById('adventGrid');
    const statusEl = document.getElementById('adventStatus');
    const countEl = document.getElementById('adventOpened');
    const dateEl = document.getElementById('adventDate');
    const tokenEl = document.getElementById('adventTokens');

    let opened = normalizeOpened(localStorage.getItem(STORAGE_KEY));
    let tokenBalance = 0;
    let pendingTokens = 0;
    let flushTimer = null;

    function saveOpened() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(opened));
      } catch (e) {
        /* storage unavailable */
      }
    }

    function balanceFrom(state) {
      return (state.tokens && state.tokens[user]) || 0;
    }

    function updateTokenCount() {
      if (tokenEl) tokenEl.textContent = tokenBalance;
    }

    function flushTokens() {
      if (pendingTokens <= 0) return;
      const amount = pendingTokens;
      pendingTokens = 0;
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      fetch('/api/question-room', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'playful-award',
          user: user,
          amount: Math.min(amount, TOKEN_CAP)
        })
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.state) {
            tokenBalance = balanceFrom(j.state);
            updateTokenCount();
          }
        })
        .catch(function () { pendingTokens += amount; }); // re-queue on failure
    }

    function scheduleFlush() {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = setTimeout(flushTokens, TOKEN_FLUSH_DELAY_MS);
    }

    function addTokens(n) {
      tokenBalance += n;
      pendingTokens += n;
      updateTokenCount();
      scheduleFlush();
    }

    function loadTokens() {
      fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          tokenBalance = balanceFrom(s);
          updateTokenCount();
        })
        .catch(function () {});
    }

    function statusText(now) {
      if (opened.length >= DOOR_COUNT) {
        return 'Every door is open — Merry Christmas! 🎄';
      }
      if (isAdventMonth(now)) {
        return opened.length === 0
          ? 'Door ' + now.getDate() + ' is ready — tap it to open today’s surprise.'
          : opened.length + ' of 25 doors open. Come back tomorrow for the next one.';
      }
      if (now.getFullYear() > ADVENT_YEAR) {
        return opened.length + ' of 25 doors open.';
      }
      return 'The first door opens on 1 December — come back then!';
    }

    function doorEmoji(state, surprise) {
      if (state === 'locked') return '🔒';
      if (state === 'opened') return KIND_EMOJI[surprise.kind] || '🎁';
      return '🎁';
    }

    function doorLabel(day, state, now) {
      if (state === 'locked') return 'Door ' + day + ' — ' + doorOpensLabel(day, now);
      return 'Door ' + day + (state === 'opened' ? ' — opened' : ' — open it');
    }

    function buildDoor(day, now) {
      const surprise = surpriseForDay(day);
      const state = doorState(day, now, opened);
      const todayClass = isToday(day, now) && state !== 'locked' ? ' is-today' : '';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'door is-' + state + todayClass;
      button.dataset.day = String(day);
      button.setAttribute('aria-label', doorLabel(day, state, now));
      const number = document.createElement('span');
      number.className = 'door-number';
      number.textContent = String(day);
      const emoji = document.createElement('span');
      emoji.className = 'door-emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = doorEmoji(state, surprise);
      button.append(number, emoji);
      button.addEventListener('click', function () { onDoorTap(day); });
      return button;
    }

    function render() {
      const now = new Date();
      if (dateEl) {
        dateEl.textContent = now.toLocaleDateString(undefined, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        });
      }
      if (countEl) countEl.textContent = opened.length;
      if (statusEl) statusEl.textContent = statusText(now);
      if (!gridEl) return;
      gridEl.innerHTML = '';
      for (const day of GRID_ORDER) {
        gridEl.appendChild(buildDoor(day, now));
      }
    }

    async function onDoorTap(day) {
      const now = new Date();
      const surprise = surpriseForDay(day);
      if (!surprise) return;
      if (!isDoorUnlocked(day, now)) {
        await window.siteDialog.alert(doorOpensLabel(day, now) + ' — a little patience!', {
          eyebrow: 'Door ' + day,
          title: 'Not yet!',
          confirmText: 'Got it'
        });
        return;
      }
      const firstOpen = opened.indexOf(day) === -1;
      if (firstOpen) {
        opened = openDoor(opened, day, now);
        saveOpened();
        if (surprise.kind === 'tokens') addTokens(surprise.tokens);
      }
      render();
      const went = await window.siteDialog.alert(surprise.text, {
        eyebrow: 'Door ' + day + ' · ' + day + ' December',
        title: surprise.title,
        confirmText: surprise.kind === 'game' ? 'Play it →' : 'Got it'
      });
      if (went && surprise.kind === 'game' && surprise.link) {
        location.href = surprise.link;
      }
    }

    loadTokens();
    window.addEventListener('beforeunload', flushTokens);
    render();
  })();
}
