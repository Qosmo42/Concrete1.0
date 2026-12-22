export interface CodeToken {
  type: 'plain' | 'kw' | 'str' | 'num' | 'cmt' | 'fn' | 'type';
  value: string;
}

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case',
  'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'import',
  'export', 'from', 'default', 'async', 'await', 'true', 'false', 'null', 'undefined', 'this',
  'typeof', 'instanceof', 'in', 'of', 'interface', 'type', 'enum', 'implements', 'public', 'private',
  'def', 'elif', 'lambda', 'with', 'as', 'pass', 'yield', 'None', 'True', 'False', 'and', 'or', 'not',
  'print', 'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'DELETE', 'CREATE', 'TABLE',
  'JOIN', 'ON', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'void', 'int', 'float', 'double', 'bool', 'char', 'string',
  'struct', 'static', 'final', 'package', 'include',
]);

const TOKEN_REGEX =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

export function tokenizeCode(code: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = TOKEN_REGEX.exec(code)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, m.index) });
    }
    const val = m[0];
    if (val.startsWith('//') || val.startsWith('/*') || val.startsWith('#')) {
      tokens.push({ type: 'cmt', value: val });
    } else if (val.startsWith('"') || val.startsWith("'") || val.startsWith('`')) {
      tokens.push({ type: 'str', value: val });
    } else if (/^\d/.test(val)) {
      tokens.push({ type: 'num', value: val });
    } else if (KEYWORDS.has(val)) {
      tokens.push({ type: 'kw', value: val });
    } else if (code[TOKEN_REGEX.lastIndex] === '(') {
      tokens.push({ type: 'fn', value: val });
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(val)) {
      tokens.push({ type: 'type', value: val });
    } else {
      tokens.push({ type: 'plain', value: val });
    }
    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }
  return tokens;
}
