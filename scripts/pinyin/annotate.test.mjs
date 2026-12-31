import assert from 'node:assert/strict';
import test from 'node:test';
import { annotateText, annotatePoems } from './annotate.mjs';

test('uses sentence context for polyphonic characters and preserves base tone', () => {
  const result = annotateText('一行白鹭上青天。');
  assert.equal(result.pinyin[0], 'yī');
  assert.equal(result.pinyin[1], 'háng');
  assert.equal(annotateText('行走').pinyin[0], 'xíng');
  assert.equal(annotateText('不去').pinyin[0], 'bù');
  assert.ok(result.polyphonic.find(item => item.character === '行').alternatives.includes('xíng'));
});

test('preserves umlaut and tone, without counting punctuation or Latin letters', () => {
  const text = '白毛浮绿水，ABC 123。';
  const result = annotateText(text);
  assert.equal(result.text, text);
  assert.deepEqual(result.pinyin, ['bái', 'máo', 'fú', 'lǜ', 'shuǐ']);
});

test('keeps an aligned null for unknown supplementary Han characters', () => {
  const result = annotateText('𰻞白');
  assert.deepEqual(result.pinyin, [null, 'bái']);
  assert.deepEqual(result.unresolved, [{ index: 0, character: '𰻞' }]);
  assert.equal(annotateText('𫐓以为轮').pinyin[0], 'róu');
});

test('keeps stanza breaks and marks generated results as unverified', () => {
  const content = ['鹅，鹅，鹅，', '', '曲项向天歌。'];
  const [result] = annotatePoems([{ title: '咏鹅', content }]);
  assert.deepEqual(result.lines.map(line => line.text), content);
  assert.deepEqual(result.lines[1].pinyin, []);
  assert.deepEqual(result.title.pinyin, ['yǒng', 'é']);
  assert.equal(result.verified, false);
  assert.equal(result.status, 'candidate');
  assert.equal(result.version, '3.28.1');
});

test('partial results stay partial and neutral tones remain identifiable', () => {
  const [result] = annotatePoems([{ title: '𰻞', content: ['妈妈'] }]);
  assert.equal(result.status, 'partial');
  assert.equal(result.verified, false);
  assert.deepEqual(result.lines[0].neutral_tone_positions, [1]);
});

test('applies the reviewed poem phrase without changing unrelated readings', () => {
  const [result] = annotatePoems([{ title: '咏鹅', content: ['曲项向天歌。'] }]);
  assert.deepEqual(result.lines[0].pinyin, ['qū', 'xiàng', 'xiàng', 'tiān', 'gē']);
  assert.equal(result.corrections.length, 1);
  assert.ok(result.corrections[0].url.startsWith('https://www.edb.gov.hk/'));
  assert.equal(annotateText('歌曲').pinyin[1], 'qǔ');
  assert.equal(result.verified, false);
});

test('keeps dynasty separate from the surname and leaves body readings alone', () => {
  const [result] = annotatePoems([{title: '测试', dynasty: '宋', author: '曾巩', content: ['曾经']}]);
  assert.deepEqual(result.signature.flatMap(part => part.pinyin), ['sòng', 'zēng', 'gǒng']);
  assert.equal(result.lines[0].pinyin[0], 'céng');
});
