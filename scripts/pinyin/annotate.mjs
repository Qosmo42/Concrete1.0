import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { customPinyin, pinyin } from 'pinyin-pro';

const require = createRequire(import.meta.url);
const { version } = require('pinyin-pro/package.json');
const options = { type: 'all', toneType: 'symbol', toneSandhi: false };
const corrections = JSON.parse(readFileSync(new URL('./readings.json', import.meta.url), 'utf8'));
customPinyin(Object.fromEntries(corrections.map(item => [item.text, item.pinyin])));

export function annotateText(text, settings = options) {
  const syllables = [];
  const neutral = [];
  const unresolved = [];
  const polyphonic = [];
  const tokens = pinyin(text, settings);
  if (tokens.map(item => item.origin).join('') !== text) {
    throw new Error('拼音引擎改变了原文，无法保证逐字对齐');
  }
  for (const item of tokens) {
    if (!/\p{Script=Han}/u.test(item.origin)) continue;
    if (Array.from(item.origin).length !== 1) {
      throw new Error('拼音引擎未返回单字结果');
    }
    const index = syllables.length;
    const reading = item.isZh && item.pinyin ? item.pinyin : null;
    syllables.push(reading);
    if (reading === null) {
      unresolved.push({ index, character: item.origin });
    } else if (item.num === 0) {
      neutral.push(index);
    }
    if (item.polyphonic.length > 1) {
      polyphonic.push({ index, character: item.origin, selected: reading, alternatives: item.polyphonic });
    }
  }
  return { text, pinyin: syllables, neutral_tone_positions: neutral, unresolved, polyphonic };
}

export function annotatePoems(poems) {
  return poems.map(poem => {
    const title = annotateText(poem.title);
    const lines = poem.content.map(line => annotateText(line));
    const signature = poem.dynasty && poem.author
      ? [annotateText(poem.dynasty), annotateText(poem.author, { ...options, surname: 'head' })]
      : [];
    const missing = [title, ...signature, ...lines].some(part => part.unresolved.length > 0);
    return {
      engine: 'pinyin-pro', version, options,
      status: missing ? 'partial' : 'candidate', verified: false,
      corrections: corrections.filter(item => [poem.title, ...poem.content].some(text => text.includes(item.text))),
      title, lines, signature,
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    process.stdout.write(JSON.stringify(annotatePoems(input)));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
