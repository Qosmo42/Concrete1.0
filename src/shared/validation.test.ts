import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CODE_LENGTH,
  normalizeAnalysisResult,
  normalizeChatResult,
  normalizeConceptResult,
  normalizeDebugResult,
  normalizeFixResult,
  parseJsonSafe,
  validateChatRequest,
  validateCodeRequest,
  validateConceptRequest,
} from './validation.ts';

test('validateCodeRequest accepts valid supported language and code', () => {
  const result = validateCodeRequest({
    code: 'x = 5\nprint(x)',
    language: 'Python',
  });
  assert.equal(result.ok, true);
  assert.equal(result.data?.language, 'Python');
  assert.equal(result.data?.code, 'x = 5\nprint(x)');
});

test('validateCodeRequest rejects empty or whitespace-only code', () => {
  const empty = validateCodeRequest({ code: '', language: 'Python' });
  const spaces = validateCodeRequest({ code: '   \n\t  ', language: 'Python' });
  assert.equal(empty.ok, false);
  assert.equal(spaces.ok, false);
  assert.match(empty.error ?? '', /enter or paste some code/i);
});

test('validateCodeRequest rejects unsupported languages', () => {
  const result = validateCodeRequest({ code: 'puts "hi"', language: 'Brainfuck' });
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /Unsupported language/i);
});

test('validateCodeRequest rejects overly long code input', () => {
  const huge = 'a'.repeat(MAX_CODE_LENGTH + 10);
  const result = validateCodeRequest({ code: huge, language: 'JavaScript' });
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /too long/i);
});

test('validateCodeRequest validates fix mode when supplied', () => {
  const validMode = validateCodeRequest({ code: 'x = 1', language: 'Python', mode: 'smart' });
  const badMode = validateCodeRequest({ code: 'x = 1', language: 'Python', mode: 'turbo' });
  assert.equal(validMode.ok, true);
  assert.equal(validMode.data?.mode, 'smart');
  assert.equal(badMode.ok, false);
});

test('validateConceptRequest validates topic and defaults language to Python', () => {
  const empty = validateConceptRequest({ topic: '   ' });
  assert.equal(empty.ok, false);

  const ok = validateConceptRequest({ topic: 'Recursion' });
  assert.equal(ok.ok, true);
  assert.equal(ok.data?.topic, 'Recursion');
  assert.equal(ok.data?.language, 'Python');
});

test('validateChatRequest trims history and validates question', () => {
  const emptyQ = validateChatRequest({ code: 'x = 1', language: 'Python', question: '' });
  assert.equal(emptyQ.ok, false);

  const valid = validateChatRequest({
    code: 'x = 1',
    language: 'Python',
    question: 'Why does x equal 1?',
    messages: [{ role: 'user', content: 'Hi' }],
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.data?.messages.length, 1);
});

test('parseJsonSafe extracts JSON from markdown fences and rejects garbage', () => {
  const fenced = '```json\n{"program_overview": "Adds two numbers"}\n```';
  const parsed = parseJsonSafe(fenced);
  assert.deepEqual(parsed, { program_overview: 'Adds two numbers' });

  assert.equal(parseJsonSafe('not valid json at all'), null);
  assert.equal(parseJsonSafe('[1, 2, 3]'), null);
});

test('normalizers fill missing fields safely without throwing', () => {
  const analysis = normalizeAnalysisResult({}, 'Python', 'x = 1');
  assert.equal(analysis.language, 'Python');
  assert.equal(analysis.corrected_code, 'x = 1');
  assert.deepEqual(analysis.issues, []);

  const debug = normalizeDebugResult(
    {
      issues: [
        { severity: 'fatal syntax', line_number: 2, description: 'Missing colon' },
        { severity: 'High', type: 'Indentation Error', line_number: 4, description: 'Needs indent' },
      ],
    },
    'Python'
  );
  assert.equal(debug.is_valid_syntax, false);
  assert.equal(debug.issues[0]?.severity, 'Error');
  assert.equal(debug.issues[0]?.line_number, 2);
  assert.equal(debug.issues[1]?.severity, 'Error');

  const fix = normalizeFixResult({}, 'JavaScript', 'let x = 1', 'beginner');
  assert.equal(fix.mode, 'beginner');
  assert.equal(fix.corrected_code, 'let x = 1');

  const concept = normalizeConceptResult({}, 'Loops', 'Python');
  assert.equal(concept.topic, 'Loops');
  assert.ok(concept.practice_question.question.length > 0);

  const chat = normalizeChatResult({ reply: 'Because variables store values!', related_lines: [1, -3, 2] });
  assert.deepEqual(chat.related_lines, [1, 2]);
});
