'use strict';
const panel = byId('playground');
const dialog = byId('editor');
const fields = byId('lines');
const language = byId('language');
let sample, result, clock, verified;
let sampleSource = 'example';
const phraseCount = count => count + (count === 1 ? ' phrase' : ' phrases');
const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)');
function phraseRow(chunk, style) {
  const row = document.createElement('li');
  row.className = style;
  const number = document.createElement('small');
  number.textContent = String(chunk.index + 1).padStart(2, '0');
  const text = document.createElement('span');
  text.textContent = chunk.text;
  row.append(number, text);
  if (chunk.pin) {
    row.insertAdjacentHTML('beforeend', icon('pin'));
    row.title = 'Pinned to preserve intent';
    row.setAttribute('aria-label',chunk.text + ' (pinned)');
  }
  return row;
}
function renderRows(remaining, active) {
  const all = sample.chunks.map((chunk,index) => ({...chunk,index}));
  const kept = new Set(remaining.map(c => c.index));
  const saving = all.length - remaining.length;
  byId('original-count').textContent = phraseCount(all.length);
  byId('reduced-count').textContent = phraseCount(remaining.length);
  byId('savings').textContent = saving ? Math.round(100*saving/all.length)+'% fewer' : '';
  byId('original').replaceChildren(...all.map(c =>
    phraseRow(c, c.index === active ? 'active' : kept.has(c.index) ? 'kept' : 'trimmed')));
  byId('reduced').replaceChildren(...remaining.map(c => phraseRow(c,'kept')));
}
function state(title, summary, type = '') {
  byId('state').className = type;
  byId('state').textContent = title;
  byId('summary').textContent = summary;
}
function showObserved(value) {
  byId('expected').textContent = sample.expected.day;
  byId('actual').textContent = value ?? 'null';
  byId('actual').classList.toggle('pass',sample.expected.day === value);
}
function changeView(view) {
  if (view !== 'transcript') byId('call').pause();
  for (const button of panel.querySelectorAll('[data-view]')) {
    const active = button.dataset.view === view;
    button.setAttribute('aria-pressed', String(active));
    byId(button.dataset.view + '-view').hidden = !active;
  }
  byId('view-title').textContent = {transcript:'Transcript',trials:'Trials',code:'Test file'}[view];
  byId('details').setAttribute('aria-expanded', String(view === 'trials'));
  byId('details').innerHTML = (view === 'trials' ? 'Transcript' : 'View trials') + icon('chevron-right');
}
for (const button of panel.querySelectorAll('[data-view]')) {
  button.onclick = () => changeView(button.dataset.view);
}
for (const button of panel.querySelectorAll('[data-lang]')) {
  button.onclick = () => {
    language.value = button.dataset.lang;
    reset();
  };
}
const expand = byId('expand');
function expandStudio(on) {
  panel.classList.toggle('expanded', on);
  document.body.classList.toggle('locked', on);
  byId('main').querySelectorAll(':scope > section:not(#playground)').forEach(el => el.inert = on);
  document.querySelector('.mast').inert = document.querySelector('footer').inert = on;
  expand.setAttribute('aria-pressed',String(on));
  expand.innerHTML = icon(on ? 'minimize-2' : 'maximize-2');
  expand.title = on ? 'Exit expanded studio' : 'Expand studio';
  expand.setAttribute('aria-label',expand.title);
  expand.focus({preventScroll:true});
}
expand.onclick = () => expandStudio(!panel.classList.contains('expanded'));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !dialog.open && panel.classList.contains('expanded')) expandStudio(false);
});
function historyRows() {
  const list = byId('trial-list');
  list.innerHTML = '<p>Phrase removed for each trial and the day booked without it. Pinned phrases stay in place.</p>';
  if (!result.trials.length) list.firstChild.textContent = result.failed
    ? 'Every phrase is pinned. Unpin one to try removing it.'
    : 'The test passes. There is no failure to reduce.';
  for (const trial of result.trials) {
    const tr = document.createElement('div');
    tr.className = 'trial';
    const tag = document.createElement('strong');
    tag.textContent = trial.dropped ? 'Dropped' : 'Kept';
    const phrase = document.createElement('span');
    phrase.textContent = trial.tested.text;
    const observed = document.createElement('code');
    observed.textContent = 'day: ' + (trial.observed ?? 'null');
    tr.append(tag,phrase,observed);
    list.append(tr);
  }
}
function finish() {
  clearTimeout(clock);
  clock = null;
  byId('export').disabled = !result.failed;
  byId('verify').disabled = !result.failed;
  byId('verify').innerHTML = icon('test-tube-diagonal') + ' Test fix';
  byId('details').hidden = !result.trials.length;
  byId('replay').innerHTML = icon('rotate-cw') + ' Replay';
  verified = false;
  renderRows(result.remaining);
  showObserved(result.actual);
  if (result.failed) {
    state('Bug reproduced',result.trials.length+' deletion trials');
  } else {
    state('Test passes','No failure to reduce', 'pass');
  }
}
function run(animate = false) {
  clearTimeout(clock);
  result = BoliDiff.reduce(sample);
  historyRows();
  byId('call').pause();
  byId('call').dispatchEvent(new Event('rewind'));
  document.querySelector('.player').hidden = sampleSource !== 'example' || language.value !== 'en';
  for (const button of panel.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(sampleSource === 'example' && button.dataset.lang === language.value));
  }
  byId('filename').textContent = result.failed ? 'regression.json' : 'case.json';
  byId('regression').textContent = JSON.stringify(result.failed ? result.regression : sample, null, 2);
  byId('count').textContent = result.trials.length;
  changeView('transcript');
  showObserved(result.actual);
  if (!animate || !result.trials.length || prefersReduced.matches) {
    finish();
    if (animate) notify('Replay complete');
    return;
  }
  byId('export').disabled = true;
  byId('verify').disabled = true;
  byId('details').hidden = true;
  byId('replay').innerHTML = icon('check') + ' Skip';
  const original = sample.chunks.map((chunk,index) => ({...chunk,index}));
  renderRows(original);
  let i=0;
  state('Replaying','Checking the original transcript','busy');
  function step() {
    if (i === result.trials.length) return finish();
    const t = result.trials[i++];
    renderRows(t.remaining,t.tested.index);
    state('Trial '+i+' of '+result.trials.length, (t.dropped ? 'Dropped' : 'Kept') + ' phrase ' + (t.tested.index+1),'busy');
    clock=setTimeout(step,Math.max(180, Math.min(560, 4600/result.trials.length)));
  }
  clock=setTimeout(step,560);
}
function reset() {
  sampleSource = 'example';
  byId('case-name').textContent = 'Appointment correction';
  sample = structuredClone(window.examples[language.value]);
  run();
}
byId('try').onclick = () => {
  panel.scrollIntoView({block:'center',behavior: prefersReduced.matches ? 'instant' : 'smooth'});
  byId('replay').focus({preventScroll:true});
  run(true);
};
byId('replay').onclick = () => clock !== null ? finish() : run(true);
byId('reset').onclick = () => {reset();notify('Sample restored');};
language.onchange = reset;
const upload = byId('import-file');
byId('import').onclick = () => upload.click();
upload.onchange = async () => {
  const file = upload.files[0];
  upload.value = '';
  if (!file) return;
  if (file.size > 65536) return notify('Choose a case file smaller than 64 KB.');
  try {
    const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    const {name, language:lang, chunks, expected} = data;
    if (typeof name !== 'string' || !name.trim() || name.length > 96 ||
        typeof lang !== 'string' || !Object.hasOwn(window.examples,lang)) {
      return notify('Include a case name and language (en, hi or hinglish).');
    }
    if (!Array.isArray(chunks) || chunks.length < 1 || chunks.length > 10 ||
        !chunks.every(c => typeof c?.text === 'string' && c.text.trim() &&
          c.text.length <= 160 && (c.pin === undefined || typeof c.pin === 'boolean')) ||
        !chunks.some(c => c.pin)) {
      return notify('Use 1–10 phrases of up to 160 characters. Pin at least one.');
    }
    if (!Number.isInteger(expected?.day) || expected.day < 1 || expected.day > 31 ||
        Object.keys(expected).length !== 1) {
      return notify('This studio supports an expected day from 1 to 31. Use the CLI for other cases.');
    }
    sample = {name, language:lang, expected, chunks:chunks.map(c => ({text:c.text, pin:!!c.pin}))};
    sampleSource = 'file';
    language.value = lang;
    byId('case-name').textContent = name;
    run();
    notify('Test loaded locally.');
  } catch {
    notify('Cannot read this file. Choose a BoliDiff JSON case.');
  }
};
byId('details').onclick = () => {
  changeView(byId('trials-view').hidden ? 'trials' : 'transcript');
  if (matchMedia('(max-width: 830px)').matches) {
    byId('view-title').closest('.middle').scrollIntoView({block:'start'});
  }
};
byId('verify').onclick = () => {
  if (verified) { finish();return; }
  verified = true;
  showObserved(result.fixed);
  const pass = result.fixed === sample.expected.day;
  state(pass ? 'Fix verified' : 'Fix failed', 'Using the last day mentioned', pass ? 'pass' : '');
  byId('verify').innerHTML = icon('rotate-ccw') + ' Undo';
};
byId('export').onclick = () => {
  const data = JSON.stringify(result.regression,null,2) + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data],{type:'application/json'}));
  a.download = 'regression.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),6000);
  notify('Exported regression.json');
};
function renumber() {
  [...fields.children].forEach((line,index) => {
    line.querySelector('input').setAttribute('aria-label','Phrase '+(index+1));
    line.querySelector('.toggle').setAttribute('aria-label','Pin phrase '+(index+1));
    const remove = line.querySelector('.remove');
    remove.setAttribute('aria-label','Delete phrase '+(index+1));
    remove.disabled = fields.children.length === 1;
  });
  byId('add').disabled = fields.children.length >= 10;
}
function addLine(value = '', pinned = false) {
  const line = document.createElement('div');
  line.className = 'edit-line';
  const input = document.createElement('input');
  input.required = true;
  input.maxLength = 160;
  input.placeholder = 'Enter a phrase';
  input.value = value;
  const pin = document.createElement('button');
  pin.className='toggle icon-button';
  pin.type='button';
  pin.innerHTML = icon('pin');
  const toggle = on => {
    pin.setAttribute('aria-pressed',String(on));
    pin.title = on ? 'Unpin phrase' : 'Pin phrase';
  };
  toggle(pinned);
  pin.onclick = () => toggle(pin.getAttribute('aria-pressed') !== 'true');
  const remove = document.createElement('button');
  remove.type='button';
  remove.className='remove icon-button';
  remove.innerHTML=icon('trash-2');
  remove.onclick = () => {line.remove();renumber();};
  line.append(input,pin,remove);
  fields.append(line);
  renumber();
  return input;
}
byId('edit').onclick = () => {
  byId('call').pause();
  if (clock !== null) finish();
  fields.replaceChildren();
  sample.chunks.forEach(c => addLine(c.text,c.pin));
  byId('day').value = sample.expected.day;
  byId('warning').textContent = '';
  dialog.showModal();
};
byId('close').onclick = byId('cancel').onclick = () => dialog.close();
byId('add').onclick = () => addLine().focus();
byId('scenario').onsubmit = event => {
  event.preventDefault();
  const chunks = [...fields.children].map(line => ({
    text:line.querySelector('input').value.trim(),
    pin:line.querySelector('.toggle').getAttribute('aria-pressed') === 'true'
  }));
  const expected = {day:byId('day').valueAsNumber};
  const warning = byId('warning');
  if (chunks.some(c=>!c.text)) {
    warning.textContent = 'Enter a phrase or remove the empty row.';
    return;
  }
  if (!chunks.some(c => c.pin)) {
    warning.textContent = 'Pin at least one phrase to preserve the request.';
    return;
  }
  sample = {...sample, chunks, expected};
  if (sampleSource === 'example') byId('case-name').textContent = 'Edited appointment';
  sampleSource = 'edited';
  dialog.close();
  run(true);
};
reset();
