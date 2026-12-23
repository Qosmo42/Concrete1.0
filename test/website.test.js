// The website: every text has a Dutch translation, and every picture has a Dutch and a dark version.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const folder = new URL('../website/', import.meta.url);
const read = (file) => readFileSync(new URL(file, folder), 'utf8');
const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const page = tidy(read('index.html'));
const script = read('site.js');
const { NL } = new Function('window', `${read('nl.js')}; return window;`)({});

// Names, and texts that are the same in both languages or that site.js fills in.
const SAME = new Set(['Dustbunny', 'Home Assistant', 'English', 'Nederlands', 'EN', '3 days ago', 'Dust-free']);

test('every text on the website has a Dutch translation', () => {
  let rest = page.replace(/<(script|style|svg|title)\b.*?<\/\1>/g, '').replace(/> +/g, '>').replace(/ +</g, '<');
  for (const key of Object.keys(NL)) rest = rest.replaceAll(`>${key.replace(/> +/g, '>').replace(/ +</g, '<')}<`, '><');
  const missing = [...rest.matchAll(/>([^<>]*\p{L}[^<>]*)</gu)].map((m) => tidy(m[1])).filter((text) => !SAME.has(text));
  const spoken = [...page.matchAll(/ (?:alt|aria-label)="([^"]*)"/g), ...page.matchAll(/<title>(.*?)<\/title>/g), ...page.matchAll(/name="description" content="([^"]*)"/g)].map((m) => m[1]).filter((text) => !(text in NL));
  assert.deepEqual([...missing, ...spoken], []);
});

test('every Dutch translation is used', () => {
  assert.deepEqual(Object.keys(NL).filter((key) => !page.includes(key) && !script.includes(`'${key}'`)), []);
});

test('every app picture has a Dutch and a dark version', () => {
  const names = [...page.matchAll(/<source srcset="img\/(\w+)-dark\.webp"/g)].map((m) => m[1]);
  assert.equal(names.length, 6);
  assert.deepEqual(names.flatMap((n) => ['', '-dark', '-nl', '-nl-dark'].map((x) => `img/${n}${x}.webp`)).filter((file) => !existsSync(new URL(file, folder))), []);
});
