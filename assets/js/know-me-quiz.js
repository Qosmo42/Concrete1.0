// Know me quiz — "How well do you know me?" Each person answers
// multiple-choice questions about the other person and is scored
// against the answers the other person set for themselves. A question
// the about-person has not answered yet is skipped, never guessed at.
// A perfect score earns 5 tokens, once per person per about-person,
// through the same playful-award call would-you-rather uses.
// Pure helpers are exported so tests can check them without a DOM.

export const PERFECT_TOKENS = 5;
export const AWARD_KEY = 'know-me-quiz-awarded-';
// Tokens only for a perfect score on at least this many questions —
// with one or two questions a perfect score is mostly a guess.
export const MIN_TOKENS_TOTAL = 3;

export function isTokenEligible(score, total) {
  return score === total && total >= MIN_TOKENS_TOTAL;
}

export const STARTER_QUESTIONS = [
  { id: 'q-alex-colour', text: "What is Alex's favourite colour?", options: ['Red', 'Blue', 'Green', 'Purple'], about: 'Alex' },
  { id: 'q-alex-holiday', text: "What is Alex's dream holiday?", options: ['Beach resort', 'Mountain cabin', 'City adventure', 'Road trip'], about: 'Alex' },
  { id: 'q-alex-food', text: "What is Alex's favourite food?", options: ['Pizza', 'Pasta', 'Sushi', 'Burgers'], about: 'Alex' },
  { id: 'q-alex-song', text: "What kind of song is Alex's go-to right now?", options: ['Something pop', 'Something K-pop', 'Something chill', 'Something old-school'], about: 'Alex' },
  { id: 'q-chloe-movie', text: "What is Chloe's favourite kind of movie?", options: ['A comedy', 'A romance', 'An action film', 'An animated film'], about: 'Chloe' },
  { id: 'q-chloe-pizza', text: "What is Chloe's best pizza topping?", options: ['Pepperoni', 'Ham & pineapple', 'Mushroom', 'Extra cheese'], about: 'Chloe' },
  { id: 'q-chloe-pet', text: "What is Chloe's dream pet?", options: ['Dog', 'Cat', 'Rabbit', 'Axolotl'], about: 'Chloe' },
  { id: 'q-chloe-season', text: "What is Chloe's favourite season?", options: ['Summer', 'Autumn', 'Winter', 'Spring'], about: 'Chloe' }
];

export function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' ? value : 'Unknown';
}

export function isOptionIndex(value) {
  return Number.isInteger(value) && value >= 0 && value <= 3;
}

// Questions about one person, in store order.
export function questionsAbout(questions, about) {
  const list = Array.isArray(questions) ? questions : [];
  return list.filter(q => q && q.about === about);
}

// Questions the about-person has answered — the only ones a quiz
// can ask. The rest are skipped, with a note saying so. `answered`
// maps each person to the ids of the questions they have answered;
// the server never sends the other person's answer values.
export function answeredQuestions(questions, answered, about) {
  const ids = answered && typeof answered === 'object' ? answered[about] || [] : [];
  return questionsAbout(questions, about).filter(q => ids.includes(q.id));
}

export function unansweredQuestions(questions, answered, about) {
  const ids = answered && typeof answered === 'object' ? answered[about] || [] : [];
  return questionsAbout(questions, about).filter(q => !ids.includes(q.id));
}

// Score a set of picks against the about-person's stored answers.
// Only answered questions count; unanswered ones are never scored.
export function scorePicks(questions, answers, about, picks) {
  const mine = answers && typeof answers === 'object' ? answers[about] || {} : {};
  const answered = { [about]: Object.keys(mine).filter(id => isOptionIndex(mine[id])) };
  const asked = answeredQuestions(questions, answered, about);
  let score = 0;
  for (const q of asked) {
    if (picks && picks[q.id] === mine[q.id]) score += 1;
  }
  return { score, total: asked.length };
}

// Best score per (user, about) pair, newest attempt winning a tie
// on the score — retakes count, but only the best is kept. Ratios
// are compared, so 3/3 beats 4/6; on an equal ratio the newer
// attempt wins.
export function bestScores(attempts) {
  const best = {};
  const list = Array.isArray(attempts) ? attempts : [];
  for (const a of list) {
    if (!a || normalizePerson(a.user) === 'Unknown' || normalizePerson(a.about) === 'Unknown') continue;
    if (a.user === a.about) continue;
    if (!Number.isInteger(a.score) || !Number.isInteger(a.total) || a.total <= 0) continue;
    if (a.score < 0 || a.score > a.total) continue;
    const key = `${a.user}|${a.about}`;
    if (!best[key] || a.score * best[key].total >= best[key].score * a.total) {
      best[key] = { user: a.user, about: a.about, score: a.score, total: a.total, at: a.at || null };
    }
  }
  return best;
}

// Is this question valid to add — text plus exactly four options,
// all non-empty, about the person adding it?
export function isValidQuestion(text, options, about, by) {
  if (normalizePerson(about) === 'Unknown' || normalizePerson(by) === 'Unknown') return false;
  if (about !== by) return false;
  if (typeof text !== 'string' || text.trim() === '') return false;
  if (!Array.isArray(options) || options.length !== 4) return false;
  if (!options.every(o => typeof o === 'string' && o.trim() !== '')) return false;
  // Two identical options would make the right answer ambiguous.
  return new Set(options.map(o => o.trim())).size === options.length;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Browser wiring: set my answers, add a question, take the quiz. ---
if (typeof document !== 'undefined' && typeof fetch !== 'undefined') {
  (function initKnowMeQuiz() {
    let storedUser = null;
    try { storedUser = localStorage.getItem('charlotte-user'); } catch (e) { storedUser = null; }
    const user = storedUser || 'Unknown';
    const other = user === 'Alex' ? 'Chloe' : user === 'Chloe' ? 'Alex' : 'Unknown';

    const myAnswersEl = document.getElementById('quizMyAnswers');
    const myStatusEl = document.getElementById('quizMyStatus');
    const addForm = document.getElementById('quizAddForm');
    const addStatusEl = document.getElementById('quizAddStatus');
    const takeButtonsEl = document.getElementById('quizTakeButtons');
    const takeSectionEl = document.getElementById('quizTake');
    const takeTitleEl = document.getElementById('quizTakeTitle');
    const takeNoteEl = document.getElementById('quizTakeNote');
    const takeFormEl = document.getElementById('quizTakeForm');
    const takeQuestionsEl = document.getElementById('quizTakeQuestions');
    const takeStatusEl = document.getElementById('quizTakeStatus');
    const takeSubmitEl = document.getElementById('quizTakeSubmit');
    const resultEl = document.getElementById('quizResult');
    const scoresEl = document.getElementById('quizScores');
    const tokenEl = document.getElementById('quizTokens');
    if (!myAnswersEl || !takeButtonsEl) return;

    let store = { questions: [], answers: { Alex: {}, Chloe: {} }, answered: { Alex: [], Chloe: [] }, attempts: [] };
    let quizAbout = null;
    let tokenBalance = 0;

    function loadTokens() {
      if (user === 'Unknown') return;
      const LK = (typeof window !== 'undefined' && window.ChloeLastKnown) || null;
      if (LK) {
        LK.loadJson('/api/question-room?view=playful-state', 'playful-tokens', {
          onData: function (state) {
            tokenBalance = (state.tokens && state.tokens[user]) || 0;
            if (tokenEl) tokenEl.textContent = tokenBalance;
          },
          onOffline: function () {}
        });
        return;
      }
      fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          tokenBalance = (s.tokens && s.tokens[user]) || 0;
          if (tokenEl) tokenEl.textContent = tokenBalance;
        })
        .catch(function () {});
    }

    // A perfect score earns 5 tokens, once per person per
    // about-person. The award is this quiz's own once-only flag
    // (know-me-quiz-awarded-<user>-<about>); the playful-award call
    // itself is the same one would-you-rather uses. Resolves to
    // 'awarded', 'already' or 'failed' — the flag stays unset when
    // the call fails, so it retries the next time a perfect score
    // lands. An in-flight award is shared, so two quick perfect
    // results cannot both POST.
    const awarding = {};
    function awardPerfectTokens(about) {
      if (user === 'Unknown') return Promise.resolve('failed');
      const flag = AWARD_KEY + user + '-' + about;
      try {
        if (localStorage.getItem(flag)) return Promise.resolve('already');
      } catch (e) { return Promise.resolve('failed'); }
      if (awarding[flag]) return awarding[flag];
      const pending = fetch('/api/question-room', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'playful-award', user: user, amount: PERFECT_TOKENS })
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.state) {
            tokenBalance = j.state.tokens[user] || 0;
            if (tokenEl) tokenEl.textContent = tokenBalance;
            try { localStorage.setItem(flag, '1'); } catch (e) {}
            return 'awarded';
          }
          return 'failed';
        })
        .catch(function () { return 'failed'; });
      awarding[flag] = pending;
      pending.then(function () { delete awarding[flag]; }, function () { delete awarding[flag]; });
      return pending;
    }

    function renderMyAnswers() {
      if (user === 'Unknown') {
        myAnswersEl.innerHTML = '<p class="muted">Sign in first, then set your answers here.</p>';
        return;
      }
      const mine = questionsAbout(store.questions, user);
      const mySet = (store.answers && store.answers[user]) || {};
      if (!mine.length) {
        myAnswersEl.innerHTML = '<p class="muted">No questions about you yet — add one below.</p>';
        return;
      }
      myAnswersEl.innerHTML = mine.map(function (q) {
        const picked = mySet[q.id];
        const buttons = q.options.map(function (opt, i) {
          const selected = picked === i ? ' aria-pressed="true" class="option selected"' : ' aria-pressed="false" class="option"';
          return `<button type="button"${selected} data-qid="${escapeHtml(q.id)}" data-index="${i}">${escapeHtml(opt)}</button>`;
        }).join('');
        const state = isOptionIndex(picked)
          ? `<p class="muted">Your answer: ${escapeHtml(q.options[picked])}</p>`
          : '<p class="muted">Not answered yet — tap your answer below.</p>';
        return `<article class="quiz-question"><h3>${escapeHtml(q.text)}</h3><div class="options">${buttons}</div>${state}</article>`;
      }).join('');
      myAnswersEl.querySelectorAll('button.option').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          const qid = btn.getAttribute('data-qid');
          const index = Number(btn.getAttribute('data-index'));
          btn.disabled = true;
          if (myStatusEl) myStatusEl.textContent = 'Saving your answer…';
          try {
            await post({ action: 'answer', about: user, by: user, id: qid, optionIndex: index });
            if (myStatusEl) myStatusEl.textContent = 'Saved — that is the answer the quiz scores against.';
            // post() re-rendered the buttons, so the tapped one is a
            // new element — move focus back to it.
            try {
              const next = myAnswersEl.querySelector(`button[data-qid="${CSS.escape(qid)}"][data-index="${index}"]`);
              if (next) next.focus();
            } catch (e) {}
          } catch (e) {
            if (myStatusEl) myStatusEl.textContent = e.message || 'Could not save it';
          } finally {
            btn.disabled = false;
          }
        });
      });
    }

    function renderScores() {
      const best = bestScores(store.attempts);
      const pairs = [
        { user: 'Alex', about: 'Chloe' },
        { user: 'Chloe', about: 'Alex' }
      ];
      if (!scoresEl) return;
      scoresEl.innerHTML = pairs.map(function (pair) {
        const entry = best[`${pair.user}|${pair.about}`];
        const text = entry
          ? `${entry.score}/${entry.total}`
          : 'No quiz taken yet';
        const who = pair.user === user ? `${pair.user} (you)` : pair.user;
        return `<div class="score-card"><p class="score-who">${escapeHtml(who)} on ${escapeHtml(pair.about)}</p><p class="score-value">${escapeHtml(text)}</p></div>`;
      }).join('');
    }

    function renderTakeButtons() {
      if (user === 'Unknown' || other === 'Unknown') {
        takeButtonsEl.innerHTML = '<p class="muted">Sign in first, then pick who the quiz is about.</p>';
        return;
      }
      // Only the other person can be quizzed — quizzing yourself
      // would only fail server-side after the whole form is filled in.
      takeButtonsEl.innerHTML =
        `<button class="button" type="button" data-about="${escapeHtml(other)}">Answer about ${escapeHtml(other)}</button>`;
      takeButtonsEl.querySelectorAll('button[data-about]').forEach(function (btn) {
        btn.addEventListener('click', function () { startQuiz(btn.getAttribute('data-about')); });
      });
    }

    async function startQuiz(about) {
      quizAbout = about;
      if (resultEl) resultEl.innerHTML = '';
      // Re-read the store first: the other person may have answered
      // or added a question since this page loaded, and the server
      // scores against what is answered now.
      if (takeStatusEl) takeStatusEl.textContent = 'Loading the latest questions…';
      let loaded = false;
      try { loaded = await load(); } catch (e) { loaded = false; }
      if (!loaded) {
        if (takeSectionEl) takeSectionEl.hidden = true;
        return;
      }
      const asked = answeredQuestions(store.questions, store.answered, about);
      const skipped = unansweredQuestions(store.questions, store.answered, about);
      if (takeTitleEl) takeTitleEl.textContent = `How well do you know ${about}?`;
      if (takeNoteEl) {
        takeNoteEl.textContent = skipped.length
          ? `${about} hasn't answered ${skipped.length} question${skipped.length === 1 ? '' : 's'} yet — ${skipped.length === 1 ? 'it is' : 'they are'} skipped for now: ${skipped.map(q => q.text).join('; ')}`
          : '';
      }
      if (!asked.length) {
        if (takeQuestionsEl) takeQuestionsEl.innerHTML = `<p class="muted">${escapeHtml(about)} hasn't answered any questions yet — ask them to set their answers first.</p>`;
        if (takeSubmitEl) takeSubmitEl.hidden = true;
      } else {
        if (takeQuestionsEl) {
          takeQuestionsEl.innerHTML = asked.map(function (q, qi) {
            const buttons = q.options.map(function (opt, i) {
              return `<label class="option"><input type="radio" name="q-${escapeHtml(q.id)}" value="${i}" required> ${escapeHtml(opt)}</label>`;
            }).join('');
            return `<fieldset class="quiz-question"><legend>${qi + 1}. ${escapeHtml(q.text)}</legend><div class="options">${buttons}</div></fieldset>`;
          }).join('');
        }
        if (takeSubmitEl) { takeSubmitEl.hidden = false; takeSubmitEl.disabled = false; }
      }
      if (takeSectionEl) takeSectionEl.hidden = false;
      if (takeStatusEl) takeStatusEl.textContent = '';
      if (takeSectionEl) takeSectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function render() {
      renderMyAnswers();
      renderScores();
      renderTakeButtons();
    }

    function loadError(message) {
      const text = message && message.indexOf('The quiz could not load') === 0
        ? message
        : `The quiz could not load — ${message || 'it may need the live site, not this preview.'}`;
      const html = `<p class="muted">${escapeHtml(text)}</p>` +
        '<button class="button secondary" type="button" data-quiz-retry>Try again</button>';
      if (myAnswersEl) myAnswersEl.innerHTML = html;
      if (scoresEl) scoresEl.innerHTML = html;
      if (takeButtonsEl) takeButtonsEl.innerHTML = html;
      document.querySelectorAll('[data-quiz-retry]').forEach(function (btn) {
        btn.addEventListener('click', function () { load(); });
      });
    }

    async function load() {
      try {
        const res = await fetch('/api/know-me-quiz?user=' + encodeURIComponent(user), { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Could not load the quiz');
        store = {
          questions: Array.isArray(json.questions) ? json.questions : [],
          answers: json.answers || { Alex: {}, Chloe: {} },
          answered: json.answered || { Alex: [], Chloe: [] },
          attempts: Array.isArray(json.attempts) ? json.attempts : []
        };
      } catch (e) {
        loadError(e.message);
        return false;
      }
      render();
      return true;
    }

    async function post(payload) {
      const res = await fetch('/api/know-me-quiz', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save');
      if (Array.isArray(json.questions)) store.questions = json.questions;
      if (json.answers) store.answers = json.answers;
      if (json.answered) store.answered = json.answered;
      if (Array.isArray(json.attempts)) store.attempts = json.attempts;
      render();
      return json;
    }

    const addAnswerSelect = document.getElementById('quizAddAnswer');
    // The "which one is your answer?" select shows the option text
    // as it is typed, so the choice is never just "Option 1–4".
    function syncAddAnswerLabels() {
      if (!addAnswerSelect) return;
      [1, 2, 3, 4].forEach(function (n) {
        const input = document.getElementById('quizAddOption' + n);
        const label = (input && input.value.trim()) || ('Option ' + n);
        if (addAnswerSelect.options[n - 1]) addAnswerSelect.options[n - 1].textContent = label;
      });
    }

    if (addForm) {
      [1, 2, 3, 4].forEach(function (n) {
        const input = document.getElementById('quizAddOption' + n);
        if (input) input.addEventListener('input', syncAddAnswerLabels);
      });
      addForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const text = document.getElementById('quizAddText').value.trim();
        const options = [1, 2, 3, 4].map(function (n) {
          return document.getElementById('quizAddOption' + n).value.trim();
        });
        const answerIndex = Number(document.getElementById('quizAddAnswer').value);
        if (!isValidQuestion(text, options, user, user)) {
          if (addStatusEl) addStatusEl.textContent = 'Write a question with four different options first.';
          return;
        }
        if (!isOptionIndex(answerIndex)) {
          if (addStatusEl) addStatusEl.textContent = 'Pick which option is your answer.';
          return;
        }
        const submit = addForm.querySelector('button[type="submit"]');
        if (submit) submit.disabled = true;
        if (addStatusEl) addStatusEl.textContent = 'Adding your question…';
        try {
          await post({ action: 'add-question', about: user, by: user, text, options, optionIndex: answerIndex });
          addForm.reset();
          syncAddAnswerLabels();
          if (addStatusEl) addStatusEl.textContent = 'Question added — and your answer is set.';
        } catch (e) {
          if (addStatusEl) addStatusEl.textContent = e.message || 'Could not add it';
        } finally {
          if (submit) submit.disabled = false;
        }
      });
    }

    if (takeFormEl) {
      takeFormEl.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!quizAbout) return;
        const asked = answeredQuestions(store.questions, store.answered, quizAbout);
        const picks = {};
        let missing = 0;
        for (const q of asked) {
          const picked = takeFormEl.querySelector(`input[name="q-${CSS.escape(q.id)}"]:checked`);
          if (!picked) { missing += 1; continue; }
          picks[q.id] = Number(picked.value);
        }
        if (missing) {
          if (takeStatusEl) takeStatusEl.textContent = `Answer all ${asked.length} questions first — ${missing} left.`;
          return;
        }
        if (takeSubmitEl) takeSubmitEl.disabled = true;
        if (takeStatusEl) takeStatusEl.textContent = 'Checking your answers…';
        try {
          const json = await post({ action: 'attempt', user, about: quizAbout, picks });
          const score = json.score;
          const total = json.total;
          const perfect = score === total && total > 0;
          let awardNote = '';
          if (perfect && isTokenEligible(score, total)) {
            const outcome = await awardPerfectTokens(quizAbout);
            if (outcome === 'awarded') awardNote = ` +${PERFECT_TOKENS} tokens 🪙`;
            else if (outcome === 'already') awardNote = ' (You already earned the tokens for this one.)';
            else awardNote = ' (The tokens could not be added this time — they will be tried again next time.)';
          } else if (perfect) {
            awardNote = ` (Answer at least ${MIN_TOKENS_TOTAL} questions to earn tokens.)`;
          }
          if (resultEl) {
            resultEl.innerHTML = `<p class="score-value">${escapeHtml(score)}/${escapeHtml(total)}</p>` +
              `<p>${perfect ? `Perfect score — you know ${escapeHtml(quizAbout)} so well!${escapeHtml(awardNote)}` : `You got ${escapeHtml(score)} out of ${escapeHtml(total)} about ${escapeHtml(quizAbout)}.`}</p>` +
              `<button class="button secondary" type="button" id="quizRetake">Take it again</button>`;
            const retake = document.getElementById('quizRetake');
            if (retake) retake.addEventListener('click', function () { startQuiz(quizAbout); });
            resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          // The answers are in — keep the form locked until "Take it
          // again", so the same picks cannot be resubmitted.
          takeFormEl.querySelectorAll('input').forEach(function (input) { input.disabled = true; });
          if (takeStatusEl) takeStatusEl.textContent = '';
        } catch (e) {
          if (takeStatusEl) takeStatusEl.textContent = e.message || 'Could not save your score';
          if (takeSubmitEl) takeSubmitEl.disabled = false;
        }
      });
    }

    loadTokens();
    load();
  })();
}
