import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClosingBraceOutdent,
  computeEnterIndent,
  computeSmartBackspace,
  computeTabIndent,
  getIndentSize,
} from './indentation.ts';

test('getIndentSize returns 4 for Python/Java/C/C++ and 2 for web languages', () => {
  assert.equal(getIndentSize('Python'), 4);
  assert.equal(getIndentSize('Java'), 4);
  assert.equal(getIndentSize('C'), 4);
  assert.equal(getIndentSize('C++'), 4);
  assert.equal(getIndentSize('JavaScript'), 2);
  assert.equal(getIndentSize('TypeScript'), 2);
  assert.equal(getIndentSize('HTML'), 2);
  assert.equal(getIndentSize('CSS'), 2);
});

test('computeTabIndent aligns to next indent stop for single caret', () => {
  const atStart = computeTabIndent('print(1)', 0, 0, 4, false);
  assert.equal(atStart.code, '    print(1)');
  assert.equal(atStart.selectionStart, 4);

  const midStop = computeTabIndent('  print(1)', 2, 2, 4, false);
  assert.equal(midStop.code, '    print(1)');
  assert.equal(midStop.selectionStart, 4);
});

test('computeTabIndent outdents with Shift+Tab on single line and multi-line selections', () => {
  const single = computeTabIndent('    print(1)', 6, 6, 4, true);
  assert.equal(single.code, 'print(1)');
  assert.equal(single.selectionStart, 2);

  const multi = computeTabIndent('    a = 1\n    b = 2\n    c = 3', 4, 24, 4, true);
  assert.equal(multi.code, 'a = 1\nb = 2\nc = 3');
  assert.equal(multi.selectionStart, 0);
  assert.equal(multi.selectionEnd, 12);
});

test('computeTabIndent indents all selected lines without deleting them', () => {
  const code = 'a = 1\n\nb = 2';
  const result = computeTabIndent(code, 0, code.length, 4, false);
  assert.equal(result.code, '    a = 1\n\n    b = 2');
  assert.equal(result.selectionStart, 4);
  assert.equal(result.selectionEnd, result.code.length);
});

test('computeEnterIndent auto-indents after Python colon and ignores comments', () => {
  const py = 'if x > 0:';
  const indented = computeEnterIndent(py, py.length, py.length, 'Python');
  assert.equal(indented.code, 'if x > 0:\n    ');
  assert.equal(indented.selectionStart, indented.code.length);

  const withComment = 'if x > 0: # check positive';
  const commented = computeEnterIndent(withComment, withComment.length, withComment.length, 'Python');
  assert.equal(commented.code, 'if x > 0: # check positive\n    ');

  const normal = '    x = 5';
  const keepIndent = computeEnterIndent(normal, normal.length, normal.length, 'Python');
  assert.equal(keepIndent.code, '    x = 5\n    ');
});

test('computeEnterIndent splits brace pairs and HTML tags cleanly', () => {
  const js = 'function hi() {}';
  const split = computeEnterIndent(js, 15, 15, 'JavaScript');
  assert.equal(split.code, 'function hi() {\n  \n}');
  assert.equal(split.selectionStart, 18);

  const html = '<div></div>';
  const htmlSplit = computeEnterIndent(html, 5, 5, 'HTML');
  assert.equal(htmlSplit.code, '<div>\n  \n</div>');
  assert.equal(htmlSplit.selectionStart, 8);
});

test('computeSmartBackspace removes up to one indent stop of leading spaces', () => {
  const res = computeSmartBackspace('    x = 1', 4, 4, 4);
  assert.deepEqual(res, { code: 'x = 1', selectionStart: 0, selectionEnd: 0 });

  const nonLeading = computeSmartBackspace('x =    1', 7, 7, 4);
  assert.equal(nonLeading, null);
});

test('computeClosingBraceOutdent reduces indent for } on whitespace-only line', () => {
  const res = computeClosingBraceOutdent('function a() {\n  ', 17, 17, 'JavaScript', '}');
  assert.deepEqual(res, {
    code: 'function a() {\n}',
    selectionStart: 16,
    selectionEnd: 16,
  });

  assert.equal(
    computeClosingBraceOutdent('def a():\n    ', 13, 13, 'Python', '}'),
    null
  );
});
