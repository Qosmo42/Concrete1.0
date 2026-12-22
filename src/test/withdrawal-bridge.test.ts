import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const script = readFileSync('public/js/withdrawal-bridge.js', 'utf8');

function setup(external = false) {
  const source = {};
  const assign = vi.fn();
  const postMessage = vi.fn();
  let listener: (event: { source: object; origin: string; data: object }) => void = () => {};
  const window = {
    location: { origin: 'https://example.lovable.app', search: '?utm_source=campaign', assign },
    parent: { postMessage },
    addEventListener: (_type: string, handler: typeof listener) => { listener = handler; },
  };
  runInNewContext(script, {
    window, URL,
    document: { getElementById: (id: string) => id === (external ? 'external-game-frame' : 'bg-game-frame') ? { contentWindow: source } : null },
  });
  return { source, assign, postMessage, send: (origin: string, data: object, sender = source) => listener({ origin, data, source: sender }) };
}

describe('SACAR bridge', () => {
  it('opens the uploaded withdrawal funnel and preserves campaign parameters', () => {
    const app = setup();
    app.send('https://example.lovable.app', { type: 'subwayWithdrawal' });
    expect(app.assign).toHaveBeenCalledWith('https://example.lovable.app/?utm_source=campaign&step=withdraw');
  });
  it('forwards the external game withdrawal to the containing page', () => {
    const app = setup(true);
    app.send('https://pub-14a7d5e5ccac4b9eae9438738e3d37c3.r2.dev', { type: 'subwayGameNavigate', url: '/withdraw' });
    expect(app.postMessage).toHaveBeenCalledWith({ type: 'subwayWithdrawal' }, 'https://example.lovable.app');
    expect(app.assign).not.toHaveBeenCalled();
  });
  it('ignores messages from an unrelated origin or window', () => {
    const app = setup();
    app.send('https://untrusted.example', { type: 'subwayWithdrawal' });
    app.send('https://example.lovable.app', { type: 'subwayWithdrawal' }, {});
    expect(app.assign).not.toHaveBeenCalled();
  });
});