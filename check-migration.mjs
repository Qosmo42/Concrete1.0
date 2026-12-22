import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { default: App } = await server.ssrLoadModule('/src/App.jsx');
  const { localDay, read } = await server.ssrLoadModule('/src/useJournal.js');
  const key = `little-pause-${localDay()}`;
  const entries = new Map([[key, JSON.stringify({ smile: 'Existing gratitude', journal: 'Existing journal', mood: 'Light' })]]);
  globalThis.localStorage = { getItem: k => entries.get(k) ?? null };
  let html = renderToString(React.createElement(App));
  assert.equal(read(localDay()).entry.smile, 'Existing gratitude');
  assert.ok(!html.includes('Existing gratitude'));
  assert.equal(read(localDay()).entry.journal, 'Existing journal');
  assert.ok(!html.includes('Existing journal'));
  assert.equal(read(localDay()).entry.mood, 'Light');
  assert.equal((html.match(/data-tab=/g) || []).length, 5);
  entries.set(key, 'broken JSON');
  html = renderToString(React.createElement(App));
  assert.ok(html.includes('Storage unavailable'));
  entries.set(key, JSON.stringify({ smile: { invalid: true }, journal: 123 }));
  html = renderToString(React.createElement(App));
  assert.ok(!html.includes('[object Object]'));
  globalThis.localStorage = { getItem() { throw new Error('Storage blocked'); } };
  assert.ok(renderToString(React.createElement(App)).includes('Storage unavailable'));
  console.log('PASS: React rendering, existing storage compatibility, all tabs, malformed data and blocked storage.');
} finally {
  delete globalThis.localStorage;
  await server.close();
}
