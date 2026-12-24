import { ALIASES, AREAS } from './areas.js';
import { OTHER_POINTS, requirementPoints } from './score.js';
import { detectSystem } from './system.js';

const NAMES = { windows: 'Windows', mac: 'macOS', linux: 'Linux' };
const button = document.getElementById('download');
const note = document.getElementById('download-note');

// The screens change by themselves. The line under the active tab is a CSS animation, and the next
// screen comes when it ends, so pausing the line pauses the tour.
function setupTour(list, choose) {
  const section = list.closest('section');
  const tabs = [...list.children];
  const toggle = document.getElementById('tour-toggle');
  const after = (tab, step = 1) => tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];

  // The arrows, on screen or on the keyboard, work whenever the tour is in view.
  function go(step) {
    choose(after(list.querySelector('[aria-selected="true"]'), step));
    list.dispatchEvent(new Event('pick'));
  }
  for (const [id, step] of [['tour-back', -1], ['tour-next', 1]]) {
    const button = document.getElementById(id);
    button.addEventListener('click', () => go(step));
    button.hidden = false;
  }
  document.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const here = event.target === document.body || section.contains(event.target);
    if (!step || !here || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!section.classList.contains('in-view')) return;
    event.preventDefault();
    go(step);
  });
  new IntersectionObserver(([entry]) => section.classList.toggle('in-view', entry.isIntersecting), { threshold: 0.4 }).observe(section);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function play(on) {
    section.classList.toggle('touring', on);
    toggle.setAttribute('aria-label', on ? 'Pausar a troca de telas' : 'Retomar a troca de telas');
  }
  list.addEventListener('animationstart', (event) => loadPicture(after(event.target)));
  list.addEventListener('animationend', (event) => choose(after(event.target)));
  list.addEventListener('pick', () => play(false));
  toggle.addEventListener('click', () => play(!section.classList.contains('touring')));
  toggle.hidden = false;
  play(true);
}

function loadPicture(tab) {
  const image = document.getElementById(tab.getAttribute('aria-controls')).querySelector('img');
  if (image) image.loading = 'eager';
}

// Each tab list shows one of its panels at a time.
function setupTabs(list) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  function choose(chosen, focus = false) {
    const before = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    const back = before - tabs.indexOf(chosen);
    list.closest('section').classList.toggle('going-back', back === 1 || back === 1 - tabs.length);
    for (const tab of tabs) {
      const active = tab === chosen;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
    if (focus) chosen.focus();
    list.scrollTo({ left: chosen.offsetLeft - (list.clientWidth - chosen.offsetWidth) / 2 });
  }
  // The same, when it is the visitor who chooses.
  function pick(chosen, focus) {
    choose(chosen, focus);
    list.dispatchEvent(new Event('pick'));
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => pick(tab));
    // Get the picture ready while the pointer is still on its way to the click.
    tab.addEventListener('pointerenter', () => loadPicture(tab));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      pick(tabs[(index + step + tabs.length) % tabs.length], true);
    });
  });
  choose(tabs[0]);

  // On touch screens, swiping a panel sideways goes to the next one.
  for (const [index, tab] of tabs.entries()) {
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    let start = null;
    panel.addEventListener('touchstart', (event) => {
      start = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    panel.addEventListener('touchend', (event) => {
      if (!start) return;
      const x = event.changedTouches[0].clientX - start.clientX;
      const y = event.changedTouches[0].clientY - start.clientY;
      start = null;
      const next = tabs[index + (x < 0 ? 1 : -1)];
      if (next && Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(y)) pick(next);
    }, { passive: true });
  }
  return choose;
}

document.documentElement.classList.add('js');
const system = detectSystem(navigator);
for (const list of document.querySelectorAll('[role="tablist"]')) {
  const choose = setupTabs(list);
  const own = list.querySelector(`#tab-${system}`);
  if (own) choose(own);
  if (list.closest('#telas')) setupTour(list, choose);
}

// The enlarged image follows the theme of the one on screen.
for (const shot of document.querySelectorAll('.shot')) {
  shot.addEventListener('click', () => { shot.href = shot.querySelector('img').currentSrc; });
}

if (NAMES[system]) button.textContent = `Baixar para ${NAMES[system]}`;
if (system === 'phone') {
  note.textContent = 'O VagaXcore roda no computador. Abra esta página nele para baixar: vagaxcore.thales-salata.dev';
}

for (const copy of document.querySelectorAll('[data-copy]')) {
  copy.hidden = !navigator.clipboard;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById(copy.dataset.copy).textContent);
      copy.textContent = 'Copiado';
    } catch {
      copy.textContent = 'Selecione e copie';
    }
    setTimeout(() => { copy.textContent = 'Copiar'; }, 2000);
  });
}

// The version is a detail: when GitHub does not answer, the page simply does not show it.
fetch('https://api.github.com/repos/Taresu/vagaxcore/releases/latest')
  .then((response) => (response.ok ? response.json() : null))
  .then((release) => {
    const file = release?.assets?.find((asset) => asset.name === 'vagaxcore.zip');
    if (!file || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) return;
    const size = (file.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    const date = new Date(release.published_at).toLocaleDateString('pt-BR', { dateStyle: 'long' });
    document.getElementById('version').textContent = `Versão ${release.tag_name.slice(1)}, de ${date}. Arquivo .zip de ${size} MB.`;
  })
  .catch(() => {});

// The X-ray in the header answers to the area and to what the visitor knows.
function setupXray() {
  const xray = document.getElementById('xray');
  const job = document.getElementById('xray-job');
  const you = document.getElementById('xray-you');
  const SHOWN = 6;
  let area = Object.keys(AREAS)[0];
  let specialty = Object.keys(AREAS[area])[0];
  // One list of skills for every area, as in the program: Linux counts wherever a job asks for it.
  const known = new Set();
  let terms = [];

  function update(announce) {
    for (const { name, wanted, button } of terms) {
      wanted.classList.toggle('gap', !known.has(name));
      button.parentElement.classList.toggle('gap', !known.has(name));
      button.setAttribute('aria-pressed', String(known.has(name)));
    }
    const missing = terms.map(({ name }) => name).filter((name) => !known.has(name));
    const matches = SHOWN - missing.length;
    const points = requirementPoints(matches, SHOWN);
    const score = OTHER_POINTS + points;
    document.getElementById('xray-match').textContent = matches || '?'; // Nothing marked is not the same as knowing nothing.
    document.getElementById('xray-points').textContent = matches ? points : '?';
    document.getElementById('xray-score').textContent = matches ? score : '?';
    const rate = Math.round((100 * matches) / SHOWN);
    document.getElementById('xray-rate').textContent = `${rate}%`;
    xray.style.setProperty('--known', matches / SHOWN);
    xray.classList.toggle('blank', !matches);
    if (announce) {
      document.getElementById('xray-status').textContent = !matches ? 'Nenhuma habilidade marcada.' : `${matches} de ${SHOWN} requisitos, ${rate}% de aderência, Fit ${score} de 100. ${missing.length ? `Falta: ${missing.join(', ')}.` : 'Nada em falta.'}`;
    }
  }

  function show(announce) {
    terms = AREAS[area][specialty].map((name) => {
      const wanted = document.createElement('li');
      wanted.textContent = name;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => {
        if (!known.delete(name)) known.add(name);
        update(true);
      });
      const item = document.createElement('li');
      item.append(button);
      return { name, wanted, button };
    });
    job.replaceChildren(...terms.map(({ wanted }) => wanted));
    you.replaceChildren(...terms.map(({ button }) => button.parentElement));
    update(announce);
  }

  // A group of buttons where one is always chosen.
  function choices(id, names, pick) {
    const buttons = names.map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      if (ALIASES[name]) {
        const alias = document.createElement('small');
        alias.textContent = ` (${ALIASES[name]})`;
        button.append(alias);
      }
      button.addEventListener('click', () => {
        mark(button);
        pick(name);
        show(true);
      });
      return button;
    });
    const mark = (chosen) => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button === chosen)));
    mark(buttons[0]);
    document.getElementById(id).replaceChildren(...buttons);
  }

  function showSpecialties() {
    const names = Object.keys(AREAS[area]);
    [specialty] = names;
    choices('xray-specialties', names, (name) => { specialty = name; });
  }

  choices('xray-areas', Object.keys(AREAS), (name) => {
    area = name;
    showSpecialties();
  });
  showSpecialties();
  you.setAttribute('aria-label', 'Marque o que você sabe');
  document.getElementById('xray-note').textContent = 'Toque no que você sabe. Área, cidade e nível já combinam.';
  show(false);
}
setupXray();

// The title goes through its verbs once and stops, in under 5 seconds (WCAG 2.2.2), so it needs no
// pause button. Screen readers always get the fixed text.
const VERBS = ['Compare', 'Acompanhe', 'Encontre'];
const verb = document.getElementById('verb');

async function showVerbs() {
  const timing = { duration: 350, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' };
  for (const next of VERBS) {
    await new Promise((resolve) => { setTimeout(resolve, 1300); });
    await verb.animate({ transform: ['none', 'translateY(-115%)'] }, timing).finished;
    verb.textContent = next;
    await verb.animate({ transform: ['translateY(115%)', 'none'] }, timing).finished;
  }
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) showVerbs();
