import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { fetchBrowser, findChromium } from '../lib/fetch-page.js';

test('caminho configurado tem prioridade', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'placas-chrome-'));
  try {
    const configured = join(dir, 'meu-chrome');
    await writeFile(configured, 'x');
    assert.equal(findChromium({ configuredPath: configured, cacheDir: join(dir, 'cache') }), configured);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sem caminho configurado escolhe o Chromium mais novo do cache', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'placas-chrome-'));
  try {
    const cacheDir = join(dir, 'cache');
    for (const version of ['chromium-1200', 'chromium-1255']) {
      const binDir = join(cacheDir, version, 'chrome-linux64');
      await mkdir(binDir, { recursive: true });
      await writeFile(join(binDir, 'chrome'), 'x');
    }
    const found = findChromium({ configuredPath: '', cacheDir });
    assert.ok(found);
    assert.match(found, /chromium-1255/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('fetchBrowser usa --disable-dev-shm-usage no lançamento', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'placas-chrome-'));
  try {
    const fake = join(dir, 'chrome-falso');
    const script = '#!/bin/sh\necho "$@"\necho ' + 'x'.repeat(220) + '\n';
    await writeFile(fake, script, { mode: 0o755 });
    const html = await fetchBrowser('https://loja.exemplo.test/busca?q=placa', { chromiumPath: fake });
    assert.match(html, /--disable-dev-shm-usage/);
    assert.match(html, /--dump-dom/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('fetchBrowser marca falha do Chromium com código próprio', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'placas-chrome-'));
  try {
    const fake = join(dir, 'chrome-falso');
    await writeFile(fake, '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    await assert.rejects(
      fetchBrowser('https://loja.exemplo.test/busca?q=placa', { chromiumPath: fake }),
      (error) => {
        assert.equal(error.code, 'chromium-failed');
        return true;
      },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('cache vazio devolve null sem lançar erro', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'placas-chrome-'));
  try {
    assert.equal(findChromium({ configuredPath: '', cacheDir: join(dir, 'nada') }), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
