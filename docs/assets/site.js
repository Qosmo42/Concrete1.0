'use strict';
const byId = id => document.getElementById(id);
const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
let toastTimer;
function notify(message) {
  byId('toast').textContent = message;
  byId('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => byId('toast').classList.remove('show'), 2800);
}
const menu = byId('burger');
function showMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  byId('nav').classList.toggle('open', open);
  menu.innerHTML = icon(open ? 'x' : 'menu');
}
menu.onclick = () => showMenu(menu.getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', e => {
  if (!e.composedPath().includes(menu) && menu.getAttribute('aria-expanded') === 'true') showMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    showMenu(false);
    menu.focus();
  }
});
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const el = byId(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(el.textContent.trim());
      button.innerHTML = icon('check') + ' Copied';
      setTimeout(() => { button.innerHTML = icon('copy') + ' Copy'; },1800);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      notify('Commands selected. Use your keyboard to copy.');
    }
  };
}

const themeControls = document.querySelectorAll('[data-mode]');
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#ffffff' : '#090a0b';
  for (const button of themeControls) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === theme));
  }
}
for (const button of themeControls) {
  button.onclick = () => {
    setTheme(button.dataset.mode);
    try { localStorage.setItem('bolidiff-theme',button.dataset.mode); } catch {}
  };
}
setTheme(document.documentElement.dataset.theme || 'dark');
