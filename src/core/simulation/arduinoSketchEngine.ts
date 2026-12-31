/**
 * CircuitLoft — Phase 7 Real Sandboxed Arduino C++ Sketch Engine & Virtual-Clock Interpreter
 *
 * Zero-`eval`, deterministic, browser-safe Arduino C++ tokenizer + recursive-descent AST parser
 * + cooperative generator-based virtual-clock runtime supporting:
 *  - Preprocessor: `#include <...>`, `#define NAME VALUE`
 *  - Types & declarations: `int`, `float`, `double`, `bool`, `long`, `unsigned long`, `byte`, `char`, `String`, `const`, `Servo`
 *  - Control flow: `if / else if / else`, `for`, `while`, `do-while`, `break`, `continue`, `return`, user helper functions
 *  - Full arithmetic, logical, bitwise, comparison, compound assignments, `++`/`--`, ternary `?:`, casts
 *  - Hardware APIs: `pinMode`, `digitalWrite`, `digitalRead`, `analogWrite`, `analogRead`, `delay`, `delayMicroseconds`,
 *    `millis`, `micros`, `Servo.attach/write/read`, `Serial.begin/print/println`,
 *    `lcd.begin/clear/setCursor/print`, `oled.begin/clear/print/println/setHeader`,
 *    and sensor helpers `readUltrasonicCm`, `dhtReadTemp`, `dhtReadHumidity`, `soilReadPercent`, `rfidIsAuthorized`, `pirDetected`.
 */

import type { ArduinoCompileError } from '../contracts';
import type { OledRenderData } from './pixelDisplayEngine';

// ---------------------------------------------------------------------------
// Public Types & 6 Starter Templates
// ---------------------------------------------------------------------------

export type SketchBoardType = 'arduino-uno' | 'esp32';

export interface ArduinoCompileResult {
  ok: boolean;
  program?: ParsedProgram;
  error?: ArduinoCompileError;
}

export interface ArduinoSketchTemplate {
  id:
    | 'blink-d13'
    | 'servo-sweep'
    | 'ultrasonic-lcd'
    | 'dht-oled'
    | 'pir-alarm'
    | 'pot-serial'
    | 'serial-cmd';
  titleFa: string;
  titleEn: string;
  boardHint: SketchBoardType | 'both';
  code: string;
}

export const ARDUINO_SKETCH_TEMPLATES: readonly ArduinoSketchTemplate[] = [
  {
    id: 'blink-d13',
    titleFa: 'چشمک‌زن پایه D13 + سریال (Blink)',
    titleEn: 'Blink D13 + Serial Monitor',
    boardHint: 'both',
    code: `// CircuitLoft — Blink LED on D13
const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
  Serial.println("CIRCUITLOFT BLINK READY");
}

void loop() {
  digitalWrite(ledPin, HIGH);
  Serial.println("LED ON");
  delay(500);

  digitalWrite(ledPin, LOW);
  Serial.println("LED OFF");
  delay(500);
}
`,
  },
  {
    id: 'servo-sweep',
    titleFa: 'جاروب سروو SG90 روی D9 (Servo Sweep)',
    titleEn: 'SG90 Servo Sweep (D9)',
    boardHint: 'arduino-uno',
    code: `#include <Servo.h>

Servo myServo;

void setup() {
  myServo.attach(9);
  Serial.begin(9600);
  Serial.println("SERVO SWEEP READY");
}

void loop() {
  for (int angle = 15; angle <= 165; angle += 30) {
    myServo.write(angle);
    Serial.print("Angle: ");
    Serial.println(angle);
    delay(350);
  }
  for (int angle = 165; angle >= 15; angle -= 30) {
    myServo.write(angle);
    delay(350);
  }
}
`,
  },
  {
    id: 'ultrasonic-lcd',
    titleFa: 'رادار اولتراسونیک HC-SR04 → LCD 16×4',
    titleEn: 'Ultrasonic HC-SR04 → LCD 16×4',
    boardHint: 'arduino-uno',
    code: `// Read live 3D HC-SR04 obstacle distance & display on 5x8 LCD 16x4
void setup() {
  pinMode(9, OUTPUT);
  Serial.begin(9600);
  lcd.begin(16, 4);
  Serial.println("ULTRASONIC RADAR STARTED");
}

void loop() {
  digitalWrite(9, HIGH);
  float dist = readUltrasonicCm();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("CUSTOM RADAR C++");
  lcd.setCursor(0, 1);
  lcd.print("DIST: ");
  lcd.print(dist);
  lcd.print(" cm");
  lcd.setCursor(0, 3);
  if (dist < 25) {
    lcd.print("STATUS: NEAR!!");
  } else {
    lcd.print("STATUS: CLEAR");
  }

  Serial.print("Distance (cm): ");
  Serial.println(dist);
  delay(300);
}
`,
  },
  {
    id: 'dht-oled',
    titleFa: 'دما و رطوبت DHT22 → OLED 0.96"',
    titleEn: 'DHT22 Weather → Binary OLED',
    boardHint: 'both',
    code: `// Read DHT22 temperature & humidity and render onto 128x64 binary OLED
void setup() {
  Serial.begin(115200);
  oled.begin();
  Serial.println("WEATHER NODE ONLINE");
}

void loop() {
  float t = dhtReadTemp();
  float h = dhtReadHumidity();

  oled.clear();
  oled.setHeader("C++ WEATHER");
  oled.print(0, String(t) + "°C " + String(h) + "%");
  oled.print(1, t > 30 ? "HOT ALERT!" : "TEMP NORMAL");

  Serial.print("Temp: ");
  Serial.print(t);
  Serial.print(" C | RH: ");
  Serial.println(h);
  delay(400);
}
`,
  },
  {
    id: 'pir-alarm',
    titleFa: 'دزدگیر PIR (D2) → رله (D7) + بازر (D8)',
    titleEn: 'PIR Motion (D2) → Relay (D7) + Buzzer (D8)',
    boardHint: 'arduino-uno',
    code: `// Read HC-SR501 PIR on D2 and trigger Relay (D7) + Buzzer (D8)
void setup() {
  pinMode(2, INPUT);
  pinMode(7, OUTPUT);
  pinMode(8, OUTPUT);
  pinMode(13, OUTPUT);
  Serial.begin(9600);
  Serial.println("PIR ALARM ARMED");
}

void loop() {
  int motion = digitalRead(2);
  if (motion == HIGH) {
    digitalWrite(7, HIGH);
    digitalWrite(8, HIGH);
    digitalWrite(13, HIGH);
    Serial.println("ALARM: MOTION DETECTED!");
  } else {
    digitalWrite(7, LOW);
    digitalWrite(8, LOW);
    digitalWrite(13, LOW);
  }
  delay(250);
}
`,
  },
  {
    id: 'pot-serial',
    titleFa: 'خواندن آنالوگ A0 → PWM (D9) + سریال',
    titleEn: 'AnalogRead A0 → PWM (D9) + Serial',
    boardHint: 'arduino-uno',
    code: `// Sample analog voltage on A0, map to 0-255 PWM on D9, log to Serial
void setup() {
  pinMode(9, OUTPUT);
  Serial.begin(9600);
  Serial.println("ADC -> PWM MONITOR");
}

void loop() {
  int adc = analogRead(A0);
  int pwm = map(adc, 0, 1023, 0, 255);
  analogWrite(9, pwm);

  Serial.print("ADC=");
  Serial.print(adc);
  Serial.print("  PWM=");
  Serial.println(pwm);
  delay(300);
}
`,
  },
  {
    id: 'serial-cmd',
    titleFa: 'کنترل سریال دوطرفه (LED + سروو + تله‌متری)',
    titleEn: 'Bidirectional Serial Commands (LED + Servo)',
    boardHint: 'both',
    code: `#include <Servo.h>

// CircuitLoft — Interactive Bidirectional Serial Command Controller
// Send commands in Serial Monitor: ON, OFF, S45, S135, STATUS
Servo armServo;
int currentAngle = 90;
int ledState = 0;

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  armServo.attach(9);
  armServo.write(currentAngle);
  Serial.begin(9600);
  Serial.println("SERIAL CMD READY (ON / OFF / S0..S180 / STATUS)");
}

void loop() {
  if (Serial.available() > 0) {
    String cmd = Serial.readStringUntil('\\n').trim().toUpperCase();
    if (cmd.equals("ON")) {
      ledState = 1;
      digitalWrite(LED_BUILTIN, HIGH);
      Serial.println("OK: LED ON");
    } else if (cmd.equals("OFF")) {
      ledState = 0;
      digitalWrite(LED_BUILTIN, LOW);
      Serial.println("OK: LED OFF");
    } else if (cmd.equals("STATUS")) {
      Serial.print("LED:");
      Serial.print(ledState);
      Serial.print(" Angle:");
      Serial.println(currentAngle);
    } else if (cmd.startsWith("S")) {
      int deg = constrain(cmd.substring(1).toInt(), 0, 180);
      currentAngle = deg;
      armServo.write(currentAngle);
      Serial.print("OK: SERVO=");
      Serial.println(currentAngle);
    }
  }

  float tempC = dhtReadTemp();
  Serial.print("Angle:");
  Serial.print(currentAngle);
  Serial.print(" Temp:");
  Serial.println(tempC, 1);
  delay(400);
}
`,
  },
];

/**
 * Phase 16: Returns an authentic, working C++ sketch tailored to the MCU's active
 * built-in program & board type so opening the Code Editor on ANY lab pre-loads
 * the real matching circuit firmware (NOT generic Blink D13!).
 * Calling with no arguments preserves default Blink D13 compatibility.
 */
export function getDefaultArduinoSketch(
  program?: string,
  boardType: SketchBoardType = 'arduino-uno'
): string {
  const isUno = boardType === 'arduino-uno';
  const ledPin = isUno ? 13 : 2;
  const baud = isUno ? 9600 : 115200;

  switch (program) {
    case 'motion-alarm': {
      const pirPin = isUno ? 2 : 13;
      const relayPin = isUno ? 7 : 5;
      const buzzerPin = isUno ? 8 : 4;
      return `// CircuitLoft — PIR Motion Alarm (Relay + Buzzer + LED)
const int pirPin = ${pirPin};
const int relayPin = ${relayPin};
const int buzzerPin = ${buzzerPin};
const int ledPin = ${ledPin};

void setup() {
  pinMode(pirPin, INPUT);
  pinMode(relayPin, OUTPUT);
  pinMode(buzzerPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
  Serial.begin(${baud});
  Serial.println("PIR MOTION ALARM ARMED");
}

void loop() {
  int motion = digitalRead(pirPin);
  if (motion == HIGH || pirDetected()) {
    digitalWrite(relayPin, HIGH);
    digitalWrite(buzzerPin, HIGH);
    digitalWrite(ledPin, HIGH);
    Serial.println("ALARM: MOTION DETECTED!");
  } else {
    digitalWrite(relayPin, LOW);
    digitalWrite(buzzerPin, LOW);
    digitalWrite(ledPin, LOW);
  }
  delay(150);
}
`;
    }

    case 'ultrasonic-alarm': {
      const trigPin = isUno ? 9 : 18;
      const buzzerPin = isUno ? 8 : 4;
      const warnPin = isUno ? 6 : 19;
      return `// CircuitLoft — Ultrasonic Proximity Alarm (< 25 cm -> Buzzer + OLED)
const int trigPin = ${trigPin};
const int buzzerPin = ${buzzerPin};
const int warnPin = ${warnPin};
const int ledPin = ${ledPin};

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(buzzerPin, OUTPUT);
  pinMode(warnPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
  oled.begin();
  Serial.begin(${baud});
  Serial.println("PROXIMITY ALARM READY");
}

void loop() {
  digitalWrite(trigPin, HIGH);
  float dist = readUltrasonicCm();
  bool alarm = (dist > 0 && dist < 25);

  digitalWrite(buzzerPin, alarm ? HIGH : LOW);
  digitalWrite(warnPin, alarm ? HIGH : LOW);
  digitalWrite(ledPin, alarm ? HIGH : LOW);

  oled.clear();
  oled.setHeader("PROXIMITY ALERT");
  oled.print(0, dist > 0 ? (String(dist) + " cm") : "NO TARGET");
  oled.print(1, alarm ? "OBJECT <25cm BUZZ!" : "SAFE RANGE");

  Serial.print("Distance: ");
  Serial.println(dist);
  delay(150);
}
`;
    }

    case 'ultrasonic-lcd': {
      if (isUno) return ARDUINO_SKETCH_TEMPLATES[2].code;
      return `// CircuitLoft — Ultrasonic HC-SR04 -> LCD 16x4 (ESP32)
void setup() {
  pinMode(18, OUTPUT);
  Serial.begin(115200);
  lcd.begin(16, 4);
  Serial.println("ULTRASONIC RADAR STARTED");
}

void loop() {
  digitalWrite(18, HIGH);
  float dist = readUltrasonicCm();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("ULTRASONIC RADAR");
  lcd.setCursor(0, 1);
  lcd.print("DIST: ");
  lcd.print(dist);
  lcd.print(" cm");
  lcd.setCursor(0, 3);
  lcd.print((dist > 0 && dist < 25) ? "STATUS: NEAR!!" : "STATUS: CLEAR");
  delay(200);
}
`;
    }

    case 'weather-lcd': {
      const buzzerPin = isUno ? 8 : 4;
      return `// CircuitLoft — DHT22 Weather Station -> LCD 16x4
const int buzzerPin = ${buzzerPin};
const int ledPin = ${ledPin};

void setup() {
  pinMode(buzzerPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
  lcd.begin(16, 4);
  Serial.begin(${baud});
  Serial.println("WEATHER STATION ONLINE");
}

void loop() {
  float t = dhtReadTemp();
  float h = dhtReadHumidity();
  bool overheat = (t > 35.0);

  digitalWrite(buzzerPin, overheat ? HIGH : LOW);
  digitalWrite(ledPin, overheat ? HIGH : LOW);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("WEATHER STATION");
  lcd.setCursor(0, 1);
  lcd.print("TEMP: ");
  lcd.print(t);
  lcd.print(" C");
  lcd.setCursor(0, 2);
  lcd.print("HUM : ");
  lcd.print(h);
  lcd.print("% RH");
  lcd.setCursor(0, 3);
  lcd.print(overheat ? "ALERT: OVERHEAT!" : "STATUS: NORMAL");

  Serial.print("T=");
  Serial.print(t);
  Serial.print("C RH=");
  Serial.println(h);
  delay(300);
}
`;
    }

    case 'soil-irrigation': {
      const inPin = isUno ? 2 : 13;
      const relayPin = isUno ? 7 : 5;
      return `// CircuitLoft — Smart Soil Moisture Auto-Irrigation -> Relay
const int soilDoPin = ${inPin};
const int relayPin = ${relayPin};
const int ledPin = ${ledPin};

void setup() {
  pinMode(soilDoPin, INPUT);
  pinMode(relayPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
  Serial.begin(${baud});
  Serial.println("IRRIGATION CONTROLLER READY");
}

void loop() {
  int dry = digitalRead(soilDoPin);
  int pct = soilReadPercent();
  digitalWrite(relayPin, dry == HIGH ? HIGH : LOW);
  digitalWrite(ledPin, dry == HIGH ? HIGH : LOW);

  Serial.print("Soil Moisture: ");
  Serial.print(pct);
  Serial.println(dry == HIGH ? "% -> PUMP ON" : "% -> PUMP OFF");
  delay(250);
}
`;
    }

    case 'rfid-lock': {
      const servoPin = isUno ? 9 : 18;
      const greenPin = isUno ? 6 : 4;
      return `#include <Servo.h>

// CircuitLoft — RFID-RC522 Smart Access Lock -> SG90 Servo + OLED
Servo lockServo;
const int greenLedPin = ${greenPin};

void setup() {
  lockServo.attach(${servoPin});
  pinMode(greenLedPin, OUTPUT);
  oled.begin();
  Serial.begin(${baud});
  Serial.println("RFID SMART LOCK READY");
}

void loop() {
  int auth = rfidIsAuthorized();
  if (auth) {
    lockServo.write(90);
    digitalWrite(greenLedPin, HIGH);
    oled.clear();
    oled.setHeader("RFID ACCESS");
    oled.print(0, "GRANTED");
    oled.print(1, "LOCK OPEN 90 deg");
    Serial.println("ACCESS GRANTED");
  } else {
    lockServo.write(0);
    digitalWrite(greenLedPin, LOW);
    oled.clear();
    oled.setHeader("RFID ACCESS");
    oled.print(0, "LOCKED");
    oled.print(1, "TAP RFID CARD");
  }
  delay(200);
}
`;
    }

    case 'pwm-servo': {
      if (isUno) return ARDUINO_SKETCH_TEMPLATES[1].code;
      return `#include <Servo.h>

Servo myServo;

void setup() {
  myServo.attach(18);
  Serial.begin(115200);
  Serial.println("ESP32 SERVO SWEEP READY");
}

void loop() {
  for (int angle = 15; angle <= 165; angle += 30) {
    myServo.write(angle);
    delay(300);
  }
  for (int angle = 165; angle >= 15; angle -= 30) {
    myServo.write(angle);
    delay(300);
  }
}
`;
    }

    case 'sensor-display':
      return ARDUINO_SKETCH_TEMPLATES[3].code;

    default:
      if (!isUno) {
        return `// CircuitLoft — Blink LED on ESP32 D2
const int ledPin = 2;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32 BLINK READY");
}

void loop() {
  digitalWrite(ledPin, HIGH);
  Serial.println("LED ON");
  delay(500);

  digitalWrite(ledPin, LOW);
  Serial.println("LED OFF");
  delay(500);
}
`;
      }
      return ARDUINO_SKETCH_TEMPLATES[0].code;
  }
}

// ---------------------------------------------------------------------------
// Stage 1: Line-Preserving Preprocessor & Tokenizer
// ---------------------------------------------------------------------------

type TokenKind = 'num' | 'str' | 'id' | 'op' | 'punc' | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
}

class CompileFailure extends Error {
  public readonly line: number;
  public readonly messageEn: string;
  public readonly messageFa: string;

  constructor(line: number, messageEn: string, messageFa: string) {
    super(messageEn);
    this.line = line;
    this.messageEn = messageEn;
    this.messageFa = messageFa;
  }
}

const TWO_CHAR_OPS = new Set([
  '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '++', '--', '<<', '>>',
]);

const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~', '?', ':']);
const PUNCS = new Set(['(', ')', '{', '}', '[', ']', ';', ',', '.']);

function preprocessAndTokenize(source: string): Token[] {
  const macros = new Map<string, string>();
  const lines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const cleanedLines: string[] = [];

  let inBlockComment = false;

  for (let idx = 0; idx < lines.length; idx++) {
    let raw = lines[idx];
    let out = '';
    let i = 0;
    let inStr = false;
    let inChar = false;

    while (i < raw.length) {
      const ch = raw[i];
      const next = raw[i + 1];

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 2;
        } else {
          i++;
        }
        continue;
      }

      if (inStr) {
        out += ch;
        if (ch === '\\' && i + 1 < raw.length) {
          out += raw[i + 1];
          i += 2;
          continue;
        }
        if (ch === '"') inStr = false;
        i++;
        continue;
      }

      if (inChar) {
        out += ch;
        if (ch === '\\' && i + 1 < raw.length) {
          out += raw[i + 1];
          i += 2;
          continue;
        }
        if (ch === "'") inChar = false;
        i++;
        continue;
      }

      if (ch === '"') {
        inStr = true;
        out += ch;
        i++;
      } else if (ch === "'") {
        inChar = true;
        out += ch;
        i++;
      } else if (ch === '/' && next === '/') {
        break;
      } else if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 2;
      } else {
        out += ch;
        i++;
      }
    }

    const trimmed = out.trim();
    if (trimmed.startsWith('#')) {
      const defMatch = trimmed.match(/^#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/);
      if (defMatch) {
        macros.set(defMatch[1], defMatch[2].trim());
      }
      // Preserve line index by emitting empty line
      cleanedLines.push('');
    } else {
      cleanedLines.push(out);
    }
  }

  if (inBlockComment) {
    throw new CompileFailure(
      lines.length,
      'Unterminated block comment (/* ... */)',
      'توضیحات بلوکی (/* ... */) بسته نشده است'
    );
  }

  const tokenizeFragment = (text: string, lineNum: number, expandMacros: boolean): Token[] => {
    const out: Token[] = [];
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // String literal
      if (ch === '"') {
        let str = '';
        i++;
        let closed = false;
        while (i < text.length) {
          const c = text[i];
          if (c === '\\' && i + 1 < text.length) {
            const esc = text[i + 1];
            if (esc === 'n') str += '\n';
            else if (esc === 't') str += '\t';
            else if (esc === 'r') str += '\r';
            else str += esc;
            i += 2;
            continue;
          }
          if (c === '"') {
            closed = true;
            i++;
            break;
          }
          str += c;
          i++;
        }
        if (!closed) {
          throw new CompileFailure(
            lineNum,
            `Unterminated string literal on line ${lineNum}`,
            `رشته متنی در خط ${lineNum} با علامت " بسته نشده است`
          );
        }
        out.push({ kind: 'str', value: str, line: lineNum });
        continue;
      }

      // Char literal 'A' -> numeric ASCII code
      if (ch === "'") {
        let val = '';
        i++;
        if (i < text.length && text[i] === '\\' && i + 1 < text.length) {
          const esc = text[i + 1];
          if (esc === 'n') val = '\n';
          else if (esc === 'r') val = '\r';
          else if (esc === 't') val = '\t';
          else if (esc === '0') val = '\0';
          else val = esc;
          i += 2;
        } else if (i < text.length) {
          val = text[i++];
        }
        if (text[i] !== "'") {
          throw new CompileFailure(
            lineNum,
            `Unterminated character literal on line ${lineNum}`,
            `کاراکتر در خط ${lineNum} با ' بسته نشده است`
          );
        }
        i++;
        out.push({ kind: 'num', value: String(val.charCodeAt(0) || 0), line: lineNum });
        continue;
      }

      // Number (decimal, float, hex 0x.., binary 0b..)
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
        let num = '';
        if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X')) {
          i += 2;
          let hex = '';
          while (i < text.length && /[0-9a-fA-F]/.test(text[i])) hex += text[i++];
          out.push({ kind: 'num', value: String(parseInt(hex || '0', 16)), line: lineNum });
          continue;
        }
        if (ch === '0' && (text[i + 1] === 'b' || text[i + 1] === 'B')) {
          i += 2;
          let bin = '';
          while (i < text.length && /[01]/.test(text[i])) bin += text[i++];
          out.push({ kind: 'num', value: String(parseInt(bin || '0', 2)), line: lineNum });
          continue;
        }
        let hasDot = false;
        while (i < text.length && (/[0-9]/.test(text[i]) || (!hasDot && text[i] === '.'))) {
          if (text[i] === '.') hasDot = true;
          num += text[i++];
        }
        // Optional C numeric suffix (UL, L, f, F, u)
        while (i < text.length && /[uUlLfF]/.test(text[i])) i++;
        out.push({ kind: 'num', value: num, line: lineNum });
        continue;
      }

      // Identifier
      if (/[A-Za-z_]/.test(ch)) {
        let id = '';
        while (i < text.length && /[A-Za-z0-9_]/.test(text[i])) id += text[i++];
        if (expandMacros && macros.has(id)) {
          const expanded = tokenizeFragment(macros.get(id)!, lineNum, false);
          out.push(...expanded);
        } else {
          out.push({ kind: 'id', value: id, line: lineNum });
        }
        continue;
      }

      // Two-char operator
      const two = text.slice(i, i + 2);
      if (TWO_CHAR_OPS.has(two)) {
        out.push({ kind: 'op', value: two, line: lineNum });
        i += 2;
        continue;
      }

      // Single-char operator
      if (SINGLE_OPS.has(ch)) {
        out.push({ kind: 'op', value: ch, line: lineNum });
        i++;
        continue;
      }

      // Punctuation
      if (PUNCS.has(ch)) {
        out.push({ kind: 'punc', value: ch, line: lineNum });
        i++;
        continue;
      }

      throw new CompileFailure(
        lineNum,
        `Unexpected character '${ch}' on line ${lineNum}`,
        `کاراکتر نامعتبر '${ch}' در خط ${lineNum}`
      );
    }
    return out;
  };

  const tokens: Token[] = [];
  for (let idx = 0; idx < cleanedLines.length; idx++) {
    const lineNum = idx + 1;
    if (cleanedLines[idx].trim().length > 0) {
      tokens.push(...tokenizeFragment(cleanedLines[idx], lineNum, true));
    }
  }
  tokens.push({ kind: 'eof', value: '', line: lines.length });
  return tokens;
}

// ---------------------------------------------------------------------------
// Stage 2: AST Nodes & Recursive-Descent Parser
// ---------------------------------------------------------------------------

type Expr =
  | { type: 'num'; value: number; line: number }
  | { type: 'str'; value: string; line: number }
  | { type: 'bool'; value: boolean; line: number }
  | { type: 'id'; name: string; line: number }
  | { type: 'unary'; op: string; arg: Expr; line: number }
  | { type: 'update'; op: '++' | '--'; name: string; index?: Expr; prefix: boolean; line: number }
  | { type: 'binary'; op: string; left: Expr; right: Expr; line: number }
  | { type: 'ternary'; cond: Expr; thenExpr: Expr; elseExpr: Expr; line: number }
  | { type: 'assign'; op: string; name: string; index?: Expr; value: Expr; line: number }
  | { type: 'call'; callee: string; args: Expr[]; line: number }
  | { type: 'method'; target: Expr; object?: string; method: string; args: Expr[]; line: number }
  | { type: 'index'; target: Expr; index: Expr; line: number };

interface EnumMemberDecl {
  name: string;
  value?: Expr;
}

interface SwitchCaseClause {
  test?: Expr;
  body: Stmt[];
  line: number;
}

type Stmt =
  | { type: 'empty'; line: number }
  | { type: 'block'; body: Stmt[]; line: number }
  | {
      type: 'var';
      varType: string;
      name: string;
      init?: Expr;
      arrayInit?: Expr[];
      isArray?: boolean;
      arraySize?: Expr;
      isStatic?: boolean;
      constructorArgs?: Expr[];
      line: number;
    }
  | { type: 'enum'; name?: string; members: EnumMemberDecl[]; line: number }
  | { type: 'expr'; expr: Expr; line: number }
  | { type: 'if'; cond: Expr; thenBranch: Stmt; elseBranch?: Stmt; line: number }
  | { type: 'switch'; discriminant: Expr; cases: SwitchCaseClause[]; line: number }
  | { type: 'while'; cond: Expr; body: Stmt; line: number }
  | { type: 'do-while'; cond: Expr; body: Stmt; line: number }
  | { type: 'for'; init?: Stmt; cond?: Expr; update?: Expr; body: Stmt; line: number }
  | { type: 'return'; value?: Expr; line: number }
  | { type: 'break'; line: number }
  | { type: 'continue'; line: number };

interface FuncDecl {
  name: string;
  returnType: string;
  params: string[];
  paramTypes: string[];
  body: Stmt[];
  line: number;
}

export interface ParsedProgram {
  globals: Stmt[];
  functions: Record<string, FuncDecl>;
}

const TYPE_KEYWORDS = new Set([
  'void', 'int', 'float', 'double', 'long', 'short', 'bool', 'boolean', 'byte', 'char',
  'String', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t',
  'Servo', 'LiquidCrystal', 'LiquidCrystal_I2C', 'Adafruit_SSD1306', 'DHT',
]);

const TYPE_MODIFIERS = new Set(['const', 'static', 'unsigned', 'signed', 'volatile']);

const OBJECT_TYPE_KEYWORDS = new Set([
  'Servo',
  'LiquidCrystal',
  'LiquidCrystal_I2C',
  'Adafruit_SSD1306',
  'DHT',
]);

type ReceiverKind = 'serial' | 'lcd' | 'oled' | 'servo' | 'dht' | 'wire' | 'string';

function extractBaseType(varType: string): string {
  const parts = varType.trim().split(/\s+/);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!TYPE_MODIFIERS.has(parts[i])) return parts[i];
  }
  return parts[parts.length - 1] ?? varType;
}

function typeToReceiverKind(varType: string): ReceiverKind | null {
  const base = extractBaseType(varType);
  if (base === 'Servo') return 'servo';
  if (base === 'LiquidCrystal' || base === 'LiquidCrystal_I2C') return 'lcd';
  if (base === 'Adafruit_SSD1306') return 'oled';
  if (base === 'DHT') return 'dht';
  if (base === 'String') return 'string';
  return null;
}

const BUILTIN_OBJECTS: Readonly<Record<string, ReceiverKind>> = {
  Serial: 'serial',
  lcd: 'lcd',
  oled: 'oled',
  display: 'oled',
  Wire: 'wire',
};

const BUILTIN_FUNCTIONS: ReadonlySet<string> = new Set([
  'pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead',
  'tone', 'noTone', 'delay', 'delayMicroseconds', 'millis', 'micros',
  'pulseIn', 'shiftOut',
  'random', 'randomSeed',
  'bitRead', 'bitWrite', 'bitSet', 'bitClear', 'bit', 'lowByte', 'highByte',
  'readUltrasonicCm', 'dhtReadTemp', 'dhtReadHumidity', 'soilReadPercent',
  'rfidIsAuthorized', 'pirDetected',
  'map', 'constrain', 'abs', 'min', 'max', 'sin', 'cos', 'tan',
  'sqrt', 'pow', 'round', 'floor', 'ceil', 'sq',
  'String', 'int', 'long', 'short', 'byte', 'char', 'bool', 'boolean',
  'float', 'double', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t',
]);

const METHODS_BY_KIND: Readonly<Record<ReceiverKind, ReadonlySet<string>>> = {
  serial: new Set([
    'begin', 'end', 'print', 'println', 'write', 'available', 'read', 'peek',
    'flush', 'readString', 'readStringUntil', 'parseInt', 'parseFloat', 'setTimeout',
  ]),
  lcd: new Set([
    'begin', 'init', 'backlight', 'noBacklight', 'clear', 'home', 'setCursor',
    'print', 'println', 'write', 'display', 'noDisplay', 'cursor', 'noCursor', 'blink', 'noBlink',
  ]),
  oled: new Set([
    'begin', 'display', 'clear', 'clearDisplay', 'setHeader', 'print', 'println',
    'setTextSize', 'setTextColor', 'setCursor', 'invertDisplay',
  ]),
  servo: new Set(['attach', 'detach', 'write', 'writeMicroseconds', 'read', 'attached']),
  dht: new Set(['begin', 'readTemperature', 'readHumidity']),
  wire: new Set(['begin', 'beginTransmission', 'write', 'endTransmission', 'requestFrom', 'available', 'read']),
  string: new Set([
    'length', 'indexOf', 'lastIndexOf', 'substring', 'toInt', 'toFloat',
    'trim', 'toUpperCase', 'toLowerCase', 'equals', 'equalsIgnoreCase',
    'startsWith', 'endsWith', 'charAt', 'concat', 'replace', 'c_str',
  ]),
};

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function findClosestCandidate(name: string, candidates: Iterable<string>, maxDist = 3): string | null {
  const lowTarget = name.toLowerCase();
  let best: string | null = null;
  let bestScore = Infinity;
  let bestExactDist = Infinity;

  for (const cand of candidates) {
    const lowCand = cand.toLowerCase();
    const ciDist = levenshtein(lowTarget, lowCand);
    const exactDist = levenshtein(name, cand);
    const effective = Math.min(ciDist, exactDist);
    if (effective <= maxDist) {
      if (effective < bestScore || (effective === bestScore && exactDist < bestExactDist)) {
        bestScore = effective;
        bestExactDist = exactDist;
        best = cand;
      }
    }
  }
  return best;
}

class Parser {
  private readonly tokens: Token[];
  private pos = 0;
  private readonly enumTypes = new Set<string>();

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private match(kind: TokenKind, value?: string): boolean {
    const t = this.peek();
    if (t.kind !== kind) return false;
    if (value !== undefined && t.value !== value) return false;
    this.advance();
    return true;
  }

  private expect(kind: TokenKind, value?: string, descEn?: string, descFa?: string): Token {
    const t = this.peek();
    if (t.kind === kind && (value === undefined || t.value === value)) {
      return this.advance();
    }
    const expected = descEn ?? value ?? kind;
    const expectedFa = descFa ?? value ?? kind;
    throw new CompileFailure(
      t.line,
      `Expected '${expected}' before '${t.value || 'end of file'}' on line ${t.line}`,
      `در خط ${t.line} پیش از '${t.value || 'پایان کد'}' انتظار '${expectedFa}' می‌رفت`
    );
  }

  private isTypeStart(offset = 0): boolean {
    const t = this.peek(offset);
    if (t.kind !== 'id') return false;
    if (TYPE_KEYWORDS.has(t.value) || TYPE_MODIFIERS.has(t.value) || this.enumTypes.has(t.value)) {
      return true;
    }
    return false;
  }

  private parseTypeName(): string {
    const parts: string[] = [];
    while (this.peek().kind === 'id' && TYPE_MODIFIERS.has(this.peek().value)) {
      parts.push(this.advance().value);
    }
    if (
      this.peek().kind === 'id' &&
      (TYPE_KEYWORDS.has(this.peek().value) || this.enumTypes.has(this.peek().value))
    ) {
      parts.push(this.advance().value);
    } else if (parts.length === 0) {
      const t = this.peek();
      throw new CompileFailure(
        t.line,
        `Unknown type '${t.value}' on line ${t.line}`,
        `نوع داده نامعتبر '${t.value}' در خط ${t.line}`
      );
    }
    // Skip optional pointer '*' or reference '&'
    while (this.peek().kind === 'op' && (this.peek().value === '*' || this.peek().value === '&')) {
      this.advance();
    }
    return parts.join(' ');
  }

  private parseEnumDecl(): Stmt {
    const startLine = this.expect('id', 'enum').line;
    let enumName: string | undefined;
    if (this.peek().kind === 'id') {
      enumName = this.advance().value;
      this.enumTypes.add(enumName);
    }
    this.expect('punc', '{');
    const members: EnumMemberDecl[] = [];
    while (this.peek().kind !== 'eof' && !(this.peek().kind === 'punc' && this.peek().value === '}')) {
      const mName = this.expect('id', undefined, 'enum member name', 'نام عضو enum').value;
      let value: Expr | undefined;
      if (this.match('op', '=')) {
        value = this.parseExpr();
      }
      members.push({ name: mName, value });
      if (!this.match('punc', ',')) break;
    }
    this.expect('punc', '}');
    this.expect('punc', ';');
    return { type: 'enum', name: enumName, members, line: startLine };
  }

  public parseProgram(): ParsedProgram {
    const globals: Stmt[] = [];
    const functions: Record<string, FuncDecl> = {};

    while (this.peek().kind !== 'eof') {
      if (this.match('punc', ';')) continue;

      if (this.peek().kind === 'id' && this.peek().value === 'enum') {
        globals.push(this.parseEnumDecl());
        continue;
      }

      if (!this.isTypeStart()) {
        const t = this.peek();
        throw new CompileFailure(
          t.line,
          `Expected declaration or function at '${t.value}' on line ${t.line}`,
          `خطای نحوی در خط ${t.line}: عبارت '${t.value}' در سطح سراسری معتبر نیست`
        );
      }

      const startLine = this.peek().line;
      const typeName = this.parseTypeName();
      const nameTok = this.expect('id', undefined, 'identifier', 'نام متغیر یا تابع');

      // Function declaration: type name ( ... ) { ... }
      if (this.peek().kind === 'punc' && this.peek().value === '(') {
        // Check if this is an object constructor like `LiquidCrystal lcd(12, 11, 5, 4, 3, 2);`
        // vs a function declaration `void setup() { ... }`
        const saved = this.pos;
        let isConstructorCall = false;
        const baseType = extractBaseType(typeName);
        if (OBJECT_TYPE_KEYWORDS.has(baseType)) {
          isConstructorCall = true;
        } else {
          // Look ahead past matching ')' for '{'
          let depth = 0;
          let scan = this.pos;
          while (scan < this.tokens.length) {
            const tk = this.tokens[scan];
            if (tk.kind === 'punc' && tk.value === '(') depth++;
            else if (tk.kind === 'punc' && tk.value === ')') {
              depth--;
              if (depth === 0) {
                isConstructorCall = this.tokens[scan + 1]?.value !== '{';
                break;
              }
            }
            scan++;
          }
        }
        this.pos = saved;

        if (isConstructorCall) {
          this.expect('punc', '(');
          const constructorArgs = this.parseArgList();
          this.expect('punc', ';');
          globals.push({
            type: 'var',
            varType: typeName,
            name: nameTok.value,
            constructorArgs,
            line: startLine,
          });
          continue;
        }

        // Parse function parameters
        this.expect('punc', '(');
        const params: string[] = [];
        const paramTypes: string[] = [];
        if (!(this.peek().kind === 'punc' && this.peek().value === ')')) {
          while (true) {
            if (this.peek().kind === 'id' && this.peek().value === 'void' && this.peek(1).value === ')') {
              this.advance();
              break;
            }
            let pType = 'int';
            if (this.isTypeStart()) {
              pType = this.parseTypeName();
            }
            const pName = this.expect('id', undefined, 'parameter name', 'نام پارامتر');
            // Optional array brackets on parameter `int arr[]`
            if (this.match('punc', '[')) {
              if (!(this.peek().kind === 'punc' && this.peek().value === ']')) {
                this.parseExpr();
              }
              this.expect('punc', ']');
            }
            params.push(pName.value);
            paramTypes.push(pType);
            if (!this.match('punc', ',')) break;
          }
        }
        this.expect('punc', ')');
        const bodyBlock = this.parseBlock();
        functions[nameTok.value] = {
          name: nameTok.value,
          returnType: typeName,
          params,
          paramTypes,
          body: bodyBlock.type === 'block' ? bodyBlock.body : [bodyBlock],
          line: startLine,
        };
      } else {
        // Global variable declaration (supports comma-separated declarations)
        const decls = this.finishVarDecl(typeName, nameTok.value, startLine, true);
        globals.push(...decls);
      }
    }

    if (!functions['setup'] && !functions['loop']) {
      throw new CompileFailure(
        1,
        'Sketch must define void setup() and void loop() functions',
        'کد آردوینو باید دارای توابع void setup() و void loop() باشد'
      );
    }

    return { globals, functions };
  }

  private finishVarDecl(
    varType: string,
    firstName: string,
    line: number,
    expectSemi: boolean
  ): Stmt[] {
    const out: Stmt[] = [];
    let currentName = firstName;
    const isStatic = varType.split(/\s+/).includes('static') || undefined;

    while (true) {
      let arrayInit: Expr[] | undefined;
      let init: Expr | undefined;
      let isArray = false;
      let arraySize: Expr | undefined;

      // Optional array brackets `int arr[8]` or `int arr[]`
      if (this.match('punc', '[')) {
        isArray = true;
        if (!(this.peek().kind === 'punc' && this.peek().value === ']')) {
          arraySize = this.parseExpr();
        }
        this.expect('punc', ']');
      }

      if (this.match('op', '=')) {
        if (this.match('punc', '{')) {
          arrayInit = [];
          while (this.peek().kind !== 'eof' && !(this.peek().kind === 'punc' && this.peek().value === '}')) {
            arrayInit.push(this.parseExpr());
            if (!this.match('punc', ',')) break;
          }
          this.expect('punc', '}');
        } else {
          init = this.parseExpr();
        }
      }

      out.push({
        type: 'var',
        varType,
        name: currentName,
        init,
        arrayInit,
        isArray: isArray || undefined,
        arraySize,
        isStatic,
        line,
      });
      if (!this.match('punc', ',')) break;
      currentName = this.expect('id', undefined, 'variable name', 'نام متغیر').value;
    }

    if (expectSemi) {
      this.expect('punc', ';');
    }
    return out;
  }

  private parseBlock(): Stmt {
    const open = this.expect('punc', '{');
    const body: Stmt[] = [];
    while (this.peek().kind !== 'eof' && !(this.peek().kind === 'punc' && this.peek().value === '}')) {
      body.push(...this.parseStmtList());
    }
    this.expect('punc', '}');
    return { type: 'block', body, line: open.line };
  }

  private parseStmtList(): Stmt[] {
    const t = this.peek();
    if (this.match('punc', ';')) return [{ type: 'empty', line: t.line }];
    if (t.kind === 'punc' && t.value === '{') return [this.parseBlock()];

    if (t.kind === 'id' && t.value === 'enum') {
      return [this.parseEnumDecl()];
    }

    if (t.kind === 'id' && t.value === 'if') {
      this.advance();
      this.expect('punc', '(');
      const cond = this.parseExpr();
      this.expect('punc', ')');
      const thenBranch = this.parseSingleStmt();
      let elseBranch: Stmt | undefined;
      if (this.peek().kind === 'id' && this.peek().value === 'else') {
        this.advance();
        elseBranch = this.parseSingleStmt();
      }
      return [{ type: 'if', cond, thenBranch, elseBranch, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'switch') {
      this.advance();
      this.expect('punc', '(');
      const discriminant = this.parseExpr();
      this.expect('punc', ')');
      this.expect('punc', '{');
      const cases: SwitchCaseClause[] = [];
      while (this.peek().kind !== 'eof' && !(this.peek().kind === 'punc' && this.peek().value === '}')) {
        const ct = this.peek();
        if (ct.kind === 'id' && ct.value === 'case') {
          this.advance();
          const test = this.parseExpr();
          this.expect('op', ':');
          const body: Stmt[] = [];
          while (
            this.peek().kind !== 'eof' &&
            !(this.peek().kind === 'punc' && this.peek().value === '}') &&
            !(this.peek().kind === 'id' && (this.peek().value === 'case' || this.peek().value === 'default'))
          ) {
            body.push(...this.parseStmtList());
          }
          cases.push({ test, body, line: ct.line });
        } else if (ct.kind === 'id' && ct.value === 'default') {
          this.advance();
          this.expect('op', ':');
          const body: Stmt[] = [];
          while (
            this.peek().kind !== 'eof' &&
            !(this.peek().kind === 'punc' && this.peek().value === '}') &&
            !(this.peek().kind === 'id' && (this.peek().value === 'case' || this.peek().value === 'default'))
          ) {
            body.push(...this.parseStmtList());
          }
          cases.push({ test: undefined, body, line: ct.line });
        } else {
          throw new CompileFailure(
            ct.line,
            `Expected 'case' or 'default' inside switch on line ${ct.line}`,
            `در خط ${ct.line} درون دستور switch انتظار 'case' یا 'default' می‌رفت`
          );
        }
      }
      this.expect('punc', '}');
      return [{ type: 'switch', discriminant, cases, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'while') {
      this.advance();
      this.expect('punc', '(');
      const cond = this.parseExpr();
      this.expect('punc', ')');
      const body = this.parseSingleStmt();
      return [{ type: 'while', cond, body, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'do') {
      this.advance();
      const body = this.parseSingleStmt();
      this.expect('id', 'while');
      this.expect('punc', '(');
      const cond = this.parseExpr();
      this.expect('punc', ')');
      this.expect('punc', ';');
      return [{ type: 'do-while', cond, body, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'for') {
      this.advance();
      this.expect('punc', '(');
      let init: Stmt | undefined;
      if (!this.match('punc', ';')) {
        if (this.isTypeStart()) {
          const vt = this.parseTypeName();
          const vn = this.expect('id', undefined, 'loop variable', 'متغیر حلقه').value;
          const decls = this.finishVarDecl(vt, vn, t.line, true);
          init = decls.length === 1 ? decls[0] : { type: 'block', body: decls, line: t.line };
        } else {
          const e = this.parseExpr();
          this.expect('punc', ';');
          init = { type: 'expr', expr: e, line: e.line };
        }
      }
      let cond: Expr | undefined;
      if (!this.match('punc', ';')) {
        cond = this.parseExpr();
        this.expect('punc', ';');
      }
      let update: Expr | undefined;
      if (!(this.peek().kind === 'punc' && this.peek().value === ')')) {
        update = this.parseExpr();
      }
      this.expect('punc', ')');
      const body = this.parseSingleStmt();
      return [{ type: 'for', init, cond, update, body, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'return') {
      this.advance();
      let value: Expr | undefined;
      if (!(this.peek().kind === 'punc' && this.peek().value === ';')) {
        value = this.parseExpr();
      }
      this.expect('punc', ';');
      return [{ type: 'return', value, line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'break') {
      this.advance();
      this.expect('punc', ';');
      return [{ type: 'break', line: t.line }];
    }

    if (t.kind === 'id' && t.value === 'continue') {
      this.advance();
      this.expect('punc', ';');
      return [{ type: 'continue', line: t.line }];
    }

    // Local variable declaration (distinguish `String(x)` cast call from `String s = ...`)
    if (this.isTypeStart() && !(this.peek(1).kind === 'punc' && this.peek(1).value === '(')) {
      const vt = this.parseTypeName();
      const vn = this.expect('id', undefined, 'variable name', 'نام متغیر').value;
      if (OBJECT_TYPE_KEYWORDS.has(extractBaseType(vt)) && this.peek().kind === 'punc' && this.peek().value === '(') {
        this.expect('punc', '(');
        const constructorArgs = this.parseArgList();
        this.expect('punc', ';');
        return [{ type: 'var', varType: vt, name: vn, constructorArgs, line: t.line }];
      }
      return this.finishVarDecl(vt, vn, t.line, true);
    }

    const expr = this.parseExpr();
    this.expect('punc', ';');
    return [{ type: 'expr', expr, line: expr.line }];
  }

  private parseSingleStmt(): Stmt {
    const list = this.parseStmtList();
    return list.length === 1 ? list[0] : { type: 'block', body: list, line: list[0]?.line ?? this.peek().line };
  }

  private parseExpr(): Expr {
    return this.parseAssign();
  }

  private parseAssign(): Expr {
    const left = this.parseTernary();
    const t = this.peek();
    if (t.kind === 'op' && ['=', '+=', '-=', '*=', '/='].includes(t.value)) {
      this.advance();
      const right = this.parseAssign();
      if (left.type === 'id') {
        return { type: 'assign', op: t.value, name: left.name, value: right, line: t.line };
      }
      if (left.type === 'index' && left.target.type === 'id') {
        return { type: 'assign', op: t.value, name: left.target.name, index: left.index, value: right, line: t.line };
      }
      throw new CompileFailure(
        t.line,
        `Invalid assignment target on line ${t.line}`,
        `مقصد انتساب نامعتبر در خط ${t.line}`
      );
    }
    return left;
  }

  private parseTernary(): Expr {
    const cond = this.parseOr();
    if (this.match('op', '?')) {
      const thenExpr = this.parseExpr();
      this.expect('op', ':');
      const elseExpr = this.parseTernary();
      return { type: 'ternary', cond, thenExpr, elseExpr, line: cond.line };
    }
    return cond;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.match('op', '||')) {
      const right = this.parseAnd();
      left = { type: 'binary', op: '||', left, right, line: left.line };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseBitOr();
    while (this.match('op', '&&')) {
      const right = this.parseBitOr();
      left = { type: 'binary', op: '&&', left, right, line: left.line };
    }
    return left;
  }

  private parseBitOr(): Expr {
    let left = this.parseBitXor();
    while (this.match('op', '|')) {
      const right = this.parseBitXor();
      left = { type: 'binary', op: '|', left, right, line: left.line };
    }
    return left;
  }

  private parseBitXor(): Expr {
    let left = this.parseBitAnd();
    while (this.match('op', '^')) {
      const right = this.parseBitAnd();
      left = { type: 'binary', op: '^', left, right, line: left.line };
    }
    return left;
  }

  private parseBitAnd(): Expr {
    let left = this.parseEquality();
    while (this.match('op', '&')) {
      const right = this.parseEquality();
      left = { type: 'binary', op: '&', left, right, line: left.line };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseRelational();
    while (this.peek().kind === 'op' && (this.peek().value === '==' || this.peek().value === '!=')) {
      const op = this.advance().value;
      const right = this.parseRelational();
      left = { type: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseShift();
    while (this.peek().kind === 'op' && ['<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.advance().value;
      const right = this.parseShift();
      left = { type: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdditive();
    while (this.peek().kind === 'op' && (this.peek().value === '<<' || this.peek().value === '>>')) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      left = { type: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.peek().kind === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      left = { type: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (this.peek().kind === 'op' && ['*', '/', '%'].includes(this.peek().value)) {
      const op = this.advance().value;
      const right = this.parseUnary();
      left = { type: 'binary', op, left, right, line: left.line };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (t.kind === 'op' && (t.value === '++' || t.value === '--')) {
      this.advance();
      const id = this.expect('id', undefined, 'variable', 'متغیر');
      let index: Expr | undefined;
      if (this.match('punc', '[')) {
        index = this.parseExpr();
        this.expect('punc', ']');
      }
      return { type: 'update', op: t.value as '++' | '--', name: id.value, index, prefix: true, line: t.line };
    }
    if (t.kind === 'op' && ['!', '-', '+', '~', '&'].includes(t.value)) {
      this.advance();
      return { type: 'unary', op: t.value, arg: this.parseUnary(), line: t.line };
    }
    // Optional C-style cast: (int)x or (float)x
    if (
      t.kind === 'punc' &&
      t.value === '(' &&
      this.peek(1).kind === 'id' &&
      (TYPE_KEYWORDS.has(this.peek(1).value) || this.enumTypes.has(this.peek(1).value)) &&
      this.peek(2).kind === 'punc' &&
      this.peek(2).value === ')'
    ) {
      this.advance();
      const castType = this.advance().value;
      this.advance();
      return { type: 'call', callee: castType, args: [this.parseUnary()], line: t.line };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t.kind === 'punc' && t.value === '(' && expr.type === 'id') {
        this.advance();
        const args = this.parseArgList();
        expr = { type: 'call', callee: expr.name, args, line: expr.line };
      } else if (t.kind === 'punc' && t.value === '.') {
        this.advance();
        const methodTok = this.expect('id', undefined, 'method name', 'نام متد');
        this.expect('punc', '(');
        const args = this.parseArgList();
        expr = {
          type: 'method',
          target: expr,
          object: expr.type === 'id' ? expr.name : undefined,
          method: methodTok.value,
          args,
          line: methodTok.line,
        };
      } else if (t.kind === 'punc' && t.value === '[') {
        this.advance();
        const idx = this.parseExpr();
        this.expect('punc', ']');
        expr = { type: 'index', target: expr, index: idx, line: t.line };
      } else if (t.kind === 'op' && (t.value === '++' || t.value === '--')) {
        if (expr.type === 'id') {
          this.advance();
          expr = { type: 'update', op: t.value as '++' | '--', name: expr.name, prefix: false, line: t.line };
        } else if (expr.type === 'index' && expr.target.type === 'id') {
          this.advance();
          expr = {
            type: 'update',
            op: t.value as '++' | '--',
            name: expr.target.name,
            index: expr.index,
            prefix: false,
            line: t.line,
          };
        } else {
          break;
        }
      } else {
        break;
      }
    }
    return expr;
  }

  private parseArgList(): Expr[] {
    const args: Expr[] = [];
    if (!(this.peek().kind === 'punc' && this.peek().value === ')')) {
      while (true) {
        args.push(this.parseExpr());
        if (!this.match('punc', ',')) break;
      }
    }
    this.expect('punc', ')');
    return args;
  }

  private parsePrimary(): Expr {
    const t = this.peek();
    if (t.kind === 'num') {
      this.advance();
      return { type: 'num', value: Number(t.value), line: t.line };
    }
    if (t.kind === 'str') {
      this.advance();
      return { type: 'str', value: t.value, line: t.line };
    }
    if (t.kind === 'id') {
      this.advance();
      if (t.value === 'true') return { type: 'bool', value: true, line: t.line };
      if (t.value === 'false') return { type: 'bool', value: false, line: t.line };
      return { type: 'id', name: t.value, line: t.line };
    }
    if (this.match('punc', '(')) {
      const inner = this.parseExpr();
      this.expect('punc', ')');
      return inner;
    }
    throw new CompileFailure(
      t.line,
      `Unexpected token '${t.value || 'EOF'}' on line ${t.line}`,
      `عبارت غیرمنتظره '${t.value || 'پایان فایل'}' در خط ${t.line}`
    );
  }
}

// ---------------------------------------------------------------------------
// Stage 2.5: Static Semantic Validator (Bilingual Levenshtein Typo Diagnostics)
// ---------------------------------------------------------------------------

type SemanticSymbolKind = ReceiverKind | 'other';

function validateProgramSemantics(program: ParsedProgram): void {
  const userFnNames = new Set(Object.keys(program.functions));
  const allFnCandidates = [...BUILTIN_FUNCTIONS, ...userFnNames];

  const globalSymbols = new Map<string, SemanticSymbolKind>();
  for (const stmt of program.globals) {
    if (stmt.type === 'var') {
      globalSymbols.set(stmt.name, typeToReceiverKind(stmt.varType) ?? 'other');
    } else if (stmt.type === 'enum') {
      for (const m of stmt.members) globalSymbols.set(m.name, 'other');
    }
  }

  const lookupKind = (name: string, scopes: Map<string, SemanticSymbolKind>[]): SemanticSymbolKind | null => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name)!;
    }
    if (name in BUILTIN_OBJECTS) return BUILTIN_OBJECTS[name];
    return null;
  };

  const collectObjectCandidates = (scopes: Map<string, SemanticSymbolKind>[]): string[] => {
    const out = new Set<string>(Object.keys(BUILTIN_OBJECTS));
    for (const sc of scopes) {
      for (const [k, v] of sc.entries()) {
        if (v !== 'other') out.add(k);
      }
    }
    return Array.from(out);
  };

  const validateExpr = (expr: Expr, scopes: Map<string, SemanticSymbolKind>[]): SemanticSymbolKind => {
    switch (expr.type) {
      case 'num':
      case 'bool':
        return 'other';
      case 'str':
        return 'string';
      case 'id':
        return lookupKind(expr.name, scopes) ?? 'other';
      case 'unary':
        return validateExpr(expr.arg, scopes);
      case 'update':
        if (expr.index) validateExpr(expr.index, scopes);
        return 'other';
      case 'index':
        validateExpr(expr.target, scopes);
        validateExpr(expr.index, scopes);
        return 'other';
      case 'assign': {
        if (expr.index) validateExpr(expr.index, scopes);
        const rhsKind = validateExpr(expr.value, scopes);
        const lhsKind = lookupKind(expr.name, scopes);
        return lhsKind ?? rhsKind;
      }
      case 'ternary': {
        validateExpr(expr.cond, scopes);
        const tk = validateExpr(expr.thenExpr, scopes);
        const ek = validateExpr(expr.elseExpr, scopes);
        return tk === 'string' || ek === 'string' ? 'string' : 'other';
      }
      case 'binary': {
        const lk = validateExpr(expr.left, scopes);
        const rk = validateExpr(expr.right, scopes);
        if (expr.op === '+' && (lk === 'string' || rk === 'string')) return 'string';
        return 'other';
      }
      case 'call': {
        for (const a of expr.args) validateExpr(a, scopes);
        if (!BUILTIN_FUNCTIONS.has(expr.callee) && !userFnNames.has(expr.callee)) {
          const suggestion = findClosestCandidate(expr.callee, allFnCandidates, 3);
          const msgEn = suggestion
            ? `Unknown function '${expr.callee}' on line ${expr.line} — did you mean '${suggestion}'?`
            : `Unknown function '${expr.callee}' on line ${expr.line}`;
          const msgFa = suggestion
            ? `تابع '${expr.callee}' در خط ${expr.line} شناخته نشد — منظورتان '${suggestion}' بود؟`
            : `تابع '${expr.callee}' در خط ${expr.line} شناخته نشد`;
          throw new CompileFailure(expr.line, msgEn, msgFa);
        }
        if (expr.callee === 'String') return 'string';
        const userFn = program.functions[expr.callee];
        if (userFn) return typeToReceiverKind(userFn.returnType) ?? 'other';
        return 'other';
      }
      case 'method': {
        for (const a of expr.args) validateExpr(a, scopes);

        let receiverKind: ReceiverKind | null = null;
        let objLabel = '';

        if (expr.target.type === 'id') {
          objLabel = expr.target.name;
          const found = lookupKind(expr.target.name, scopes);
          if (found === null) {
            const suggestion = findClosestCandidate(expr.target.name, collectObjectCandidates(scopes), 3);
            const msgEn = suggestion
              ? `Unknown object '${expr.target.name}' on line ${expr.line} — did you mean '${suggestion}'?`
              : `Unknown object '${expr.target.name}' on line ${expr.line}`;
            const msgFa = suggestion
              ? `شیء '${expr.target.name}' در خط ${expr.line} شناخته نشد — منظورتان '${suggestion}' بود؟`
              : `شیء '${expr.target.name}' در خط ${expr.line} شناخته نشد`;
            throw new CompileFailure(expr.line, msgEn, msgFa);
          }
          if (found === 'other') {
            throw new CompileFailure(
              expr.line,
              `Cannot call method '${expr.method}()' on non-object '${expr.target.name}' on line ${expr.line}`,
              `متد '${expr.method}()' روی متغیر غیرشیء '${expr.target.name}' در خط ${expr.line} قابل فراخوانی نیست`
            );
          }
          receiverKind = found;
        } else {
          const inferred = validateExpr(expr.target, scopes);
          if (inferred === 'other') {
            throw new CompileFailure(
              expr.line,
              `Cannot call method '${expr.method}()' on this expression on line ${expr.line}`,
              `متد '${expr.method}()' روی این عبارت در خط ${expr.line} قابل فراخوانی نیست`
            );
          }
          receiverKind = inferred;
          objLabel = receiverKind === 'string' ? 'String' : receiverKind;
        }

        const allowed = METHODS_BY_KIND[receiverKind];
        if (!allowed.has(expr.method)) {
          const suggestion = findClosestCandidate(expr.method, allowed, 3);
          const msgEn = suggestion
            ? `Unknown method '${objLabel}.${expr.method}()' on line ${expr.line} — did you mean '${suggestion}'?`
            : `Unknown method '${objLabel}.${expr.method}()' on line ${expr.line}`;
          const msgFa = suggestion
            ? `متد '${objLabel}.${expr.method}()' در خط ${expr.line} شناخته نشد — منظورتان '${suggestion}' بود؟`
            : `متد '${objLabel}.${expr.method}()' در خط ${expr.line} شناخته نشد`;
          throw new CompileFailure(expr.line, msgEn, msgFa);
        }

        if (receiverKind === 'serial' && (expr.method === 'readString' || expr.method === 'readStringUntil')) {
          return 'string';
        }
        if (
          receiverKind === 'string' &&
          (expr.method === 'substring' ||
            expr.method === 'trim' ||
            expr.method === 'toUpperCase' ||
            expr.method === 'toLowerCase' ||
            expr.method === 'charAt' ||
            expr.method === 'concat' ||
            expr.method === 'replace')
        ) {
          return 'string';
        }
        return 'other';
      }
    }
  };

  const validateStmt = (stmt: Stmt, scopes: Map<string, SemanticSymbolKind>[]): void => {
    switch (stmt.type) {
      case 'empty':
      case 'break':
      case 'continue':
        return;
      case 'block': {
        const inner = [...scopes, new Map<string, SemanticSymbolKind>()];
        for (const s of stmt.body) validateStmt(s, inner);
        return;
      }
      case 'enum': {
        const top = scopes[scopes.length - 1];
        for (const m of stmt.members) {
          if (m.value) validateExpr(m.value, scopes);
          top.set(m.name, 'other');
        }
        return;
      }
      case 'var': {
        if (stmt.arraySize) validateExpr(stmt.arraySize, scopes);
        if (stmt.arrayInit) {
          for (const e of stmt.arrayInit) validateExpr(e, scopes);
        }
        if (stmt.constructorArgs) {
          for (const e of stmt.constructorArgs) validateExpr(e, scopes);
        }
        if (stmt.init) validateExpr(stmt.init, scopes);
        scopes[scopes.length - 1].set(stmt.name, typeToReceiverKind(stmt.varType) ?? 'other');
        return;
      }
      case 'expr':
        validateExpr(stmt.expr, scopes);
        return;
      case 'if':
        validateExpr(stmt.cond, scopes);
        validateStmt(stmt.thenBranch, scopes);
        if (stmt.elseBranch) validateStmt(stmt.elseBranch, scopes);
        return;
      case 'switch': {
        validateExpr(stmt.discriminant, scopes);
        const switchScopes = [...scopes, new Map<string, SemanticSymbolKind>()];
        for (const c of stmt.cases) {
          if (c.test) validateExpr(c.test, switchScopes);
          for (const s of c.body) validateStmt(s, switchScopes);
        }
        return;
      }
      case 'while':
      case 'do-while':
        validateExpr(stmt.cond, scopes);
        validateStmt(stmt.body, scopes);
        return;
      case 'for': {
        const loopScopes = [...scopes, new Map<string, SemanticSymbolKind>()];
        if (stmt.init) validateStmt(stmt.init, loopScopes);
        if (stmt.cond) validateExpr(stmt.cond, loopScopes);
        if (stmt.update) validateExpr(stmt.update, loopScopes);
        validateStmt(stmt.body, loopScopes);
        return;
      }
      case 'return':
        if (stmt.value) validateExpr(stmt.value, scopes);
        return;
    }
  };

  // Validate global initializers & constructors
  for (const stmt of program.globals) {
    validateStmt(stmt, [globalSymbols]);
  }

  // Validate every function body
  for (const fn of Object.values(program.functions)) {
    const fnScope = new Map<string, SemanticSymbolKind>();
    for (let i = 0; i < fn.params.length; i++) {
      fnScope.set(fn.params[i], typeToReceiverKind(fn.paramTypes[i] ?? 'int') ?? 'other');
    }
    const scopes = [globalSymbols, fnScope];
    for (const stmt of fn.body) {
      validateStmt(stmt, scopes);
    }
  }
}

export function compileArduinoSketch(source: string): ArduinoCompileResult {
  try {
    const tokens = preprocessAndTokenize(source);
    const parser = new Parser(tokens);
    const program = parser.parseProgram();
    validateProgramSemantics(program);
    return { ok: true, program };
  } catch (err) {
    if (err instanceof CompileFailure) {
      return {
        ok: false,
        error: { line: err.line, messageEn: err.messageEn, messageFa: err.messageFa },
      };
    }
    return {
      ok: false,
      error: {
        line: 1,
        messageEn: err instanceof Error ? err.message : 'Compile error',
        messageFa: 'خطای کامپایل کد آردوینو',
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Stage 3: Cooperative Virtual-Clock Interpreter (Zero `eval`, Non-Blocking!)
// ---------------------------------------------------------------------------

export interface SketchIoContext {
  boardType: SketchBoardType;
  pinVoltagesV: Record<string, number>;
  ultrasonicCm: number;
  ultrasonicEchoPin?: string | null;
  dhtTempC: number;
  dhtHumidityPct: number;
  soilMoisturePct: number;
  rfidAuthorized: boolean;
  pirMotion: boolean;
}

export interface SketchPinOutput {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  digitalHigh?: boolean;
  pwmDuty?: number;
  pwmFreqHz?: number;
  servoAngleDeg?: number;
}

export interface SketchTickOutput {
  pins: Record<string, SketchPinOutput>;
  serialLines: string[];
  txActive: boolean;
  rxActive: boolean;
  lcdLines: [string, string, string, string] | null;
  oledData: OledRenderData | null;
  currentLine: number | null;
  globals: Record<string, string | number | boolean>;
  usedPins: string[];
  virtualTimeMs: number;
  serialRxBufferedBytes: number;
}

type RuntimeVal = number | string | boolean | number[];
type YieldSignal = { kind: 'delay'; ms: number } | { kind: 'step' } | { kind: 'loop-end' };
type ControlFlow = 'none' | 'break' | 'continue' | 'return';

const MAX_STEPS_PER_TICK = 2000;
const MAX_SERIAL_LINES = 120;
const MAX_SERIAL_RX_BYTES = 2048;

const INTEGER_BASE_TYPES = new Set([
  'int', 'long', 'short', 'byte', 'char',
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t',
]);

export function resolveArduinoPinName(raw: RuntimeVal, boardType: SketchBoardType): string | null {
  if (typeof raw === 'string') {
    const up = raw.trim().toUpperCase();
    if (/^(D\d+|A\d+|RX\d*|TX\d*|VP|VN|SDA|SCL)$/.test(up)) return up;
    const asNum = Number(up);
    if (Number.isFinite(asNum)) return resolveArduinoPinName(asNum, boardType);
    return null;
  }
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n) || n < 0) return null;
  if (boardType === 'arduino-uno') {
    if (n <= 13) return `D${n}`;
    if (n >= 14 && n <= 19) return `A${n - 14}`;
    return null;
  }
  // ESP32 GPIO number -> pin label
  return `D${n}`;
}

export class ArduinoSketchRuntime {
  public readonly boardType: SketchBoardType;
  private readonly program: ParsedProgram;
  private readonly globals = new Map<string, RuntimeVal>();
  private readonly builtinConstants = new Set<string>();
  private readonly enumConstants = new Set<string>();
  private readonly userGlobalNames = new Set<string>();
  private readonly objectKinds = new Map<string, ReceiverKind>();
  private readonly staticLocals = new Map<string, RuntimeVal>();
  private readonly scopeStaticKeys = new WeakMap<Map<string, RuntimeVal>, Map<string, string>>();
  private readonly usedPinsSet = new Set<string>();
  private readonly servoPins = new Map<string, string>();
  private readonly servoAngles = new Map<string, number>();
  private readonly pinStates: Record<string, SketchPinOutput> = {};
  private fnCallStack: string[] = [];

  public serialLines: string[] = [];
  private serialBuffer = '';
  private serialRxQueue: number[] = [];
  private txActiveTicks = 0;
  private rxActiveTicks = 0;

  private lcdUsed = false;
  private lcdLines: [string, string, string, string] = [
    '                ',
    '                ',
    '                ',
    '                ',
  ];
  private lcdCol = 0;
  private lcdRow = 0;

  private oledUsed = false;
  private oledHeader = 'CUSTOM C++ OLED';
  private oledPrimary = 'READY';
  private oledFooter = 'ARDUINO SKETCH';
  private oledSparkline: number[] = [0.4, 0.5, 0.6, 0.55, 0.65, 0.7];

  private virtualTimeMs = 0;
  private wakeAtMs = 0;
  private currentLine: number | null = null;
  private rngState = 0x12345678;
  private toneStopAtMs = new Map<string, number>();
  private io!: SketchIoContext;
  private runner: Generator<YieldSignal, void, void> | null = null;
  private returnSlot: RuntimeVal = 0;

  constructor(program: ParsedProgram, boardType: SketchBoardType = 'arduino-uno') {
    this.program = program;
    this.boardType = boardType;
    this.reset();
  }

  public reset(): void {
    this.globals.clear();
    this.builtinConstants.clear();
    this.enumConstants.clear();
    this.userGlobalNames.clear();
    this.objectKinds.clear();
    this.staticLocals.clear();
    this.usedPinsSet.clear();
    this.servoPins.clear();
    this.servoAngles.clear();
    this.toneStopAtMs.clear();
    this.fnCallStack = [];
    for (const k of Object.keys(this.pinStates)) delete this.pinStates[k];
    this.serialLines = [];
    this.serialBuffer = '';
    this.serialRxQueue = [];
    this.txActiveTicks = 0;
    this.rxActiveTicks = 0;
    this.lcdUsed = false;
    this.lcdLines = ['                ', '                ', '                ', '                '];
    this.lcdCol = 0;
    this.lcdRow = 0;
    this.oledUsed = false;
    this.oledHeader = 'CUSTOM C++ OLED';
    this.oledPrimary = 'READY';
    this.oledFooter = 'ARDUINO SKETCH';
    this.virtualTimeMs = 0;
    this.wakeAtMs = 0;
    this.currentLine = null;
    this.rngState = 0x12345678;
    this.initConstants();
    this.runner = this.masterCoroutine();
  }

  public clearSerial(): void {
    this.serialLines = [];
    this.serialBuffer = '';
  }

  public pushSerialInput(text: string): void {
    if (!text) return;
    for (let i = 0; i < text.length; i++) {
      if (this.serialRxQueue.length >= MAX_SERIAL_RX_BYTES) break;
      this.serialRxQueue.push(text.charCodeAt(i) & 0xff);
    }
    this.rxActiveTicks = 4;
  }

  private setBuiltinConstant(name: string, val: RuntimeVal): void {
    this.globals.set(name, val);
    this.builtinConstants.add(name);
  }

  private initConstants(): void {
    this.setBuiltinConstant('HIGH', 1);
    this.setBuiltinConstant('LOW', 0);
    this.setBuiltinConstant('INPUT', 0);
    this.setBuiltinConstant('OUTPUT', 1);
    this.setBuiltinConstant('INPUT_PULLUP', 2);
    this.setBuiltinConstant('LED_BUILTIN', this.boardType === 'arduino-uno' ? 13 : 2);
    this.setBuiltinConstant('PI', Math.PI);
    this.setBuiltinConstant('HALF_PI', Math.PI / 2);
    this.setBuiltinConstant('TWO_PI', Math.PI * 2);
    this.setBuiltinConstant('DEG_TO_RAD', Math.PI / 180);
    this.setBuiltinConstant('RAD_TO_DEG', 180 / Math.PI);
    this.setBuiltinConstant('DEC', 10);
    this.setBuiltinConstant('HEX', 16);
    this.setBuiltinConstant('OCT', 8);
    this.setBuiltinConstant('BIN', 2);
    this.setBuiltinConstant('LSBFIRST', 0);
    this.setBuiltinConstant('MSBFIRST', 1);
    this.setBuiltinConstant('DHT11', 11);
    this.setBuiltinConstant('DHT22', 22);
    this.setBuiltinConstant('Wire', 0);
    this.setBuiltinConstant('WHITE', 1);
    this.setBuiltinConstant('BLACK', 0);
    this.setBuiltinConstant('SSD1306_WHITE', 1);
    this.setBuiltinConstant('SSD1306_BLACK', 0);
    this.setBuiltinConstant('SSD1306_SWITCHCAPVCC', 2);
    this.setBuiltinConstant('CHANGE', 1);
    this.setBuiltinConstant('FALLING', 2);
    this.setBuiltinConstant('RISING', 3);
    for (let i = 0; i <= 5; i++) {
      this.setBuiltinConstant(`A${i}`, 14 + i);
    }
    for (let i = 0; i <= 35; i++) {
      this.setBuiltinConstant(`D${i}`, i);
    }
  }

  private markPinUsed(pin: string | null): void {
    if (pin) this.usedPinsSet.add(pin);
  }

  private nextRandomU32(): number {
    let x = this.rngState >>> 0;
    if (x === 0) x = 0x12345678;
    x ^= (x << 13) >>> 0;
    x ^= x >>> 17;
    x ^= (x << 5) >>> 0;
    this.rngState = x >>> 0;
    return this.rngState;
  }

  private formatVal(v: RuntimeVal): string {
    if (typeof v === 'number') {
      if (Number.isInteger(v)) return String(v);
      return Number(v.toFixed(2)).toString();
    }
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (Array.isArray(v)) return v.join(',');
    return String(v);
  }

  private formatSerialArg(
    val: RuntimeVal,
    fmtVal: RuntimeVal | undefined,
    fmtExpr: Expr | undefined
  ): string {
    if (fmtVal === undefined) return this.formatVal(val);
    const fmtId = fmtExpr?.type === 'id' ? fmtExpr.name : null;
    if (fmtId === 'BIN' || fmtId === 'OCT' || fmtId === 'DEC' || fmtId === 'HEX') {
      const base = fmtId === 'BIN' ? 2 : fmtId === 'OCT' ? 8 : fmtId === 'HEX' ? 16 : 10;
      const n = Math.trunc(Number(val) || 0);
      if (base === 10) return String(n);
      return (n < 0 ? (n >>> 0) : n).toString(base).toUpperCase();
    }
    const fmtNum = Math.trunc(Number(fmtVal));
    if (fmtNum === 16) {
      const n = Math.trunc(Number(val) || 0);
      return (n < 0 ? (n >>> 0) : n).toString(16).toUpperCase();
    }
    if (typeof val === 'number' && Number.isFinite(fmtNum) && fmtNum >= 0 && fmtNum <= 8) {
      return val.toFixed(fmtNum);
    }
    return this.formatVal(val);
  }

  private formatTimestamp(): string {
    const totalMs = Math.max(0, Math.floor(this.virtualTimeMs));
    const mins = Math.floor(totalMs / 60_000);
    const secs = Math.floor((totalMs % 60_000) / 1000);
    const ms = totalMs % 1000;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  private appendSerial(text: string, newline: boolean): void {
    this.txActiveTicks = 4;
    this.serialBuffer += text;
    if (newline) {
      this.serialLines = [...this.serialLines, `[${this.formatTimestamp()}] ${this.serialBuffer}`].slice(
        -MAX_SERIAL_LINES
      );
      this.serialBuffer = '';
    }
  }

  private writeLcdText(text: string): void {
    this.lcdUsed = true;
    const r = Math.max(0, Math.min(3, this.lcdRow));
    const chars = this.lcdLines[r].padEnd(16, ' ').split('');
    for (let i = 0; i < text.length && this.lcdCol < 16; i++) {
      chars[this.lcdCol++] = text[i];
    }
    this.lcdLines[r] = chars.join('').slice(0, 16).padEnd(16, ' ');
  }

  private lookupVar(name: string, env: Map<string, RuntimeVal>[]): RuntimeVal {
    for (let i = env.length - 1; i >= 0; i--) {
      if (env[i].has(name)) return env[i].get(name)!;
    }
    if (this.globals.has(name)) return this.globals.get(name)!;
    return 0;
  }

  private assignVar(name: string, val: RuntimeVal, env: Map<string, RuntimeVal>[]): void {
    for (let i = env.length - 1; i >= 0; i--) {
      if (env[i].has(name)) {
        env[i].set(name, val);
        const staticKey = this.scopeStaticKeys.get(env[i])?.get(name);
        if (staticKey !== undefined) {
          this.staticLocals.set(staticKey, val);
        }
        return;
      }
    }
    this.globals.set(name, val);
  }

  private resolveHardwareObjectKind(name: string): ReceiverKind | null {
    const declared = this.objectKinds.get(name);
    if (declared && declared !== 'string') return declared;
    const builtin = BUILTIN_OBJECTS[name];
    if (builtin) return builtin;
    return null;
  }

  private *masterCoroutine(): Generator<YieldSignal, void, void> {
    // Evaluate global declarations
    for (const stmt of this.program.globals) {
      yield* this.execStmt(stmt, []);
    }
    if (this.program.functions['setup']) {
      yield* this.callUserFunction('setup', []);
    }
    if (this.program.functions['loop']) {
      while (true) {
        yield* this.callUserFunction('loop', []);
        yield { kind: 'loop-end' };
      }
    }
  }

  private *callUserFunction(name: string, args: RuntimeVal[]): Generator<YieldSignal, RuntimeVal, void> {
    const fn = this.program.functions[name];
    if (!fn) return 0;
    const scope = new Map<string, RuntimeVal>();
    for (let i = 0; i < fn.params.length; i++) {
      scope.set(fn.params[i], args[i] ?? 0);
    }
    this.returnSlot = 0;
    const env = [scope];
    this.fnCallStack.push(name);
    try {
      for (const stmt of fn.body) {
        const flow = yield* this.execStmt(stmt, env);
        if (flow === 'return') return this.returnSlot;
      }
      return 0;
    } finally {
      this.fnCallStack.pop();
    }
  }

  private *execStmt(stmt: Stmt, env: Map<string, RuntimeVal>[]): Generator<YieldSignal, ControlFlow, void> {
    if (stmt.line > 0 && stmt.type !== 'block' && stmt.type !== 'empty') {
      this.currentLine = stmt.line;
    }
    yield { kind: 'step' };
    switch (stmt.type) {
      case 'empty':
        return 'none';

      case 'block': {
        const innerEnv = [...env, new Map<string, RuntimeVal>()];
        for (const s of stmt.body) {
          const flow = yield* this.execStmt(s, innerEnv);
          if (flow !== 'none') return flow;
        }
        return 'none';
      }

      case 'enum': {
        let nextVal = 0;
        for (const member of stmt.members) {
          if (member.value) {
            nextVal = Math.trunc(Number(yield* this.evalExpr(member.value, env)) || 0);
          }
          if (env.length === 0) {
            this.globals.set(member.name, nextVal);
            this.enumConstants.add(member.name);
          } else {
            env[env.length - 1].set(member.name, nextVal);
          }
          nextVal++;
        }
        return 'none';
      }

      case 'var': {
        const baseT = extractBaseType(stmt.varType);
        const objKind = typeToReceiverKind(baseT);
        if (objKind && objKind !== 'string') {
          this.objectKinds.set(stmt.name, objKind);
          if (env.length === 0) {
            this.globals.set(stmt.name, 0);
          } else {
            env[env.length - 1].set(stmt.name, 0);
          }
          return 'none';
        }

        const isStaticLocal = Boolean(stmt.isStatic && env.length > 0);
        let staticKey: string | null = null;
        if (isStaticLocal) {
          const fnName = this.fnCallStack[this.fnCallStack.length - 1] ?? '<global>';
          staticKey = `${fnName}:${stmt.line}:${stmt.name}`;
          const topScope = env[env.length - 1];
          let bindingMap = this.scopeStaticKeys.get(topScope);
          if (!bindingMap) {
            bindingMap = new Map<string, string>();
            this.scopeStaticKeys.set(topScope, bindingMap);
          }
          bindingMap.set(stmt.name, staticKey);
          if (this.staticLocals.has(staticKey)) {
            topScope.set(stmt.name, this.staticLocals.get(staticKey)!);
            return 'none';
          }
        }

        let val: RuntimeVal = baseT === 'String' ? '' : baseT === 'bool' || baseT === 'boolean' ? false : 0;
        let declaredSize: number | undefined;
        if (stmt.arraySize) {
          const rawSize = Math.trunc(Number(yield* this.evalExpr(stmt.arraySize, env)) || 0);
          declaredSize = Math.max(0, Math.min(256, rawSize));
        }

        if (stmt.arrayInit) {
          const arr: number[] = [];
          for (const item of stmt.arrayInit) {
            arr.push(Number(yield* this.evalExpr(item, env)) || 0);
          }
          if (declaredSize !== undefined && declaredSize > arr.length) {
            while (arr.length < declaredSize) arr.push(0);
          }
          val = arr;
        } else if (stmt.isArray) {
          val = new Array<number>(declaredSize ?? 0).fill(0);
        } else if (stmt.init) {
          val = yield* this.evalExpr(stmt.init, env);
          if (INTEGER_BASE_TYPES.has(baseT)) {
            val = Math.trunc(Number(val) || 0);
          } else if (baseT === 'bool' || baseT === 'boolean') {
            val = Boolean(val);
          } else if (baseT === 'String') {
            val = this.formatVal(val);
          }
        }

        if (env.length === 0) {
          this.globals.set(stmt.name, val);
          this.userGlobalNames.add(stmt.name);
        } else {
          env[env.length - 1].set(stmt.name, val);
          if (staticKey !== null) {
            this.staticLocals.set(staticKey, val);
          }
        }
        return 'none';
      }

      case 'expr': {
        yield* this.evalExpr(stmt.expr, env);
        return 'none';
      }

      case 'if': {
        const cond = yield* this.evalExpr(stmt.cond, env);
        if (Boolean(cond)) {
          return yield* this.execStmt(stmt.thenBranch, env);
        }
        if (stmt.elseBranch) {
          return yield* this.execStmt(stmt.elseBranch, env);
        }
        return 'none';
      }

      case 'switch': {
        const disc = yield* this.evalExpr(stmt.discriminant, env);
        let matchIdx = -1;
        let defaultIdx = -1;
        for (let i = 0; i < stmt.cases.length; i++) {
          const clause = stmt.cases[i];
          if (!clause.test) {
            defaultIdx = i;
            continue;
          }
          const testVal = yield* this.evalExpr(clause.test, env);
          const equal =
            typeof disc === 'string' || typeof testVal === 'string'
              ? String(disc) === String(testVal)
              : (Number(disc) || 0) === (Number(testVal) || 0);
          if (equal) {
            matchIdx = i;
            break;
          }
        }
        const startIdx = matchIdx !== -1 ? matchIdx : defaultIdx;
        if (startIdx === -1) return 'none';

        const switchEnv = [...env, new Map<string, RuntimeVal>()];
        for (let i = startIdx; i < stmt.cases.length; i++) {
          for (const s of stmt.cases[i].body) {
            const flow = yield* this.execStmt(s, switchEnv);
            if (flow === 'break') return 'none';
            if (flow === 'return' || flow === 'continue') return flow;
          }
        }
        return 'none';
      }

      case 'while': {
        while (Boolean(yield* this.evalExpr(stmt.cond, env))) {
          const flow = yield* this.execStmt(stmt.body, env);
          if (flow === 'break') break;
          if (flow === 'return') return 'return';
          yield { kind: 'step' };
        }
        return 'none';
      }

      case 'do-while': {
        do {
          const flow = yield* this.execStmt(stmt.body, env);
          if (flow === 'break') break;
          if (flow === 'return') return 'return';
          yield { kind: 'step' };
        } while (Boolean(yield* this.evalExpr(stmt.cond, env)));
        return 'none';
      }

      case 'for': {
        const loopEnv = [...env, new Map<string, RuntimeVal>()];
        if (stmt.init) {
          yield* this.execStmt(stmt.init, loopEnv);
        }
        while (true) {
          if (stmt.cond) {
            const ok = yield* this.evalExpr(stmt.cond, loopEnv);
            if (!Boolean(ok)) break;
          }
          const flow = yield* this.execStmt(stmt.body, loopEnv);
          if (flow === 'break') break;
          if (flow === 'return') return 'return';
          if (stmt.update) {
            yield* this.evalExpr(stmt.update, loopEnv);
          }
          yield { kind: 'step' };
        }
        return 'none';
      }

      case 'return': {
        this.returnSlot = stmt.value ? yield* this.evalExpr(stmt.value, env) : 0;
        return 'return';
      }

      case 'break':
        return 'break';

      case 'continue':
        return 'continue';
    }
  }

  private *evalExpr(expr: Expr, env: Map<string, RuntimeVal>[]): Generator<YieldSignal, RuntimeVal, void> {
    switch (expr.type) {
      case 'num':
        return expr.value;
      case 'str':
        return expr.value;
      case 'bool':
        return expr.value ? 1 : 0;
      case 'id':
        return this.lookupVar(expr.name, env);

      case 'unary': {
        const v = yield* this.evalExpr(expr.arg, env);
        if (expr.op === '-') return -(Number(v) || 0);
        if (expr.op === '+') return Number(v) || 0;
        if (expr.op === '!') return Boolean(v) ? 0 : 1;
        if (expr.op === '~') return ~(Number(v) || 0);
        if (expr.op === '&') return v;
        return v;
      }

      case 'update': {
        if (expr.index) {
          const idx = Math.trunc(Number(yield* this.evalExpr(expr.index, env)) || 0);
          const cur = this.lookupVar(expr.name, env);
          if (Array.isArray(cur) && idx >= 0 && idx < 256) {
            const prev = Number(cur[idx]) || 0;
            const next = expr.op === '++' ? prev + 1 : prev - 1;
            cur[idx] = next;
            return expr.prefix ? next : prev;
          }
          return 0;
        }
        const prev = Number(this.lookupVar(expr.name, env)) || 0;
        const next = expr.op === '++' ? prev + 1 : prev - 1;
        this.assignVar(expr.name, next, env);
        return expr.prefix ? next : prev;
      }

      case 'ternary': {
        const c = yield* this.evalExpr(expr.cond, env);
        return Boolean(c) ? yield* this.evalExpr(expr.thenExpr, env) : yield* this.evalExpr(expr.elseExpr, env);
      }

      case 'assign': {
        const rhs = yield* this.evalExpr(expr.value, env);
        if (expr.index) {
          const idx = Math.trunc(Number(yield* this.evalExpr(expr.index, env)) || 0);
          const cur = this.lookupVar(expr.name, env);
          if (Array.isArray(cur) && idx >= 0 && idx < 256) {
            const prev = Number(cur[idx]) || 0;
            const b = Number(rhs) || 0;
            let next: number;
            if (expr.op === '=') next = b;
            else if (expr.op === '+=') next = prev + b;
            else if (expr.op === '-=') next = prev - b;
            else if (expr.op === '*=') next = prev * b;
            else next = b !== 0 ? prev / b : 0;
            cur[idx] = next;
            return next;
          }
          return rhs;
        }
        if (expr.op === '=') {
          this.assignVar(expr.name, rhs, env);
          return rhs;
        }
        const cur = this.lookupVar(expr.name, env);
        let next: RuntimeVal;
        if (expr.op === '+=' && (typeof cur === 'string' || typeof rhs === 'string')) {
          next = this.formatVal(cur) + this.formatVal(rhs);
        } else {
          const a = Number(cur) || 0;
          const b = Number(rhs) || 0;
          if (expr.op === '+=') next = a + b;
          else if (expr.op === '-=') next = a - b;
          else if (expr.op === '*=') next = a * b;
          else next = b !== 0 ? a / b : 0;
        }
        this.assignVar(expr.name, next, env);
        return next;
      }

      case 'binary': {
        if (expr.op === '&&') {
          const l = yield* this.evalExpr(expr.left, env);
          if (!Boolean(l)) return 0;
          const r = yield* this.evalExpr(expr.right, env);
          return Boolean(r) ? 1 : 0;
        }
        if (expr.op === '||') {
          const l = yield* this.evalExpr(expr.left, env);
          if (Boolean(l)) return 1;
          const r = yield* this.evalExpr(expr.right, env);
          return Boolean(r) ? 1 : 0;
        }
        const l = yield* this.evalExpr(expr.left, env);
        const r = yield* this.evalExpr(expr.right, env);
        if (expr.op === '+' && (typeof l === 'string' || typeof r === 'string')) {
          return this.formatVal(l) + this.formatVal(r);
        }
        if (expr.op === '==' && (typeof l === 'string' || typeof r === 'string')) {
          return String(l) === String(r) ? 1 : 0;
        }
        if (expr.op === '!=' && (typeof l === 'string' || typeof r === 'string')) {
          return String(l) !== String(r) ? 1 : 0;
        }
        const a = Number(l) || 0;
        const b = Number(r) || 0;
        switch (expr.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return b !== 0 ? a / b : 0;
          case '%': return b !== 0 ? a % b : 0;
          case '==': return a === b ? 1 : 0;
          case '!=': return a !== b ? 1 : 0;
          case '<': return a < b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0;
          case '>': return a > b ? 1 : 0;
          case '>=': return a >= b ? 1 : 0;
          case '&': return (a | 0) & (b | 0);
          case '|': return (a | 0) | (b | 0);
          case '^': return (a | 0) ^ (b | 0);
          case '<<': return (a | 0) << (b | 0);
          case '>>': return (a | 0) >> (b | 0);
          default: return 0;
        }
      }

      case 'index': {
        const arr = yield* this.evalExpr(expr.target, env);
        const idx = Math.trunc(Number(yield* this.evalExpr(expr.index, env)) || 0);
        if (Array.isArray(arr)) return arr[idx] ?? 0;
        if (typeof arr === 'string') return arr.charCodeAt(idx) || 0;
        return 0;
      }

      case 'call': {
        const args: RuntimeVal[] = [];
        for (const a of expr.args) args.push(yield* this.evalExpr(a, env));
        return yield* this.invokeBuiltinOrUser(expr.callee, args, expr.args, env);
      }

      case 'method': {
        if (expr.target.type === 'id') {
          const hwKind = this.resolveHardwareObjectKind(expr.target.name);
          if (hwKind) {
            const args: RuntimeVal[] = [];
            for (const a of expr.args) args.push(yield* this.evalExpr(a, env));
            return this.invokeObjectMethod(hwKind, expr.target.name, expr.method, args, expr.args);
          }
        }
        const receiver = yield* this.evalExpr(expr.target, env);
        const args: RuntimeVal[] = [];
        for (const a of expr.args) args.push(yield* this.evalExpr(a, env));
        const targetVarName = expr.target.type === 'id' ? expr.target.name : undefined;
        return this.invokeStringMethod(this.formatVal(receiver), expr.method, args, targetVarName, env);
      }
    }
  }

  private *invokeBuiltinOrUser(
    name: string,
    args: RuntimeVal[],
    argExprs: Expr[],
    env: Map<string, RuntimeVal>[]
  ): Generator<YieldSignal, RuntimeVal, void> {
    if (this.program.functions[name]) {
      return yield* this.callUserFunction(name, args);
    }

    switch (name) {
      case 'pinMode': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        const modeVal = Number(args[1] ?? 0);
        if (pin) {
          this.markPinUsed(pin);
          const mode = modeVal === 1 ? 'OUTPUT' : modeVal === 2 ? 'INPUT_PULLUP' : 'INPUT';
          this.pinStates[pin] = { ...(this.pinStates[pin] ?? { mode }), mode };
        }
        return 0;
      }

      case 'digitalWrite': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        const high = Boolean(Number(args[1] ?? 0));
        if (pin) {
          this.markPinUsed(pin);
          this.toneStopAtMs.delete(pin);
          const prev = this.pinStates[pin];
          this.pinStates[pin] = {
            mode: prev?.mode ?? 'OUTPUT',
            digitalHigh: high,
          };
        }
        return 0;
      }

      case 'tone': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        const freqHz = Math.max(31, Math.min(20_000, Number(args[1] ?? 1000) || 1000));
        const durationMs = args.length >= 3 ? Math.max(0, Number(args[2] ?? 0)) : 0;
        if (pin) {
          this.markPinUsed(pin);
          this.pinStates[pin] = {
            mode: 'OUTPUT',
            digitalHigh: true,
            pwmDuty: 0.5,
            pwmFreqHz: freqHz,
          };
          if (durationMs > 0) {
            this.toneStopAtMs.set(pin, this.virtualTimeMs + durationMs);
          } else {
            this.toneStopAtMs.delete(pin);
          }
        }
        return 0;
      }

      case 'noTone': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        if (pin) {
          this.markPinUsed(pin);
          this.toneStopAtMs.delete(pin);
          this.pinStates[pin] = {
            mode: 'OUTPUT',
            digitalHigh: false,
          };
        }
        return 0;
      }

      case 'digitalRead': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        if (!pin) return 0;
        this.markPinUsed(pin);
        const v = this.io.pinVoltagesV[pin] ?? 0;
        const thresh = this.boardType === 'arduino-uno' ? 2.2 : 1.65;
        return v >= thresh ? 1 : 0;
      }

      case 'analogWrite': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        const duty255 = Math.max(0, Math.min(255, Number(args[1] ?? 0)));
        if (pin) {
          this.markPinUsed(pin);
          this.pinStates[pin] = {
            mode: 'OUTPUT',
            pwmDuty: duty255 / 255,
            pwmFreqHz: 490,
          };
        }
        return 0;
      }

      case 'analogRead': {
        const pin = resolveArduinoPinName(args[0] ?? 14, this.boardType);
        if (!pin) return 0;
        this.markPinUsed(pin);
        const v = Math.max(0, this.io.pinVoltagesV[pin] ?? 0);
        if (this.boardType === 'arduino-uno') {
          return Math.round(Math.min(1, v / 5.0) * 1023);
        }
        return Math.round(Math.min(1, v / 3.3) * 4095);
      }

      case 'pulseIn': {
        const pin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        if (!pin) return 0;
        this.markPinUsed(pin);
        const targetHigh = Boolean(Number(args[1] ?? 1));
        const timeoutUs = args.length >= 3 ? Math.max(0, Number(args[2] ?? 0)) : 1_000_000;
        if (targetHigh && this.io.ultrasonicCm > 0) {
          const echoPin = this.io.ultrasonicEchoPin;
          if (!echoPin || echoPin === pin) {
            const pulseUs = Math.round(this.io.ultrasonicCm * 58.2);
            if (timeoutUs > 0 && pulseUs > timeoutUs) return 0;
            return pulseUs;
          }
        }
        return 0;
      }

      case 'shiftOut': {
        const dataPin = resolveArduinoPinName(args[0] ?? -1, this.boardType);
        const clockPin = resolveArduinoPinName(args[1] ?? -1, this.boardType);
        const bitOrder = Number(args[2] ?? 1); // 0 = LSBFIRST, 1 = MSBFIRST
        const byteVal = Math.trunc(Number(args[3] ?? 0)) & 0xff;
        if (dataPin) {
          this.markPinUsed(dataPin);
          const finalBit = bitOrder === 0 ? (byteVal >> 7) & 1 : byteVal & 1;
          this.pinStates[dataPin] = { mode: 'OUTPUT', digitalHigh: finalBit === 1 };
        }
        if (clockPin) {
          this.markPinUsed(clockPin);
          this.pinStates[clockPin] = { mode: 'OUTPUT', digitalHigh: false };
        }
        return 0;
      }

      case 'delay': {
        const ms = Math.max(0, Number(args[0] ?? 0));
        if (ms > 0) {
          yield { kind: 'delay', ms };
        }
        return 0;
      }

      case 'delayMicroseconds': {
        const us = Math.max(0, Number(args[0] ?? 0));
        if (us >= 1000) {
          yield { kind: 'delay', ms: us / 1000 };
        }
        return 0;
      }

      case 'millis':
        return Math.floor(this.virtualTimeMs);

      case 'micros':
        return Math.floor(this.virtualTimeMs * 1000);

      // Deterministic PRNG
      case 'randomSeed': {
        const seed = Math.trunc(Number(args[0] ?? 1)) >>> 0;
        this.rngState = seed === 0 ? 1 : seed;
        return 0;
      }

      case 'random': {
        if (args.length >= 2) {
          const minV = Math.trunc(Number(args[0] ?? 0));
          const maxV = Math.trunc(Number(args[1] ?? 0));
          if (maxV <= minV) return minV;
          return minV + (this.nextRandomU32() % (maxV - minV));
        }
        const maxV = Math.trunc(Number(args[0] ?? 0));
        if (maxV <= 0) return 0;
        return this.nextRandomU32() % maxV;
      }

      // Bitwise helper macros
      case 'bitRead': {
        const x = Math.trunc(Number(args[0] ?? 0));
        const n = Math.trunc(Number(args[1] ?? 0)) & 31;
        return (x >>> n) & 1;
      }

      case 'bitWrite': {
        const x = Math.trunc(Number(args[0] ?? 0));
        const n = Math.trunc(Number(args[1] ?? 0)) & 31;
        const b = Boolean(Number(args[2] ?? 0));
        const next = b ? (x | (1 << n)) : (x & ~(1 << n));
        if (argExprs[0]?.type === 'id') {
          this.assignVar(argExprs[0].name, next, env);
        }
        return next;
      }

      case 'bitSet': {
        const x = Math.trunc(Number(args[0] ?? 0));
        const n = Math.trunc(Number(args[1] ?? 0)) & 31;
        const next = x | (1 << n);
        if (argExprs[0]?.type === 'id') {
          this.assignVar(argExprs[0].name, next, env);
        }
        return next;
      }

      case 'bitClear': {
        const x = Math.trunc(Number(args[0] ?? 0));
        const n = Math.trunc(Number(args[1] ?? 0)) & 31;
        const next = x & ~(1 << n);
        if (argExprs[0]?.type === 'id') {
          this.assignVar(argExprs[0].name, next, env);
        }
        return next;
      }

      case 'bit': {
        const n = Math.trunc(Number(args[0] ?? 0)) & 31;
        return 1 << n;
      }

      case 'lowByte':
        return Math.trunc(Number(args[0] ?? 0)) & 0xff;

      case 'highByte':
        return (Math.trunc(Number(args[0] ?? 0)) >> 8) & 0xff;

      // Sensor helper APIs wired directly to connected workbench IoT devices
      case 'readUltrasonicCm':
        return Number(this.io.ultrasonicCm.toFixed(1));

      case 'dhtReadTemp':
        return Number(this.io.dhtTempC.toFixed(1));

      case 'dhtReadHumidity':
        return Number(this.io.dhtHumidityPct.toFixed(1));

      case 'soilReadPercent':
        return Math.round(this.io.soilMoisturePct);

      case 'rfidIsAuthorized':
        return this.io.rfidAuthorized ? 1 : 0;

      case 'pirDetected':
        return this.io.pirMotion ? 1 : 0;

      // Standard Arduino math & conversion utilities
      case 'map': {
        const [x, inMin, inMax, outMin, outMax] = args.map((v) => Number(v) || 0);
        if (inMax === inMin) return outMin;
        return ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
      }
      case 'constrain': {
        const [x, lo, hi] = args.map((v) => Number(v) || 0);
        return Math.max(lo, Math.min(hi, x));
      }
      case 'abs': return Math.abs(Number(args[0]) || 0);
      case 'min': return Math.min(Number(args[0]) || 0, Number(args[1]) || 0);
      case 'max': return Math.max(Number(args[0]) || 0, Number(args[1]) || 0);
      case 'sin': return Math.sin(Number(args[0]) || 0);
      case 'cos': return Math.cos(Number(args[0]) || 0);
      case 'tan': return Math.tan(Number(args[0]) || 0);
      case 'sqrt': return Math.sqrt(Math.max(0, Number(args[0]) || 0));
      case 'pow': return Math.pow(Number(args[0]) || 0, Number(args[1]) || 0);
      case 'sq': {
        const n = Number(args[0]) || 0;
        return n * n;
      }
      case 'round': return Math.round(Number(args[0]) || 0);
      case 'floor': return Math.floor(Number(args[0]) || 0);
      case 'ceil': return Math.ceil(Number(args[0]) || 0);
      case 'String': return this.formatVal(args[0] ?? '');
      case 'int':
      case 'long':
      case 'short':
      case 'byte':
      case 'char':
      case 'uint8_t':
      case 'uint16_t':
      case 'uint32_t':
      case 'int8_t':
      case 'int16_t':
      case 'int32_t':
      case 'size_t':
        return Math.trunc(Number(args[0]) || 0);
      case 'bool':
      case 'boolean':
        return Boolean(args[0]) ? 1 : 0;
      case 'float':
      case 'double':
        return Number(args[0]) || 0;
      default:
        return 0;
    }
  }

  private parseSerialNumber(allowFloat: boolean): number {
    const isDigit = (c: number) => c >= 48 && c <= 57;
    let idx = 0;
    while (idx < this.serialRxQueue.length) {
      const c = this.serialRxQueue[idx];
      const next = this.serialRxQueue[idx + 1];
      if (isDigit(c)) break;
      if ((c === 45 || c === 43) && next !== undefined && (isDigit(next) || (allowFloat && next === 46 && this.serialRxQueue[idx + 2] !== undefined && isDigit(this.serialRxQueue[idx + 2])))) {
        break;
      }
      if (allowFloat && c === 46 && next !== undefined && isDigit(next)) break;
      idx++;
    }
    if (idx >= this.serialRxQueue.length) {
      this.serialRxQueue.length = 0;
      return 0;
    }
    // Discard skipped prefix bytes
    if (idx > 0) this.serialRxQueue.splice(0, idx);

    let text = '';
    if (this.serialRxQueue[0] === 45 || this.serialRxQueue[0] === 43) {
      text += String.fromCharCode(this.serialRxQueue.shift()!);
    }
    let seenDot = false;
    while (this.serialRxQueue.length > 0) {
      const c = this.serialRxQueue[0];
      if (isDigit(c)) {
        text += String.fromCharCode(this.serialRxQueue.shift()!);
      } else if (allowFloat && !seenDot && c === 46) {
        seenDot = true;
        text += String.fromCharCode(this.serialRxQueue.shift()!);
      } else {
        break;
      }
    }
    const parsed = allowFloat ? parseFloat(text) : parseInt(text, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private invokeObjectMethod(
    kind: ReceiverKind,
    obj: string,
    method: string,
    args: RuntimeVal[],
    argExprs: Expr[]
  ): RuntimeVal {
    if (kind === 'serial') {
      switch (method) {
        case 'begin':
        case 'end':
        case 'flush':
        case 'setTimeout':
          return 0;
        case 'available':
          return this.serialRxQueue.length;
        case 'read':
          return this.serialRxQueue.length > 0 ? this.serialRxQueue.shift()! : -1;
        case 'peek':
          return this.serialRxQueue.length > 0 ? this.serialRxQueue[0] : -1;
        case 'readString': {
          if (this.serialRxQueue.length === 0) return '';
          const out = String.fromCharCode(...this.serialRxQueue);
          this.serialRxQueue.length = 0;
          return out;
        }
        case 'readStringUntil': {
          if (this.serialRxQueue.length === 0) return '';
          const rawDelim = args[0];
          const delimCode =
            typeof rawDelim === 'string' && rawDelim.length > 0
              ? rawDelim.charCodeAt(0) & 0xff
              : Math.trunc(Number(rawDelim ?? 10)) & 0xff;
          const pos = this.serialRxQueue.indexOf(delimCode);
          if (pos === -1) {
            const out = String.fromCharCode(...this.serialRxQueue);
            this.serialRxQueue.length = 0;
            return out;
          }
          const slice = this.serialRxQueue.slice(0, pos);
          this.serialRxQueue.splice(0, pos + 1);
          return String.fromCharCode(...slice);
        }
        case 'parseInt':
          return this.parseSerialNumber(false);
        case 'parseFloat':
          return this.parseSerialNumber(true);
        case 'write': {
          const v = args[0];
          if (typeof v === 'string') {
            if (v.includes('\n')) {
              const parts = v.split('\n');
              for (let i = 0; i < parts.length - 1; i++) {
                this.appendSerial(parts[i].replace(/\r$/, ''), true);
              }
              if (parts[parts.length - 1].length > 0) {
                this.appendSerial(parts[parts.length - 1], false);
              }
            } else {
              this.appendSerial(v, false);
            }
            return v.length;
          }
          const byte = Math.trunc(Number(v ?? 0)) & 0xff;
          if (byte === 10) {
            this.appendSerial('', true);
          } else if (byte !== 13) {
            this.appendSerial(String.fromCharCode(byte), false);
          }
          return 1;
        }
        case 'print': {
          const txt = this.formatSerialArg(args[0] ?? '', args[1], argExprs[1]);
          this.appendSerial(txt, false);
          return txt.length;
        }
        case 'println': {
          const txt = args.length > 0 ? this.formatSerialArg(args[0], args[1], argExprs[1]) : '';
          this.appendSerial(txt, true);
          return txt.length + 2;
        }
        default:
          return 0;
      }
    }

    if (kind === 'lcd') {
      this.lcdUsed = true;
      switch (method) {
        case 'begin':
        case 'init':
        case 'backlight':
        case 'noBacklight':
        case 'display':
        case 'noDisplay':
        case 'cursor':
        case 'noCursor':
        case 'blink':
        case 'noBlink':
          return 0;
        case 'clear':
          this.lcdLines = ['                ', '                ', '                ', '                '];
          this.lcdCol = 0;
          this.lcdRow = 0;
          return 0;
        case 'home':
          this.lcdCol = 0;
          this.lcdRow = 0;
          return 0;
        case 'setCursor':
          this.lcdCol = Math.max(0, Math.min(15, Math.trunc(Number(args[0]) || 0)));
          this.lcdRow = Math.max(0, Math.min(3, Math.trunc(Number(args[1]) || 0)));
          return 0;
        case 'write': {
          const v = args[0];
          const ch = typeof v === 'string' ? v : String.fromCharCode(Math.trunc(Number(v ?? 0)) & 0xff);
          this.writeLcdText(ch);
          return 1;
        }
        case 'print':
          this.writeLcdText(this.formatVal(args[0] ?? ''));
          return 0;
        case 'println':
          this.writeLcdText(this.formatVal(args[0] ?? ''));
          this.lcdCol = 0;
          this.lcdRow = Math.min(3, this.lcdRow + 1);
          return 0;
        default:
          return 0;
      }
    }

    if (kind === 'oled') {
      this.oledUsed = true;
      switch (method) {
        case 'begin':
        case 'display':
        case 'setTextSize':
        case 'setTextColor':
        case 'setCursor':
        case 'invertDisplay':
          return 0;
        case 'clear':
        case 'clearDisplay':
          this.oledPrimary = '';
          this.oledFooter = '';
          return 0;
        case 'setHeader':
          this.oledHeader = this.formatVal(args[0] ?? 'OLED').slice(0, 16);
          return 0;
        case 'print':
        case 'println': {
          if (args.length >= 2 && typeof args[0] === 'number') {
            const lineIdx = Math.trunc(args[0]);
            const txt = this.formatVal(args[1]);
            if (lineIdx <= 0) this.oledPrimary = txt;
            else this.oledFooter = txt;
          } else {
            const txt = this.formatVal(args[0] ?? '');
            if (!this.oledPrimary) this.oledPrimary = txt;
            else this.oledFooter = txt;
          }
          return 0;
        }
        default:
          return 0;
      }
    }

    if (kind === 'dht') {
      if (method === 'begin') return 0;
      if (method === 'readTemperature') return Number(this.io.dhtTempC.toFixed(1));
      if (method === 'readHumidity') return Number(this.io.dhtHumidityPct.toFixed(1));
      return 0;
    }

    if (kind === 'servo') {
      if (method === 'attach') {
        const pin = resolveArduinoPinName(args[0] ?? 9, this.boardType);
        if (pin) {
          this.markPinUsed(pin);
          this.servoPins.set(obj, pin);
          const angle = this.servoAngles.get(obj) ?? 90;
          this.pinStates[pin] = {
            mode: 'OUTPUT',
            pwmFreqHz: 50,
            pwmDuty: 0.05 + 0.2 * (angle / 180),
            servoAngleDeg: angle,
          };
        }
        return 0;
      }
      if (method === 'detach') {
        this.servoPins.delete(obj);
        return 0;
      }
      if (method === 'attached') {
        return this.servoPins.has(obj) ? 1 : 0;
      }
      if (method === 'write' || method === 'writeMicroseconds') {
        const raw = Number(args[0]) || 0;
        const deg =
          method === 'writeMicroseconds'
            ? Math.max(0, Math.min(180, Math.round(((raw - 500) / 2000) * 180)))
            : Math.max(0, Math.min(180, Math.round(raw)));
        this.servoAngles.set(obj, deg);
        const pin = this.servoPins.get(obj) ?? (this.boardType === 'arduino-uno' ? 'D9' : 'D18');
        this.markPinUsed(pin);
        this.pinStates[pin] = {
          mode: 'OUTPUT',
          pwmFreqHz: 50,
          pwmDuty: 0.05 + 0.2 * (deg / 180),
          servoAngleDeg: deg,
        };
        return 0;
      }
      if (method === 'read') {
        return this.servoAngles.get(obj) ?? 90;
      }
      return 0;
    }

    if (kind === 'wire') {
      return 0;
    }

    return 0;
  }

  private invokeStringMethod(
    str: string,
    method: string,
    args: RuntimeVal[],
    targetVarName: string | undefined,
    env: Map<string, RuntimeVal>[]
  ): RuntimeVal {
    switch (method) {
      case 'length':
        return str.length;
      case 'indexOf': {
        const needle = this.formatVal(args[0] ?? '');
        const from = args.length >= 2 ? Math.trunc(Number(args[1]) || 0) : 0;
        return str.indexOf(needle, from);
      }
      case 'lastIndexOf': {
        const needle = this.formatVal(args[0] ?? '');
        return args.length >= 2
          ? str.lastIndexOf(needle, Math.trunc(Number(args[1]) || 0))
          : str.lastIndexOf(needle);
      }
      case 'substring': {
        const from = Math.max(0, Math.trunc(Number(args[0]) || 0));
        if (args.length >= 2) {
          const to = Math.max(0, Math.trunc(Number(args[1]) || 0));
          return str.substring(from, to);
        }
        return str.substring(from);
      }
      case 'toInt': {
        const parsed = parseInt(str.trim(), 10);
        return Number.isFinite(parsed) ? parsed : 0;
      }
      case 'toFloat': {
        const parsed = parseFloat(str.trim());
        return Number.isFinite(parsed) ? parsed : 0;
      }
      case 'trim': {
        const next = str.trim();
        if (targetVarName) this.assignVar(targetVarName, next, env);
        return next;
      }
      case 'toUpperCase': {
        const next = str.toUpperCase();
        if (targetVarName) this.assignVar(targetVarName, next, env);
        return next;
      }
      case 'toLowerCase': {
        const next = str.toLowerCase();
        if (targetVarName) this.assignVar(targetVarName, next, env);
        return next;
      }
      case 'equals':
        return str === this.formatVal(args[0] ?? '') ? 1 : 0;
      case 'equalsIgnoreCase':
        return str.toLowerCase() === this.formatVal(args[0] ?? '').toLowerCase() ? 1 : 0;
      case 'startsWith': {
        const prefix = this.formatVal(args[0] ?? '');
        const offset = args.length >= 2 ? Math.max(0, Math.trunc(Number(args[1]) || 0)) : 0;
        return str.startsWith(prefix, offset) ? 1 : 0;
      }
      case 'endsWith':
        return str.endsWith(this.formatVal(args[0] ?? '')) ? 1 : 0;
      case 'charAt': {
        const idx = Math.trunc(Number(args[0]) || 0);
        return idx >= 0 && idx < str.length ? str.charAt(idx) : '';
      }
      case 'concat': {
        const next = str + this.formatVal(args[0] ?? '');
        if (targetVarName) this.assignVar(targetVarName, next, env);
        return next;
      }
      case 'replace': {
        const find = this.formatVal(args[0] ?? '');
        const repl = this.formatVal(args[1] ?? '');
        const next = find.length > 0 ? str.split(find).join(repl) : str;
        if (targetVarName) this.assignVar(targetVarName, next, env);
        return next;
      }
      case 'c_str':
        return str;
      default:
        return 0;
    }
  }

  public getSnapshot(): SketchTickOutput {
    const userGlobals: Record<string, string | number | boolean> = {};
    for (const name of this.userGlobalNames) {
      if (this.builtinConstants.has(name) || this.enumConstants.has(name)) continue;
      const v = this.globals.get(name);
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        const preview = v.slice(0, 12).map((n) => this.formatVal(n)).join(', ');
        userGlobals[name] = v.length > 12 ? `[${preview}, ... (${v.length})]` : `[${preview}]`;
      } else {
        userGlobals[name] = v;
      }
    }

    return {
      pins: { ...this.pinStates },
      serialLines: this.serialLines,
      txActive: this.txActiveTicks > 0,
      rxActive: this.rxActiveTicks > 0,
      lcdLines: this.lcdUsed ? ([...this.lcdLines] as [string, string, string, string]) : null,
      oledData: this.oledUsed
        ? {
            header: this.oledHeader,
            statusBadge: 'C++ RUN',
            primaryText: this.oledPrimary || 'RUNNING',
            footerText: this.oledFooter || 'CIRCUITLOFT IDE',
            sparkline: this.oledSparkline,
          }
        : null,
      currentLine: this.currentLine,
      globals: userGlobals,
      usedPins: Array.from(this.usedPinsSet).sort(),
      virtualTimeMs: Math.floor(this.virtualTimeMs),
      serialRxBufferedBytes: this.serialRxQueue.length,
    };
  }

  public tick(dtS: number, io: SketchIoContext): SketchTickOutput {
    this.io = io;
    this.virtualTimeMs += Math.max(0, dtS) * 1000;
    if (this.txActiveTicks > 0) this.txActiveTicks--;
    if (this.rxActiveTicks > 0) this.rxActiveTicks--;

    // Expire any timed tone(pin, freq, durationMs) calls cleanly
    if (this.toneStopAtMs.size > 0) {
      for (const [pin, stopMs] of Array.from(this.toneStopAtMs.entries())) {
        if (this.virtualTimeMs >= stopMs) {
          this.toneStopAtMs.delete(pin);
          this.pinStates[pin] = { mode: 'OUTPUT', digitalHigh: false };
        }
      }
    }

    if (this.runner && this.virtualTimeMs >= this.wakeAtMs) {
      let resumedFromDelay = this.wakeAtMs > 0;
      let steps = 0;
      while (steps < MAX_STEPS_PER_TICK) {
        const res = this.runner.next();
        if (res.done) {
          this.runner = null;
          break;
        }
        const sig = res.value;
        if (sig.kind === 'delay') {
          this.wakeAtMs = this.virtualTimeMs + sig.ms;
          break;
        }
        if (sig.kind === 'loop-end') {
          // If we just woke from a trailing delay() at the end of loop(), immediately enter the next loop()
          // iteration on this tick (eliminating a lost frame on fast delay(50) toggles!), while still yielding
          // after 1 iteration for delay-free loops so they never busy-spin!
          if (resumedFromDelay) {
            resumedFromDelay = false;
            steps++;
            continue;
          }
          break;
        }
        steps++;
      }
    }

    return this.getSnapshot();
  }
}

// ---------------------------------------------------------------------------
// Per-Component Runtime Instance Registry (clean lifecycle across ticks/resets)
// ---------------------------------------------------------------------------

interface CachedSketchEntry {
  key: string;
  runtime: ArduinoSketchRuntime;
}

const runtimeRegistry = new Map<string, CachedSketchEntry>();

export function getOrCreateArduinoRuntime(
  componentId: string,
  code: string,
  uploadNonce: number,
  boardType: SketchBoardType
): ArduinoSketchRuntime | null {
  const key = `${boardType}::${uploadNonce}::${code}`;
  const existing = runtimeRegistry.get(componentId);
  if (existing && existing.key === key) {
    return existing.runtime;
  }
  const compiled = compileArduinoSketch(code);
  if (!compiled.ok || !compiled.program) return null;
  const runtime = new ArduinoSketchRuntime(compiled.program, boardType);
  runtimeRegistry.set(componentId, { key, runtime });
  return runtime;
}

export function pushArduinoRuntimeSerialInput(componentId: string, text: string): boolean {
  const entry = runtimeRegistry.get(componentId);
  if (!entry) return false;
  entry.runtime.pushSerialInput(text);
  return true;
}

export function resetArduinoRuntime(componentId: string): void {
  runtimeRegistry.delete(componentId);
}

export function clearArduinoRuntimeSerial(componentId: string): void {
  const entry = runtimeRegistry.get(componentId);
  if (entry) entry.runtime.clearSerial();
}

export function clearAllArduinoRuntimes(): void {
  runtimeRegistry.clear();
}
