// Question of the day — one little question every day, answered by
// both of us. The question rotates by Perth date, so both phones always
// see the same question. Pure helpers are exported so tests can check
// them without a DOM.

export const QUESTIONS = [
  "What's your favourite memory of us so far?",
  'If we could teleport anywhere right now, where would we go?',
  "What's one small thing I did lately that made you smile?",
  'What song reminds you of us?',
  "What's something you're looking forward to doing together?",
  'If we had a whole free day together, how would we spend it?',
  "What's your favourite thing about us?",
  'What food should we try making together next?',
  "What's the funniest thing that's happened to us?",
  'If we were characters in a movie, which movie would it be?',
  "What's one thing you want to learn together?",
  'What does our perfect lazy day look like?',
  "What's a place you dream of visiting with me?",
  "What's your favourite photo of us, and why?",
  'If you could give us a superpower as a couple, what would it be?',
  "What's something I do that always makes you laugh?",
  'What are you most proud of us for?',
  'If we opened a little shop together, what would we sell?',
  "What's your favourite way to spend time with me?",
  "What's one thing you want us to do before the end of the year?",
  'What nickname would you give me if you had to pick a new one?',
  "What's the best gift you've ever got from me?",
  'If we could relive one day together, which would it be?',
  "What's something new you'd like us to try?",
  "What's your favourite thing about today?",
  'What would our dream house look like?',
  "What's a little tradition we should start?",
  'If we were animals, what would we be?',
  "What's your favourite meal we've shared?",
  'What do you miss most when we\'re apart?',
  "What's one thing you're grateful for today?",
  'If we wrote a book about us, what would the title be?',
  "What's your favourite season to spend with me, and why?",
  "What's something you're excited about right now?",
  'If we could have dinner with anyone, who would it be?',
  "What's the kindest thing someone has done for you lately?"
];

// First day the feature exists; the rotation counts from here.
export const EPOCH_DATE = '2026-12-16';

// Perth calendar date for a Date, as YYYY-MM-DD.
export function perthDateKey(date) {
  const when = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(when.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(when);
}

export function isDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// Whole days from the epoch to a YYYY-MM-DD key; negative before it.
export function daysSinceEpoch(dateKey) {
  if (!isDateKey(dateKey)) return 0;
  const [y, m, d] = dateKey.split('-').map(Number);
  const epoch = Date.UTC(2026, 11, 16);
  return Math.round((Date.UTC(y, m - 1, d) - epoch) / 86400000);
}

// The question for a Perth date key. Same date, same question, on
// both phones — and it only changes at midnight Perth time.
export function questionForDateKey(dateKey) {
  const index = ((daysSinceEpoch(dateKey) % QUESTIONS.length) + QUESTIONS.length) % QUESTIONS.length;
  return QUESTIONS[index];
}

export function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

// Slice by code point, so an emoji at the limit is dropped whole
// instead of being cut in half into a replacement character.
function truncate(value, max) {
  const chars = [...String(value || '')];
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('');
}

export function cleanAnswer(value) {
  return truncate(String(value || '').trim(), 500);
}

// Find a day entry by date, or null.
export function findDay(days, dateKey) {
  const list = Array.isArray(days) ? days : [];
  return list.find(day => day && day.date === dateKey) || null;
}

// Answer for one person on one day, or null.
export function answerFor(days, dateKey, person) {
  const day = findDay(days, dateKey);
  if (!day || !Array.isArray(day.answers)) return null;
  return day.answers.find(a => a && a.by === person) || null;
}

// Set (or replace) one person's answer for a date. Returns a new
// array, never mutates. The day's question is fixed the first time
// the day is created, so both phones agree on it.
export function upsertAnswer(days, dateKey, question, person, text) {
  const list = Array.isArray(days) ? days.map(day => ({
    ...day,
    answers: Array.isArray(day.answers) ? day.answers.map(a => ({ ...a })) : []
  })) : [];
  const clean = cleanAnswer(text);
  if (!isDateKey(dateKey) || !clean || normalizePerson(person) === 'Unknown') return list;
  let day = list.find(d => d && d.date === dateKey);
  if (!day) {
    day = { date: dateKey, question: truncate(String(question || '').trim(), 300) || questionForDateKey(dateKey), answers: [] };
    list.push(day);
  }
  const at = new Date().toISOString();
  const existing = day.answers.find(a => a && a.by === person);
  if (existing) {
    existing.text = clean;
    existing.at = at;
  } else {
    day.answers.push({ by: person, text: clean, at });
  }
  return list;
}

// Remove one person's answer for a date. Returns a new array, never
// mutates. The day entry stays, even with no answers left, so the
// question it asked is not lost.
export function removeAnswer(days, dateKey, person) {
  const list = Array.isArray(days) ? days.map(day => ({
    ...day,
    answers: Array.isArray(day.answers) ? [...day.answers] : []
  })) : [];
  const day = list.find(d => d && d.date === dateKey);
  if (!day) return list;
  day.answers = day.answers.filter(a => a && a.by !== person);
  return list;
}

// Past days with at least one answer, newest first. Only days
// before today count — a future-dated day is not a past day.
export function pastDays(days, todayKey) {
  const list = Array.isArray(days) ? [...days] : [];
  return list
    .filter(day => day && day.date && day.date < todayKey && Array.isArray(day.answers) && day.answers.length > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAnswerDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// --- Browser wiring: today's question, answer it, read each other's. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initDailyQuestion() {
    const user = localStorage.getItem('charlotte-user') || 'Unknown';
    const questionEl = document.getElementById('dailyQuestion');
    const dateEl = document.getElementById('dailyQuestionDate');
    const answersEl = document.getElementById('dailyAnswers');
    const form = document.getElementById('dailyAnswerForm');
    const input = document.getElementById('dailyAnswerInput');
    const submitButton = document.getElementById('dailyAnswerButton');
    const statusEl = document.getElementById('dailyAnswerStatus');
    const pastEl = document.getElementById('dailyPast');
    const removeButton = document.getElementById('dailyRemoveButton');
    if (!questionEl || !form) return;

    const todayKey = perthDateKey(new Date());
    const todayQuestion = questionForDateKey(todayKey);
    questionEl.textContent = todayQuestion;
    if (dateEl) {
      dateEl.textContent = new Date().toLocaleDateString(undefined, {
        timeZone: 'Australia/Perth',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    }

    let days = [];

    function answerCard(answer, who) {
      if (!answer) {
        return `<div class="answer-card empty"><p class="answer-who">${escapeHtml(who)}</p><p class="answer-text muted">Hasn't answered yet — maybe give them a nudge.</p></div>`;
      }
      const when = answer.at ? ` · ${escapeHtml(formatAnswerDate(answer.at))}` : '';
      return `<div class="answer-card"><p class="answer-who">${escapeHtml(who)}${who === user ? ' (you)' : ''}${when}</p><p class="answer-text">${escapeHtml(answer.text)}</p></div>`;
    }

    function renderToday() {
      const mine = answerFor(days, todayKey, user);
      const other = user === 'Alex' ? 'Chloe' : 'Alex';
      const theirs = answerFor(days, todayKey, other);
      if (answersEl) {
        answersEl.innerHTML = answerCard(mine, user) + answerCard(theirs, other);
      }
      if (mine && input && input.value.trim() === '') input.value = mine.text;
      if (submitButton) submitButton.textContent = mine ? 'Update my answer' : 'Send my answer';
      if (removeButton) removeButton.hidden = !mine;
    }

    function renderPast() {
      if (!pastEl) return;
      const past = pastDays(days, todayKey);
      if (!past.length) {
        pastEl.innerHTML = '<p class="muted">No past questions yet — come back tomorrow and today will be here.</p>';
        return;
      }
      pastEl.innerHTML = past.map(day => {
        const alex = (day.answers || []).find(a => a && a.by === 'Alex');
        const chloe = (day.answers || []).find(a => a && a.by === 'Chloe');
        const when = day.date ? formatAnswerDate(`${day.date}T12:00:00+08:00`) : '';
        return `<article class="past-day">
          <h3>${escapeHtml(day.question || questionForDateKey(day.date))}</h3>
          <p class="past-date">${escapeHtml(when)}</p>
          ${answerCard(alex, 'Alex')}
          ${answerCard(chloe, 'Chloe')}
        </article>`;
      }).join('');
    }

    function render() {
      renderToday();
      renderPast();
    }

    async function load() {
      try {
        const res = await fetch('/api/daily-questions', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Could not load the answers');
        days = Array.isArray(json.items) ? json.items : [];
      } catch (e) {
        if (answersEl) {
          answersEl.innerHTML = `<p class="muted">The answers could not load — ${escapeHtml(e.message || 'it may need the live site, not this preview.')}</p>`;
        }
        return;
      }
      render();
    }

    async function post(payload) {
      const res = await fetch('/api/daily-questions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save');
      if (Array.isArray(json.items)) days = json.items;
      render();
      return json;
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) {
        statusEl.textContent = 'Write your answer first.';
        return;
      }
      submitButton.disabled = true;
      statusEl.textContent = 'Sending your answer…';
      try {
        await post({ action: 'answer', date: todayKey, question: todayQuestion, text, answeredBy: user });
        statusEl.textContent = 'Answer saved — now peek at the other side.';
      } catch (e) {
        statusEl.textContent = e.message || 'Could not save it';
      } finally {
        submitButton.disabled = false;
      }
    });

    if (removeButton) {
      removeButton.addEventListener('click', async () => {
        const confirmed = await window.siteDialog.confirm('Remove your answer to today\u2019s question?', {
          title: 'Remove your answer?',
          confirmText: 'Remove it',
          cancelText: 'Keep it',
          danger: true
        });
        if (!confirmed) return;
        try {
          await post({ action: 'remove', date: todayKey, answeredBy: user });
          input.value = '';
          statusEl.textContent = 'Answer removed.';
        } catch (e) {
          statusEl.textContent = e.message || 'Could not remove it';
        }
      });
    }

    load();
  })();
}
