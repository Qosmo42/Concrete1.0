import { render } from 'preact';
import { App } from './app';
import { initPWA } from './lib/pwa';
import './styles/app.css';

const root = document.getElementById('app');
if (root) render(<App />, root);

initPWA();

/* В production не даём браузеру подставлять устаревший HTML при возврате «Назад». */
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.dispatchEvent(new PopStateEvent('popstate'));
});

if (import.meta.env.DEV) {
  document.addEventListener('contextmenu', (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea')) return;
    event.preventDefault();
  });
}
