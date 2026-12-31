/**
 * CircuitLoft — Phase 41 Zero-Dependency Arduino C++ Syntax Highlighter,
 * Deterministic Auto-Formatter & Board-Aware IntelliSense Engine.
 *
 * Strictly chunked into `'code-editor'` (lazy-loaded on demand; 0 bytes on boot).
 */

import type { SketchBoardType } from '../../core/simulation/arduinoSketchEngine';

export type CppTokenType =
  | 'keyword'
  | 'type'
  | 'constant'
  | 'function'
  | 'object'
  | 'preproc'
  | 'string'
  | 'number'
  | 'comment'
  | 'plain';

export interface CppToken {
  type: CppTokenType;
  text: string;
}

export type CompletionKind =
  | 'method'
  | 'function'
  | 'pin'
  | 'constant'
  | 'object'
  | 'type'
  | 'keyword';

export interface ArduinoCompletionItem {
  label: string;
  insertText: string;
  detail: string;
  kind: CompletionKind;
  /** Character index in source code where replacement starts */
  replaceStart: number;
}

const CPP_KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'return',
  'const',
  'static',
  'enum',
  'struct',
  'class',
  'typedef',
  'sizeof',
  'true',
  'false',
  'new',
  'delete',
  'public',
  'private',
  'protected',
  'namespace',
  'using',
  'inline',
  'volatile',
  'extern',
  'auto',
]);

const CPP_TYPES = new Set([
  'void',
  'int',
  'float',
  'double',
  'bool',
  'boolean',
  'long',
  'short',
  'unsigned',
  'signed',
  'byte',
  'char',
  'word',
  'size_t',
  'uint8_t',
  'int8_t',
  'uint16_t',
  'int16_t',
  'uint32_t',
  'int32_t',
  'String',
  'Servo',
  'LiquidCrystal',
  'LiquidCrystal_I2C',
  'Adafruit_SSD1306',
  'DHT',
]);

const ARDUINO_CONSTANTS = new Set([
  'HIGH',
  'LOW',
  'INPUT',
  'OUTPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'HEX',
  'BIN',
  'OCT',
  'DEC',
  'LSBFIRST',
  'MSBFIRST',
  'CHANGE',
  'RISING',
  'FALLING',
  'PI',
  'HALF_PI',
  'TWO_PI',
  'DEG_TO_RAD',
  'RAD_TO_DEG',
  'DHT11',
  'DHT22',
  'SSD1306_SWITCHCAPVCC',
  'NULL',
  'nullptr',
  'VP',
  'VN',
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'A6',
  'A7',
  'D0',
  'D1',
  'D2',
  'D3',
  'D4',
  'D5',
  'D6',
  'D7',
  'D8',
  'D9',
  'D10',
  'D11',
  'D12',
  'D13',
  'D14',
  'D15',
  'D16',
  'D17',
  'D18',
  'D19',
  'D21',
  'D22',
  'D23',
  'D25',
  'D26',
  'D27',
  'D32',
  'D33',
]);

const ARDUINO_OBJECTS = new Set([
  'Serial',
  'Serial1',
  'Serial2',
  'lcd',
  'oled',
  'display',
  'Wire',
  'SPI',
  'EEPROM',
]);

const ARDUINO_FUNCTIONS = new Set([
  'setup',
  'loop',
  'pinMode',
  'digitalWrite',
  'digitalRead',
  'analogWrite',
  'analogRead',
  'pulseIn',
  'tone',
  'noTone',
  'shiftOut',
  'shiftIn',
  'delay',
  'delayMicroseconds',
  'millis',
  'micros',
  'map',
  'constrain',
  'min',
  'max',
  'abs',
  'pow',
  'sqrt',
  'sq',
  'sin',
  'cos',
  'tan',
  'random',
  'randomSeed',
  'bitRead',
  'bitWrite',
  'bitSet',
  'bitClear',
  'bit',
  'lowByte',
  'highByte',
  'readUltrasonicCm',
  'dhtReadTemp',
  'dhtReadHumidity',
  'soilReadPercent',
  'rfidIsAuthorized',
  'pirDetected',
]);

function pushToken(tokens: CppToken[], type: CppTokenType, text: string): void {
  if (!text) return;
  const prev = tokens[tokens.length - 1];
  if (prev && prev.type === type) {
    prev.text += text;
  } else {
    tokens.push({ type, text });
  }
}

function isIdentStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isIdentChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    (c >= 48 && c <= 57) ||
    c === 95
  );
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

/**
 * Tokenizes a single line of Arduino C++ while threading multi-line block comment state.
 */
export function tokenizeCppLine(
  line: string,
  inBlockComment: boolean
): { tokens: CppToken[]; inBlockComment: boolean } {
  const tokens: CppToken[] = [];
  const len = line.length;
  let i = 0;
  let blockComment = inBlockComment;

  // Handle preprocessor directive at start of non-comment line
  if (!blockComment) {
    let wsEnd = 0;
    while (wsEnd < len && (line[wsEnd] === ' ' || line[wsEnd] === '\t')) wsEnd++;
    if (wsEnd < len && line[wsEnd] === '#') {
      if (wsEnd > 0) pushToken(tokens, 'plain', line.slice(0, wsEnd));
      let dirEnd = wsEnd + 1;
      while (dirEnd < len && isIdentChar(line[dirEnd])) dirEnd++;
      const dirText = line.slice(wsEnd, dirEnd);
      pushToken(tokens, 'preproc', dirText);
      i = dirEnd;

      // Highlight `<Header.h>` inside `#include <...>` cleanly
      if (dirText === '#include') {
        while (i < len && (line[i] === ' ' || line[i] === '\t')) {
          pushToken(tokens, 'plain', line[i]);
          i++;
        }
        if (i < len && line[i] === '<') {
          const closeIdx = line.indexOf('>', i + 1);
          if (closeIdx !== -1) {
            pushToken(tokens, 'string', line.slice(i, closeIdx + 1));
            i = closeIdx + 1;
          }
        }
      }
    }
  }

  while (i < len) {
    // Continuing inside /* ... */ block comment
    if (blockComment) {
      const closeIdx = line.indexOf('*/', i);
      if (closeIdx === -1) {
        pushToken(tokens, 'comment', line.slice(i));
        i = len;
      } else {
        pushToken(tokens, 'comment', line.slice(i, closeIdx + 2));
        i = closeIdx + 2;
        blockComment = false;
      }
      continue;
    }

    const ch = line[i];
    const next = i + 1 < len ? line[i + 1] : '';

    // Single-line comment
    if (ch === '/' && next === '/') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }

    // Multi-line block comment start
    if (ch === '/' && next === '*') {
      const closeIdx = line.indexOf('*/', i + 2);
      if (closeIdx === -1) {
        pushToken(tokens, 'comment', line.slice(i));
        blockComment = true;
        break;
      } else {
        pushToken(tokens, 'comment', line.slice(i, closeIdx + 2));
        i = closeIdx + 2;
        continue;
      }
    }

    // String or char literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushToken(tokens, 'string', line.slice(i, j));
      i = j;
      continue;
    }

    // Numeric literal (decimal, float, hex 0x.., binary 0b..)
    if (isDigit(ch) || (ch === '.' && next !== '' && isDigit(next))) {
      let j = i;
      if (ch === '0' && (next === 'x' || next === 'X')) {
        j += 2;
        while (j < len && /[0-9a-fA-F]/.test(line[j])) j++;
      } else if (ch === '0' && (next === 'b' || next === 'B')) {
        j += 2;
        while (j < len && (line[j] === '0' || line[j] === '1')) j++;
      } else {
        while (j < len && isDigit(line[j])) j++;
        if (j < len && line[j] === '.') {
          j++;
          while (j < len && isDigit(line[j])) j++;
        }
        if (j < len && (line[j] === 'e' || line[j] === 'E')) {
          j++;
          if (j < len && (line[j] === '+' || line[j] === '-')) j++;
          while (j < len && isDigit(line[j])) j++;
        }
      }
      while (j < len && /[uUlLfF]/.test(line[j])) j++;
      pushToken(tokens, 'number', line.slice(i, j));
      i = j;
      continue;
    }

    // Identifier / keyword / type / constant / object / function
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < len && isIdentChar(line[j])) j++;
      const word = line.slice(i, j);

      // Peek past whitespace to see if this identifier is a call
      let peek = j;
      while (peek < len && (line[peek] === ' ' || line[peek] === '\t')) peek++;
      const isCall = peek < len && line[peek] === '(';

      let tokType: CppTokenType = 'plain';
      if (CPP_KEYWORDS.has(word)) {
        tokType = 'keyword';
      } else if (CPP_TYPES.has(word)) {
        tokType = 'type';
      } else if (ARDUINO_OBJECTS.has(word)) {
        tokType = 'object';
      } else if (ARDUINO_CONSTANTS.has(word)) {
        tokType = 'constant';
      } else if (ARDUINO_FUNCTIONS.has(word) || isCall) {
        tokType = 'function';
      } else if (/^B[01]{4,8}$/.test(word)) {
        tokType = 'number';
      }

      pushToken(tokens, tokType, word);
      i = j;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i++;
  }

  return { tokens, inBlockComment: blockComment };
}

/**
 * Highlights an entire Arduino C++ document line-by-line while preserving
 * multi-line block comment continuity across lines.
 */
export function highlightCppCode(code: string): CppToken[][] {
  const lines = code.split('\n');
  const out: CppToken[][] = new Array(lines.length);
  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    const res = tokenizeCppLine(lines[i], inBlockComment);
    out[i] = res.tokens;
    inBlockComment = res.inBlockComment;
  }
  return out;
}

/**
 * Deterministic 2-space Arduino C++ brace/indent auto-formatter.
 * Preserves strings, single-line comments, and multi-line block comments cleanly.
 */
export function formatArduinoCode(code: string): string {
  const normalized = code.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const result: string[] = [];

  let indent = 0;
  let inBlockComment = false;
  let consecutiveBlanks = 0;

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const trimmed = raw.trim();

    if (trimmed.length === 0) {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 2 && result.length > 0) {
        result.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;

    // Inside a continuing multi-line block comment: preserve comment line cleanly
    if (inBlockComment) {
      const pad = '  '.repeat(indent);
      result.push(trimmed.startsWith('*') ? `${pad} ${trimmed}` : `${pad}${trimmed}`);
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }

    // Preprocessor directives flush at column 0
    if (trimmed.startsWith('#')) {
      result.push(trimmed);
      continue;
    }

    // Count leading closing braces before this line
    let leadingClose = 0;
    while (leadingClose < trimmed.length && trimmed[leadingClose] === '}') {
      leadingClose++;
    }

    // Scan braces outside strings and comments
    let opens = 0;
    let closes = 0;
    let inStr: '"' | "'" | null = null;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      const next = i + 1 < trimmed.length ? trimmed[i + 1] : '';

      if (inStr) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === '/' && next === '/') {
        break;
      }
      if (ch === '/' && next === '*') {
        const end = trimmed.indexOf('*/', i + 2);
        if (end === -1) {
          inBlockComment = true;
          break;
        }
        i = end + 1;
        continue;
      }
      if (ch === '{') opens++;
      else if (ch === '}') closes++;
    }

    const isCaseLabel = /^(case\b[^:]*:|default\s*:)/.test(trimmed);
    const lineIndent = Math.max(
      0,
      indent - leadingClose - (isCaseLabel && leadingClose === 0 ? 1 : 0)
    );
    result.push(`${'  '.repeat(lineIndent)}${trimmed}`);

    indent = Math.max(0, indent + opens - closes);
  }

  // Strip trailing blank lines and append single final newline
  while (result.length > 0 && result[result.length - 1] === '') {
    result.pop();
  }
  return result.length > 0 ? `${result.join('\n')}\n` : '';
}

// ---------------------------------------------------------------------------
// Board-Aware IntelliSense Catalog & Variable Type Scanner
// ---------------------------------------------------------------------------

interface MethodSpec {
  label: string;
  insertText: string;
  detail: string;
}

const SERIAL_METHODS: readonly MethodSpec[] = [
  { label: 'begin', insertText: 'begin(9600)', detail: 'void Serial.begin(baud)' },
  { label: 'println', insertText: 'println()', detail: 'Serial.println(val, [fmt])' },
  { label: 'print', insertText: 'print()', detail: 'Serial.print(val, [fmt])' },
  { label: 'available', insertText: 'available()', detail: 'int Serial.available()' },
  { label: 'read', insertText: 'read()', detail: 'int Serial.read()' },
  { label: 'peek', insertText: 'peek()', detail: 'int Serial.peek()' },
  { label: 'readString', insertText: 'readString()', detail: 'String Serial.readString()' },
  {
    label: 'readStringUntil',
    insertText: "readStringUntil('\\n')",
    detail: 'String Serial.readStringUntil(char)',
  },
  { label: 'parseInt', insertText: 'parseInt()', detail: 'long Serial.parseInt()' },
  { label: 'parseFloat', insertText: 'parseFloat()', detail: 'float Serial.parseFloat()' },
  { label: 'write', insertText: 'write()', detail: 'size_t Serial.write(val)' },
];

const LCD_METHODS: readonly MethodSpec[] = [
  { label: 'begin', insertText: 'begin(16, 4)', detail: 'lcd.begin(cols, rows)' },
  { label: 'init', insertText: 'init()', detail: 'lcd.init() (I2C)' },
  { label: 'backlight', insertText: 'backlight()', detail: 'lcd.backlight()' },
  { label: 'noBacklight', insertText: 'noBacklight()', detail: 'lcd.noBacklight()' },
  { label: 'clear', insertText: 'clear()', detail: 'lcd.clear()' },
  { label: 'home', insertText: 'home()', detail: 'lcd.home()' },
  { label: 'setCursor', insertText: 'setCursor(0, 0)', detail: 'lcd.setCursor(col, row)' },
  { label: 'print', insertText: 'print("")', detail: 'lcd.print(val)' },
];

const OLED_METHODS: readonly MethodSpec[] = [
  { label: 'begin', insertText: 'begin()', detail: 'oled.begin()' },
  { label: 'clear', insertText: 'clear()', detail: 'oled.clear()' },
  { label: 'clearDisplay', insertText: 'clearDisplay()', detail: 'display.clearDisplay()' },
  { label: 'setHeader', insertText: 'setHeader("")', detail: 'oled.setHeader(title)' },
  { label: 'print', insertText: 'print(0, "")', detail: 'oled.print(row, text)' },
  { label: 'println', insertText: 'println("")', detail: 'oled.println(text)' },
  { label: 'setCursor', insertText: 'setCursor(0, 0)', detail: 'display.setCursor(x, y)' },
  { label: 'display', insertText: 'display()', detail: 'display.display()' },
];

const SERVO_METHODS: readonly MethodSpec[] = [
  { label: 'attach', insertText: 'attach(9)', detail: 'servo.attach(pin)' },
  { label: 'write', insertText: 'write(90)', detail: 'servo.write(angleDeg)' },
  { label: 'read', insertText: 'read()', detail: 'int servo.read()' },
  { label: 'attached', insertText: 'attached()', detail: 'bool servo.attached()' },
  { label: 'detach', insertText: 'detach()', detail: 'servo.detach()' },
];

const DHT_METHODS: readonly MethodSpec[] = [
  { label: 'begin', insertText: 'begin()', detail: 'dht.begin()' },
  { label: 'readTemperature', insertText: 'readTemperature()', detail: 'float dht.readTemperature()' },
  { label: 'readHumidity', insertText: 'readHumidity()', detail: 'float dht.readHumidity()' },
];

const STRING_METHODS: readonly MethodSpec[] = [
  { label: 'length', insertText: 'length()', detail: 'unsigned int s.length()' },
  { label: 'trim', insertText: 'trim()', detail: 'void s.trim()' },
  { label: 'toUpperCase', insertText: 'toUpperCase()', detail: 'void s.toUpperCase()' },
  { label: 'toLowerCase', insertText: 'toLowerCase()', detail: 'void s.toLowerCase()' },
  { label: 'indexOf', insertText: 'indexOf("")', detail: 'int s.indexOf(sub)' },
  { label: 'substring', insertText: 'substring(0)', detail: 'String s.substring(from, [to])' },
  { label: 'startsWith', insertText: 'startsWith("")', detail: 'bool s.startsWith(prefix)' },
  { label: 'endsWith', insertText: 'endsWith("")', detail: 'bool s.endsWith(suffix)' },
  { label: 'equals', insertText: 'equals("")', detail: 'bool s.equals(other)' },
  {
    label: 'equalsIgnoreCase',
    insertText: 'equalsIgnoreCase("")',
    detail: 'bool s.equalsIgnoreCase(other)',
  },
  { label: 'replace', insertText: 'replace("", "")', detail: 'void s.replace(a, b)' },
  { label: 'toInt', insertText: 'toInt()', detail: 'long s.toInt()' },
  { label: 'toFloat', insertText: 'toFloat()', detail: 'float s.toFloat()' },
  { label: 'charAt', insertText: 'charAt(0)', detail: 'char s.charAt(index)' },
];

type DeclaredVarKind = 'Servo' | 'LiquidCrystal' | 'OLED' | 'DHT' | 'String';

function scanDeclaredVariables(code: string): Map<string, DeclaredVarKind> {
  const vars = new Map<string, DeclaredVarKind>();
  const patterns: Array<{ regex: RegExp; kind: DeclaredVarKind }> = [
    { regex: /\bServo\s+([A-Za-z_]\w*)\b/g, kind: 'Servo' },
    { regex: /\bLiquidCrystal(?:_I2C)?\s+([A-Za-z_]\w*)\b/g, kind: 'LiquidCrystal' },
    { regex: /\bAdafruit_SSD1306\s+([A-Za-z_]\w*)\b/g, kind: 'OLED' },
    { regex: /\bDHT\s+([A-Za-z_]\w*)\b/g, kind: 'DHT' },
    { regex: /\bString\s+([A-Za-z_]\w*)\b/g, kind: 'String' },
  ];
  for (const { regex, kind } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(code)) !== null) {
      vars.set(m[1], kind);
    }
  }
  return vars;
}

const UNO_PWM_PINS = new Set(['D3', 'D5', 'D6', 'D9', 'D10', 'D11']);

function buildBoardPins(boardType: SketchBoardType): Array<{
  label: string;
  insertText: string;
  detail: string;
  kind: CompletionKind;
}> {
  if (boardType === 'esp32') {
    const espPins: Array<[string, string]> = [
      ['D2', 'GPIO2 · Built-in LED / PWM'],
      ['D4', 'GPIO4 · Digital / PWM'],
      ['D5', 'GPIO5 · SPI SS / PWM'],
      ['D12', 'GPIO12 · Digital / PWM'],
      ['D13', 'GPIO13 · Digital / PWM'],
      ['D14', 'GPIO14 · Digital / PWM'],
      ['D15', 'GPIO15 · Digital / PWM'],
      ['D16', 'GPIO16 · UART2 RX / PWM'],
      ['D17', 'GPIO17 · UART2 TX / PWM'],
      ['D18', 'GPIO18 · SPI SCK / PWM'],
      ['D19', 'GPIO19 · SPI MISO / PWM'],
      ['D21', 'GPIO21 · I2C SDA'],
      ['D22', 'GPIO22 · I2C SCL'],
      ['D23', 'GPIO23 · SPI MOSI'],
      ['D25', 'GPIO25 · DAC1 / PWM'],
      ['D26', 'GPIO26 · DAC2 / PWM'],
      ['D27', 'GPIO27 · Digital / PWM'],
      ['D32', 'GPIO32 · ADC1_CH4'],
      ['D33', 'GPIO33 · ADC1_CH5'],
      ['VP', 'GPIO36 · ADC1_CH0 (Input Only)'],
      ['VN', 'GPIO39 · ADC1_CH3 (Input Only)'],
    ];
    return espPins.map(([label, detail]) => ({
      label,
      insertText: label,
      detail,
      kind: 'pin',
    }));
  }

  const unoPins: Array<{ label: string; insertText: string; detail: string; kind: CompletionKind }> = [];
  for (let d = 0; d <= 13; d++) {
    const label = `D${d}`;
    const detail =
      d === 13
        ? 'Digital Pin 13 · Built-in LED'
        : UNO_PWM_PINS.has(label)
          ? `Digital Pin ${d} · PWM (~)`
          : d === 0
            ? 'Digital Pin 0 · UART RX'
            : d === 1
              ? 'Digital Pin 1 · UART TX'
              : `Digital Pin ${d}`;
    unoPins.push({ label, insertText: label, detail, kind: 'pin' });
  }
  for (let a = 0; a <= 5; a++) {
    const label = `A${a}`;
    const detail =
      a === 4
        ? 'Analog Input A4 · I2C SDA'
        : a === 5
          ? 'Analog Input A5 · I2C SCL'
          : `Analog Input ${label} (10-bit ADC)`;
    unoPins.push({ label, insertText: label, detail, kind: 'pin' });
  }
  return unoPins;
}

const STATIC_COMPLETIONS: readonly {
  label: string;
  insertText: string;
  detail: string;
  kind: CompletionKind;
}[] = [
  // Constants
  { label: 'HIGH', insertText: 'HIGH', detail: 'Logic HIGH (1)', kind: 'constant' },
  { label: 'LOW', insertText: 'LOW', detail: 'Logic LOW (0)', kind: 'constant' },
  { label: 'OUTPUT', insertText: 'OUTPUT', detail: 'Pin mode OUTPUT', kind: 'constant' },
  { label: 'INPUT', insertText: 'INPUT', detail: 'Pin mode INPUT', kind: 'constant' },
  {
    label: 'INPUT_PULLUP',
    insertText: 'INPUT_PULLUP',
    detail: 'Pin mode INPUT with internal pull-up',
    kind: 'constant',
  },
  {
    label: 'LED_BUILTIN',
    insertText: 'LED_BUILTIN',
    detail: 'Onboard LED pin (D13 Uno / D2 ESP32)',
    kind: 'constant',
  },
  { label: 'HEX', insertText: 'HEX', detail: 'Base-16 print format', kind: 'constant' },
  { label: 'BIN', insertText: 'BIN', detail: 'Base-2 print format', kind: 'constant' },
  { label: 'OCT', insertText: 'OCT', detail: 'Base-8 print format', kind: 'constant' },
  { label: 'DEC', insertText: 'DEC', detail: 'Base-10 print format', kind: 'constant' },
  // Objects & Types
  { label: 'Serial', insertText: 'Serial.', detail: 'Hardware UART Serial Monitor', kind: 'object' },
  { label: 'lcd', insertText: 'lcd.', detail: 'Built-in 16×4 LCD display', kind: 'object' },
  { label: 'oled', insertText: 'oled.', detail: 'Built-in 128×64 OLED display', kind: 'object' },
  { label: 'display', insertText: 'display.', detail: 'SSD1306 OLED display alias', kind: 'object' },
  { label: 'Servo', insertText: 'Servo ', detail: 'SG90 Servo motor controller class', kind: 'type' },
  { label: 'String', insertText: 'String ', detail: 'Arduino String class', kind: 'type' },
  { label: 'LiquidCrystal', insertText: 'LiquidCrystal ', detail: 'Parallel LCD class', kind: 'type' },
  { label: 'LiquidCrystal_I2C', insertText: 'LiquidCrystal_I2C ', detail: 'I2C LCD class', kind: 'type' },
  { label: 'DHT', insertText: 'DHT ', detail: 'DHT11/DHT22 sensor class', kind: 'type' },
  // Core Hardware & Timing Functions
  { label: 'pinMode', insertText: 'pinMode(pin, OUTPUT);', detail: 'void pinMode(pin, mode)', kind: 'function' },
  { label: 'digitalWrite', insertText: 'digitalWrite(pin, HIGH);', detail: 'void digitalWrite(pin, val)', kind: 'function' },
  { label: 'digitalRead', insertText: 'digitalRead(pin)', detail: 'int digitalRead(pin)', kind: 'function' },
  { label: 'analogWrite', insertText: 'analogWrite(pin, 128);', detail: 'void analogWrite(pin, 0..255)', kind: 'function' },
  { label: 'analogRead', insertText: 'analogRead(A0)', detail: 'int analogRead(pin)', kind: 'function' },
  { label: 'pulseIn', insertText: 'pulseIn(pin, HIGH)', detail: 'unsigned long pulseIn(pin, val, [timeout])', kind: 'function' },
  { label: 'tone', insertText: 'tone(pin, 1000);', detail: 'void tone(pin, freqHz, [durationMs])', kind: 'function' },
  { label: 'noTone', insertText: 'noTone(pin);', detail: 'void noTone(pin)', kind: 'function' },
  { label: 'shiftOut', insertText: 'shiftOut(dataPin, clockPin, MSBFIRST, val);', detail: 'void shiftOut(data, clk, order, val)', kind: 'function' },
  { label: 'delay', insertText: 'delay(500);', detail: 'void delay(ms)', kind: 'function' },
  { label: 'delayMicroseconds', insertText: 'delayMicroseconds(10);', detail: 'void delayMicroseconds(us)', kind: 'function' },
  { label: 'millis', insertText: 'millis()', detail: 'unsigned long millis()', kind: 'function' },
  { label: 'micros', insertText: 'micros()', detail: 'unsigned long micros()', kind: 'function' },
  // Math, Random & Bit Helpers
  { label: 'map', insertText: 'map(val, 0, 1023, 0, 255)', detail: 'long map(x, inMin, inMax, outMin, outMax)', kind: 'function' },
  { label: 'constrain', insertText: 'constrain(val, 0, 255)', detail: 'T constrain(x, min, max)', kind: 'function' },
  { label: 'random', insertText: 'random(0, 100)', detail: 'long random([min], max)', kind: 'function' },
  { label: 'randomSeed', insertText: 'randomSeed(42);', detail: 'void randomSeed(seed)', kind: 'function' },
  { label: 'bitRead', insertText: 'bitRead(x, n)', detail: 'int bitRead(x, bitIdx)', kind: 'function' },
  { label: 'bitWrite', insertText: 'bitWrite(x, n, b);', detail: 'void bitWrite(x, bitIdx, val)', kind: 'function' },
  { label: 'bitSet', insertText: 'bitSet(x, n);', detail: 'void bitSet(x, bitIdx)', kind: 'function' },
  { label: 'bitClear', insertText: 'bitClear(x, n);', detail: 'void bitClear(x, bitIdx)', kind: 'function' },
  // CircuitLoft Live 3D Sensor Bridge Helpers
  { label: 'readUltrasonicCm', insertText: 'readUltrasonicCm()', detail: 'float HC-SR04 live 3D raycast distance (cm)', kind: 'function' },
  { label: 'dhtReadTemp', insertText: 'dhtReadTemp()', detail: 'float DHT22 live temperature (°C)', kind: 'function' },
  { label: 'dhtReadHumidity', insertText: 'dhtReadHumidity()', detail: 'float DHT22 live relative humidity (%)', kind: 'function' },
  { label: 'soilReadPercent', insertText: 'soilReadPercent()', detail: 'float Soil moisture sensor (%)', kind: 'function' },
  { label: 'rfidIsAuthorized', insertText: 'rfidIsAuthorized()', detail: 'bool RC522 RFID tag authorized?', kind: 'function' },
  { label: 'pirDetected', insertText: 'pirDetected()', detail: 'bool HC-SR501 PIR motion detected?', kind: 'function' },
];

/**
 * Returns board-aware IntelliSense completions at `cursorPos`.
 * - After `.`: resolves methods for `Serial`, `lcd`, `oled`, `display`, or declared `Servo`/`LiquidCrystal`/`OLED`/`DHT`/`String` variables.
 * - Otherwise: matches board pins (`Uno` vs `ESP32`), constants, functions, objects, and declared variables once >= 2 chars (or on `forceAll` / `Ctrl+Space`).
 */
export function getArduinoCompletions(
  code: string,
  cursorPos: number,
  boardType: SketchBoardType,
  forceAll = false
): ArduinoCompletionItem[] {
  const before = code.slice(0, Math.max(0, Math.min(cursorPos, code.length)));

  // Skip completions inside single-line comment on current line
  const lastNewline = before.lastIndexOf('\n');
  const linePrefix = before.slice(lastNewline + 1);
  if (linePrefix.includes('//')) return [];

  const declaredVars = scanDeclaredVariables(code);

  // 1. Dot-completion (`obj.` or `obj.pr`)
  const dotMatch = /([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/.exec(linePrefix);
  const trailingDotMatch = !dotMatch ? /([A-Za-z_]\w*)\.$/.exec(linePrefix) : null;
  if (dotMatch || trailingDotMatch) {
    const objName = dotMatch ? dotMatch[1] : trailingDotMatch![1];
    const memberPrefix = (dotMatch ? dotMatch[2] : '').toLowerCase();
    const replaceStart = cursorPos - (dotMatch ? dotMatch[2].length : 0);

    let methods: readonly MethodSpec[] | null = null;
    if (objName === 'Serial' || objName === 'Serial1' || objName === 'Serial2') {
      methods = SERIAL_METHODS;
    } else if (objName === 'lcd') {
      methods = LCD_METHODS;
    } else if (objName === 'oled' || objName === 'display') {
      methods = OLED_METHODS;
    } else {
      const varKind = declaredVars.get(objName);
      if (varKind === 'Servo') methods = SERVO_METHODS;
      else if (varKind === 'LiquidCrystal') methods = LCD_METHODS;
      else if (varKind === 'OLED') methods = OLED_METHODS;
      else if (varKind === 'DHT') methods = DHT_METHODS;
      else if (varKind === 'String') methods = STRING_METHODS;
    }

    if (!methods) return [];
    return methods
      .filter((m) => !memberPrefix || m.label.toLowerCase().includes(memberPrefix))
      .sort((a, b) => {
        const aStarts = a.label.toLowerCase().startsWith(memberPrefix) ? 0 : 1;
        const bStarts = b.label.toLowerCase().startsWith(memberPrefix) ? 0 : 1;
        return aStarts - bStarts || a.label.localeCompare(b.label);
      })
      .slice(0, 12)
      .map((m) => ({
        label: m.label,
        insertText: m.insertText,
        detail: m.detail,
        kind: 'method',
        replaceStart,
      }));
  }

  // 2. Identifier completion (>= 2 chars, or forceAll via Ctrl+Space)
  const identMatch = /([A-Za-z_]\w*)$/.exec(linePrefix);
  const rawPrefix = identMatch ? identMatch[1] : '';
  if (!forceAll && rawPrefix.length < 2) return [];

  const q = rawPrefix.toLowerCase();
  const replaceStart = cursorPos - rawPrefix.length;

  const boardPins = buildBoardPins(boardType);
  const varEntries: Array<{
    label: string;
    insertText: string;
    detail: string;
    kind: CompletionKind;
  }> = Array.from(declaredVars.entries()).map(([name, kind]) => ({
    label: name,
    insertText: name,
    detail: `Declared ${kind}`,
    kind: 'object',
  }));

  const pool = [...varEntries, ...STATIC_COMPLETIONS, ...boardPins];
  const seen = new Set<string>();
  const matches: Array<{
    item: (typeof pool)[number];
    score: number;
  }> = [];

  for (const item of pool) {
    if (seen.has(item.label)) continue;
    seen.add(item.label);
    const lower = item.label.toLowerCase();
    if (q && !lower.includes(q)) continue;
    // Skip exact already-typed match when auto-triggering (unless forced)
    if (!forceAll && lower === q) continue;
    const score = !q ? 1 : lower.startsWith(q) ? 0 : 2;
    matches.push({ item, score });
  }

  matches.sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label));

  return matches.slice(0, 12).map(({ item }) => ({
    label: item.label,
    insertText: item.insertText,
    detail: item.detail,
    kind: item.kind,
    replaceStart,
  }));
}
