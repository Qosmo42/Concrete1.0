import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import './index.css';

// Recover once automatically if a browser tries to load a stale chunk after a redeploy
const CHUNK_RELOAD_KEY = 'cremastamp_chunk_reload_once';
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (!window.sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore storage restrictions
    }
  });
  window.addEventListener('load', () => {
    try {
      window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // Ignore storage restrictions
    }
  });
}

function renderFatalFallback(message: string) {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  rootEl.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.style.minHeight = '100vh';
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';
  wrapper.style.background = '#FAF6F0';
  wrapper.style.color = '#2C1E16';
  wrapper.style.padding = '24px';
  wrapper.style.fontFamily = 'system-ui, -apple-system, sans-serif';

  const card = document.createElement('div');
  card.style.maxWidth = '420px';
  card.style.width = '100%';
  card.style.background = '#FFFFFF';
  card.style.border = '1px solid #E8DFD3';
  card.style.borderRadius = '16px';
  card.style.padding = '28px';
  card.style.textAlign = 'center';

  const title = document.createElement('h1');
  title.textContent = 'Unable to Start CremaStamp';
  title.style.fontSize = '20px';
  title.style.fontWeight = '600';
  title.style.margin = '0 0 8px';

  const detail = document.createElement('p');
  detail.textContent = message;
  detail.style.fontSize = '13px';
  detail.style.color = '#6B472E';
  detail.style.margin = '0 0 16px';

  const btn = document.createElement('button');
  btn.textContent = 'Reload Page';
  btn.style.background = '#4A2E1B';
  btn.style.color = '#FAF6F0';
  btn.style.border = 'none';
  btn.style.borderRadius = '10px';
  btn.style.padding = '10px 20px';
  btn.style.fontSize = '14px';
  btn.style.fontWeight = '600';
  btn.style.cursor = 'pointer';
  btn.onclick = () => window.location.reload();

  card.appendChild(title);
  card.appendChild(detail);
  card.appendChild(btn);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Root mount element (#root) is missing in index.html.');
  }
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
} catch (err) {
  const msg = err instanceof Error ? err.message : 'Unexpected startup error.';
  console.error('CremaStamp failed to mount:', err);
  renderFatalFallback(msg);
}
