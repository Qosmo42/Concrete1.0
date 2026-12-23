const $ = (id) => document.getElementById(id);

// The language. index.html has picked one already, in <html lang>. The texts are in English there, and the Dutch ones are in nl.js.
const root = document.documentElement;
const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const t = (text) => (root.lang === 'nl' ? window.NL[text] ?? text : text);
const texts = []; // [how to set it, the English text]
(function collect(el) {
  for (const name of ['alt', 'aria-label']) if (el.hasAttribute(name)) texts.push([(text) => el.setAttribute(name, text), el.getAttribute(name)]);
  const english = tidy(el.innerHTML);
  if (Object.hasOwn(window.NL, english)) texts.push([(text) => { el.innerHTML = text; }, english]);
  else [...el.children].forEach(collect);
})(document.body);
texts.push([(text) => { document.title = text; }, document.title]);
const about = document.querySelector('meta[name=description]');
texts.push([(text) => { about.content = text; }, about.content]);

const language = $('language'), [opener, ...choices] = language.querySelectorAll('button'), menu = $('languages');
function showLanguage() {
  for (const [set, english] of texts) set(t(english));
  const end = root.lang === 'nl' ? '-nl' : '';
  for (const picture of document.querySelectorAll('picture')) {
    const [source, img] = picture.children, name = img.getAttribute('src').match(/img\/([a-z]+)/)[1];
    source.srcset = `img/${name}${end}-dark.webp`;
    img.src = `img/${name}${end}.webp`;
  }
  const chosen = choices.find((choice) => choice.dataset.lang === root.lang);
  opener.querySelector('use').setAttribute('href', `#flag-${root.lang}`);
  opener.querySelector('.name').textContent = chosen.textContent;
  choices.forEach((choice) => (choice === chosen ? choice.setAttribute('aria-current', 'true') : choice.removeAttribute('aria-current')));
}
function openMenu(open) {
  menu.hidden = !open;
  opener.setAttribute('aria-expanded', open);
}
opener.addEventListener('click', () => openMenu(menu.hidden));
choices.forEach((choice) => choice.addEventListener('click', () => {
  root.lang = choice.dataset.lang;
  try { localStorage.setItem('dustbunny-language', root.lang); } catch { /* storage is blocked: the choice lasts until you leave */ }
  showLanguage();
  showDust();
  openMenu(false);
  opener.focus();
}));
language.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menu.hidden) { openMenu(false); opener.focus(); }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  openMenu(true);
  const at = choices.indexOf(document.activeElement), step = e.key === 'ArrowDown' ? 1 : -1;
  choices[at < 0 ? (step > 0 ? 0 : choices.length - 1) : (at + step + choices.length) % choices.length].focus();
});
language.addEventListener('focusout', (e) => { if (e.relatedTarget && !language.contains(e.relatedTarget)) openMenu(false); });
document.addEventListener('click', (e) => { if (!language.contains(e.target)) openMenu(false); });
showLanguage();
root.classList.remove('wait');

// The living room. The same sums as the app, for a chore that comes back every 7 days:
// half clean on the day it is due, and empty a week later.
const EVERY = 7;
const days = $('days');
const bunnies = document.querySelectorAll('.lodger');

function showDust() {
  const n = Number(days.value);
  const clean = Math.max(0, 1 - n / EVERY / 2);
  const [word, color, count] = clean >= 0.7 ? ['Dust-free', '#23895c', 0] : clean >= 0.45 ? ['Getting dusty', '#b36b00', 1] : ['Bunny alert', '#c23a31', clean < 0.2 ? 3 : 2];
  const ago = t(n === 0 ? 'today' : n === 1 ? 'yesterday' : '{n} days ago').replace('{n}', n);
  $('days-text').textContent = ago;
  days.setAttribute('aria-valuetext', ago);
  if ($('word').textContent !== t(word)) $('word').textContent = t(word);
  $('bar').style.width = `${Math.max(3, clean * 100)}%`;
  $('bar').style.background = color;
  bunnies.forEach((bunny, i) => bunny.classList.toggle('in', i < count));
}
days.addEventListener('input', showDust);
$('vacuum').addEventListener('click', () => { days.value = 0; showDust(); });
showDust(); // a browser may have kept the position of the slider

// The slides. Without JavaScript you can still scroll through them.
const slides = $('slides');
const buttons = [...document.querySelectorAll('[data-slide]')];
const middle = (el) => el.offsetLeft + el.offsetWidth / 2;
buttons.forEach((button, i) => button.addEventListener('click', () => {
  slides.scrollTo({ left: middle(slides.children[i]) - slides.offsetLeft - slides.clientWidth / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}));
slides.addEventListener('scroll', () => {
  const at = slides.scrollLeft + slides.offsetLeft + slides.clientWidth / 2;
  const nearest = [...slides.children].reduce((best, el, i, all) => (Math.abs(middle(el) - at) < Math.abs(middle(all[best]) - at) ? i : best), 0);
  buttons.forEach((button, i) => (i === nearest ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
}, { passive: true });
