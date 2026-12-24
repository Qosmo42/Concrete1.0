import type { SupportedLanguage } from './types.ts';

export interface EditResult {
  code: string;
  selectionStart: number;
  selectionEnd: number;
}

const FOUR_SPACE_LANGUAGES = new Set<SupportedLanguage>(['Python', 'Java', 'C', 'C++']);
const BRACE_LANGUAGES = new Set<SupportedLanguage>([
  'Java',
  'C',
  'C++',
  'JavaScript',
  'TypeScript',
  'CSS',
]);
const HTML_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

export function getIndentSize(language: SupportedLanguage): number {
  return FOUR_SPACE_LANGUAGES.has(language) ? 4 : 2;
}

export function getIndentUnit(language: SupportedLanguage): string {
  return ' '.repeat(getIndentSize(language));
}

function getLineStart(text: string, index: number): number {
  const prevNewline = text.lastIndexOf('\n', Math.max(0, index - 1));
  return prevNewline === -1 ? 0 : prevNewline + 1;
}

function getLineEnd(text: string, index: number): number {
  const nextNewline = text.indexOf('\n', index);
  return nextNewline === -1 ? text.length : nextNewline;
}

function getLeadingWhitespace(line: string): string {
  const match = line.match(/^[\t ]*/);
  return match ? match[0] : '';
}

function countOutdentChars(line: string, indentSize: number): number {
  if (line.startsWith('\t')) return 1;
  let spaces = 0;
  while (spaces < indentSize && spaces < line.length && line[spaces] === ' ') {
    spaces += 1;
  }
  return spaces;
}

function shouldIncreaseIndentAfterLine(
  beforeCursorOnLine: string,
  language: SupportedLanguage
): boolean {
  if (language === 'Python') {
    const withoutComment = beforeCursorOnLine.replace(/#.*$/, '').trimEnd();
    return withoutComment.endsWith(':');
  }

  if (BRACE_LANGUAGES.has(language)) {
    const trimmed = beforeCursorOnLine.trimEnd();
    return trimmed.endsWith('{') || trimmed.endsWith('(') || trimmed.endsWith('[');
  }

  if (language === 'HTML') {
    const trimmed = beforeCursorOnLine.trimEnd();
    if (!trimmed.endsWith('>') || trimmed.endsWith('/>')) return false;
    const tagMatch = trimmed.match(/<([a-zA-Z][\w-]*)(?:\s[^<>]*)?>$/);
    if (!tagMatch) return false;
    const tagName = tagMatch[1].toLowerCase();
    return !HTML_VOID_TAGS.has(tagName);
  }

  return false;
}

export function computeTabIndent(
  code: string,
  selectionStart: number,
  selectionEnd: number,
  indentSize: number,
  isShift: boolean
): EditResult {
  const indentUnit = ' '.repeat(indentSize);

  // Single caret (no selection)
  if (selectionStart === selectionEnd) {
    const lineStart = getLineStart(code, selectionStart);

    if (isShift) {
      const lineEnd = getLineEnd(code, selectionStart);
      const line = code.slice(lineStart, lineEnd);
      const removeCount = countOutdentChars(line, indentSize);
      if (removeCount === 0) {
        return { code, selectionStart, selectionEnd };
      }
      const nextCode = code.slice(0, lineStart) + code.slice(lineStart + removeCount);
      const nextPos = Math.max(lineStart, selectionStart - removeCount);
      return { code: nextCode, selectionStart: nextPos, selectionEnd: nextPos };
    }

    const col = selectionStart - lineStart;
    const spacesToAdd = indentSize - (col % indentSize);
    const insert = ' '.repeat(spacesToAdd);
    const nextCode = code.slice(0, selectionStart) + insert + code.slice(selectionEnd);
    const nextPos = selectionStart + insert.length;
    return { code: nextCode, selectionStart: nextPos, selectionEnd: nextPos };
  }

  // Selection spans one or more lines: indent/outdent all affected lines
  const blockStart = getLineStart(code, selectionStart);
  const adjustedEnd =
    selectionEnd > selectionStart && code[selectionEnd - 1] === '\n'
      ? selectionEnd - 1
      : selectionEnd;
  const blockEnd = getLineEnd(code, adjustedEnd);

  const block = code.slice(blockStart, blockEnd);
  const lines = block.split('\n');

  let startDelta = 0;
  let totalDelta = 0;

  const updatedLines = lines.map((line, idx) => {
    if (isShift) {
      const removeCount = countOutdentChars(line, indentSize);
      if (idx === 0) {
        startDelta = -Math.min(removeCount, Math.max(0, selectionStart - blockStart));
      }
      totalDelta -= removeCount;
      return line.slice(removeCount);
    }

    if (lines.length > 1 && line.length === 0) {
      return line;
    }

    if (idx === 0) {
      startDelta = indentUnit.length;
    }
    totalDelta += indentUnit.length;
    return indentUnit + line;
  });

  const nextCode = code.slice(0, blockStart) + updatedLines.join('\n') + code.slice(blockEnd);
  const nextStart = Math.max(blockStart, selectionStart + startDelta);
  const nextEnd = Math.max(nextStart, selectionEnd + totalDelta);

  return {
    code: nextCode,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

export function computeEnterIndent(
  code: string,
  selectionStart: number,
  selectionEnd: number,
  language: SupportedLanguage
): EditResult {
  const indentUnit = getIndentUnit(language);
  const lineStart = getLineStart(code, selectionStart);
  const beforeCursorOnLine = code.slice(lineStart, selectionStart);
  const baseIndent = getLeadingWhitespace(beforeCursorOnLine);
  const shouldIndent = shouldIncreaseIndentAfterLine(beforeCursorOnLine, language);
  const nextIndent = shouldIndent ? baseIndent + indentUnit : baseIndent;

  const afterCursor = code.slice(selectionEnd);
  const nextNonSpace = afterCursor.trimStart();

  const shouldSplitBrace =
    BRACE_LANGUAGES.has(language) &&
    shouldIndent &&
    ((beforeCursorOnLine.trimEnd().endsWith('{') && nextNonSpace.startsWith('}')) ||
      (beforeCursorOnLine.trimEnd().endsWith('[') && nextNonSpace.startsWith(']')) ||
      (beforeCursorOnLine.trimEnd().endsWith('(') && nextNonSpace.startsWith(')')));

  const shouldSplitHtmlTag =
    language === 'HTML' && shouldIndent && nextNonSpace.startsWith('</');

  if (shouldSplitBrace || shouldSplitHtmlTag) {
    const insert = `\n${nextIndent}\n${baseIndent}`;
    const nextCode = code.slice(0, selectionStart) + insert + afterCursor;
    const caret = selectionStart + 1 + nextIndent.length;
    return { code: nextCode, selectionStart: caret, selectionEnd: caret };
  }

  const insert = `\n${nextIndent}`;
  const nextCode = code.slice(0, selectionStart) + insert + afterCursor;
  const caret = selectionStart + insert.length;
  return { code: nextCode, selectionStart: caret, selectionEnd: caret };
}

export function computeSmartBackspace(
  code: string,
  selectionStart: number,
  selectionEnd: number,
  indentSize: number
): EditResult | null {
  if (selectionStart !== selectionEnd || selectionStart === 0) {
    return null;
  }

  const lineStart = getLineStart(code, selectionStart);
  const beforeCursorOnLine = code.slice(lineStart, selectionStart);

  if (beforeCursorOnLine.length === 0 || !/^ +$/.test(beforeCursorOnLine)) {
    return null;
  }

  const removeCount = ((beforeCursorOnLine.length - 1) % indentSize) + 1;
  const nextStart = selectionStart - removeCount;
  const nextCode = code.slice(0, nextStart) + code.slice(selectionEnd);
  return { code: nextCode, selectionStart: nextStart, selectionEnd: nextStart };
}

export function computeClosingBraceOutdent(
  code: string,
  selectionStart: number,
  selectionEnd: number,
  language: SupportedLanguage,
  key: string
): EditResult | null {
  if (!BRACE_LANGUAGES.has(language) || key !== '}') {
    return null;
  }

  const indentSize = getIndentSize(language);
  const lineStart = getLineStart(code, selectionStart);
  const beforeCursorOnLine = code.slice(lineStart, selectionStart);

  if (!/^[\t ]+$/.test(beforeCursorOnLine)) {
    return null;
  }

  const removeCount = beforeCursorOnLine.endsWith('\t')
    ? 1
    : Math.min(indentSize, beforeCursorOnLine.length);

  if (removeCount === 0) {
    return null;
  }

  const nextStart = selectionStart - removeCount;
  const nextCode = code.slice(0, nextStart) + '}' + code.slice(selectionEnd);
  const caret = nextStart + 1;
  return { code: nextCode, selectionStart: caret, selectionEnd: caret };
}
