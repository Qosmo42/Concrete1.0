import { describe, it, expect, beforeEach } from 'vitest';
import {
  ARDUINO_SKETCH_TEMPLATES,
  compileArduinoSketch,
  getDefaultArduinoSketch,
  ArduinoSketchRuntime,
  clearAllArduinoRuntimes,
  pushArduinoRuntimeSerialInput,
  makeComponentPinEndpoint,
  serializeVclab,
  parseVclab,
  type SketchDebugSnapshot,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

function wireConnect(
  from: { boardId: string; holeId: string },
  to: { boardId: string; holeId: string }
) {
  const s = useStudioStore.getState();
  s.startWireDraft(from);
  return useStudioStore.getState().commitWireDraft(to);
}

describe('Phase 7 Sandboxed Arduino C++ Sketch Engine, Live MNA & Serial Monitor', () => {
  beforeEach(() => {
    clearAllArduinoRuntimes();
    useStudioStore.getState().newProject();
  });

  it('compiles all 7 built-in starter templates and every default program sketch cleanly with zero errors', () => {
    expect(ARDUINO_SKETCH_TEMPLATES).toHaveLength(7);
    const ids = ARDUINO_SKETCH_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual([
      'blink-d13',
      'servo-sweep',
      'ultrasonic-lcd',
      'dht-oled',
      'pir-alarm',
      'pot-serial',
      'serial-cmd',
    ]);

    for (const tpl of ARDUINO_SKETCH_TEMPLATES) {
      const res = compileArduinoSketch(tpl.code);
      expect(res.ok, `Template ${tpl.id} failed compile: ${res.error?.messageEn}`).toBe(true);
      expect(res.program).toBeDefined();
      expect(tpl.titleFa.length).toBeGreaterThan(3);
      expect(tpl.titleEn.length).toBeGreaterThan(3);
    }

    const defaultPrograms = [
      'blink',
      'pwm-servo',
      'sensor-display',
      'motion-alarm',
      'ultrasonic-lcd',
      'soil-irrigation',
      'rfid-lock',
      'ultrasonic-alarm',
      'weather-lcd',
    ];
    for (const board of ['arduino-uno', 'esp32'] as const) {
      for (const prog of defaultPrograms) {
        const res = compileArduinoSketch(getDefaultArduinoSketch(prog, board));
        expect(res.ok, `Default sketch ${prog} (${board}) failed: ${res.error?.messageEn}`).toBe(true);
      }
    }
  });

  it('reports bilingual compile-time syntax errors with exact line numbers', () => {
    const missingSemi = [
      'void setup() {',
      '  pinMode(13, OUTPUT);',
      '}',
      'void loop() {',
      '  int x = 5',
      '  digitalWrite(13, HIGH);',
      '}',
    ].join('\n');

    const res1 = compileArduinoSketch(missingSemi);
    expect(res1.ok).toBe(false);
    expect(res1.error).toBeDefined();
    expect(res1.error!.line).toBeGreaterThanOrEqual(5);
    expect(res1.error!.line).toBeLessThanOrEqual(6);
    expect(res1.error!.messageEn.length).toBeGreaterThan(3);
    expect(res1.error!.messageFa.length).toBeGreaterThan(3);

    const unclosedBrace = [
      'void setup() {',
      '  pinMode(13, OUTPUT);',
      'void loop() {',
      '  digitalWrite(13, HIGH);',
      '}',
    ].join('\n');
    const res2 = compileArduinoSketch(unclosedBrace);
    expect(res2.ok).toBe(false);
    expect(res2.error).toBeDefined();
    expect(res2.error!.line).toBeGreaterThanOrEqual(3);
  });

  it('executes custom Blink C++ sketch through real MNA, blinking D13 red LED & logging Serial without duplicates', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;

    // Wire D13 -> 220Ω resistor -> Red LED -> GND1
    useStudioStore.getState().startPlacingDevice('res-220');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' });

    useStudioStore.getState().startPlacingDevice('led-red');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    const led = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D20' })!;

    wireConnect(makeComponentPinEndpoint(uno.id, 'D13'), { boardId: bb.id, holeId: 'A10' });
    wireConnect({ boardId: bb.id, holeId: 'A20' }, makeComponentPinEndpoint(uno.id, 'GND1'));

    const blinkSketch = ARDUINO_SKETCH_TEMPLATES.find((t) => t.id === 'blink-d13')!.code;
    const up = useStudioStore.getState().uploadArduinoSketch(uno.id, blinkSketch);
    expect(up.ok).toBe(true);
    expect(useStudioStore.getState().mcuCompileErrors[uno.id]).toBeNull();

    // Frame 1 (50ms): setup() + loop() runs -> D13 HIGH -> Red LED lights up & Serial prints once!
    useStudioStore.getState().stepSimulation(0.05);
    const s1 = useStudioStore.getState();
    expect(s1.simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.35);
    expect(Math.abs(s1.simResult.components[led.id]?.currentA ?? 0)).toBeGreaterThan(0.008);
    expect(s1.simResult.iotTelemetry?.[uno.id]?.sketchRunning).toBe(true);
    const logs1 = s1.mcuSerialLogs[uno.id] ?? [];
    expect(logs1.some((l) => l.includes('CIRCUITLOFT BLINK READY'))).toBe(true);
    expect(logs1.filter((l) => l.includes('LED ON'))).toHaveLength(1);

    // Advance past delay(500) -> D13 switches LOW -> Red LED turns OFF!
    for (let i = 0; i < 11; i++) {
      useStudioStore.getState().stepSimulation(0.05);
    }
    const s2 = useStudioStore.getState();
    expect(s2.simResult.components[led.id]?.ledBrightness ?? 0).toBeLessThan(0.02);
    const logs2 = s2.mcuSerialLogs[uno.id] ?? [];
    expect(logs2.filter((l) => l.includes('LED OFF'))).toHaveLength(1);

    // Advance past second delay(500) -> D13 toggles HIGH again!
    for (let i = 0; i < 11; i++) {
      useStudioStore.getState().stepSimulation(0.05);
    }
    const s3 = useStudioStore.getState();
    expect(s3.simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.35);
    expect((s3.mcuSerialLogs[uno.id] ?? []).filter((l) => l.includes('LED ON'))).toHaveLength(2);
  });

  it('drives SG90 Servo horn angle live from custom C++ Servo.attach(9) & Servo.write(135)', () => {
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const servo = store.placeBenchComponent('actuator-servo-sg90', 0.14, 0.05, 0)!;

    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(servo.id, 'VCC'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND1'), makeComponentPinEndpoint(servo.id, 'GND'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D9'), makeComponentPinEndpoint(servo.id, 'PWM'));

    const code = `
      #include <Servo.h>
      Servo arm;
      void setup() {
        arm.attach(9);
        arm.write(135);
      }
      void loop() {
        delay(100);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, code).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);

    const tel = useStudioStore.getState().simResult.iotTelemetry?.[servo.id];
    expect(tel?.powered).toBe(true);
    expect(tel?.servoAngleDeg).toBe(135);
    expect(tel?.rotationsRad?.Servo_Horn).toBeCloseTo(((135 - 90) * Math.PI) / 180, 3);
  });

  it('renders custom C++ lcd.print() onto LCD 16x4 and oled.print() onto OLED 0.96"', () => {
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const lcd = store.placeBenchComponent('lcd-16x4-green', 0.08, 0.08, 0)!;
    const oled = store.placeBenchComponent('oled-096-i2c', 0.18, -0.05, 0)!;

    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(lcd.id, 'VDD'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND1'), makeComponentPinEndpoint(lcd.id, 'VSS'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D12'), makeComponentPinEndpoint(lcd.id, 'RS'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D11'), makeComponentPinEndpoint(lcd.id, 'E'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D5'), makeComponentPinEndpoint(lcd.id, 'D4'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D4'), makeComponentPinEndpoint(lcd.id, 'D5'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D3'), makeComponentPinEndpoint(lcd.id, 'D6'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D2'), makeComponentPinEndpoint(lcd.id, 'D7'));
    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(oled.id, 'VCC'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND2'), makeComponentPinEndpoint(oled.id, 'GND'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'SDA'), makeComponentPinEndpoint(oled.id, 'SDA'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'SCL'), makeComponentPinEndpoint(oled.id, 'SCL'));

    const code = `
      void setup() {
        lcd.begin(16, 4);
        lcd.clear();
        lcd.setCursor(0, 0);
        lcd.print("HI CIRCUITLOFT");
        lcd.setCursor(0, 1);
        lcd.print("LINE TWO OK");
        oled.begin();
        oled.setHeader("MY OLED");
        oled.print(0, "TEMP 42C");
        oled.print(1, "C++ LIVE");
      }
      void loop() {
        delay(200);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, code).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);

    const iotTel = useStudioStore.getState().simResult.iotTelemetry;
    expect(iotTel?.[lcd.id]?.lcdLines?.[0]).toContain('HI CIRCUITLOFT');
    expect(iotTel?.[lcd.id]?.lcdLines?.[1]).toContain('LINE TWO OK');
    expect(iotTel?.[oled.id]?.oledData?.header).toBe('MY OLED');
    expect(iotTel?.[oled.id]?.oledData?.primaryText).toBe('TEMP 42C');
    expect(iotTel?.[oled.id]?.oledData?.footerText).toBe('C++ LIVE');
  });

  it('supports analogWrite PWM, analogRead + map(), digitalRead, helper functions & sensor helpers', () => {
    const code = `
      int scaleVal(int raw) {
        return map(raw, 0, 1023, 0, 100);
      }
      void setup() {
        pinMode(2, INPUT);
        pinMode(6, OUTPUT);
        Serial.begin(9600);
      }
      void loop() {
        int btn = digitalRead(2);
        int adc = analogRead(A0);
        int pct = scaleVal(adc);
        analogWrite(6, 128);
        float dist = readUltrasonicCm();
        Serial.print("BTN=");
        Serial.print(btn);
        Serial.print(" PCT=");
        Serial.print(pct);
        Serial.print(" DIST=");
        Serial.println(dist);
        delay(500);
      }
    `;
    const compiled = compileArduinoSketch(code);
    expect(compiled.ok).toBe(true);

    const rt = new ArduinoSketchRuntime(compiled.program!, 'arduino-uno');
    const out = rt.tick(0.05, {
      boardType: 'arduino-uno',
      pinVoltagesV: { D2: 4.9, A0: 2.5 },
      ultrasonicCm: 27.5,
      dhtTempC: 25,
      dhtHumidityPct: 50,
      soilMoisturePct: 40,
      rfidAuthorized: false,
      pirMotion: false,
    });

    expect(out.pins['D6']?.pwmDuty).toBeCloseTo(128 / 255, 2);
    expect(out.serialLines).toHaveLength(1);
    expect(out.serialLines[0]).toContain('BTN=1');
    expect(out.serialLines[0]).toContain('PCT=50');
    expect(out.serialLines[0]).toContain('DIST=27.5');
  });

  it('safely bounds infinite loops without freezing the browser thread', () => {
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const infiniteSketch = `
      int counter = 0;
      void setup() {
        pinMode(13, OUTPUT);
      }
      void loop() {
        while (true) {
          counter++;
        }
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, infiniteSketch).ok).toBe(true);

    const t0 = Date.now();
    useStudioStore.getState().stepSimulation(0.05);
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('handles openCodeEditor, stopArduinoSketch, clearMcuSerial, and .vclab sketchCode round-trip persistence', () => {
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;

    // Auto-selects placed MCU when opening Code IDE
    useStudioStore.getState().openCodeEditor();
    expect(useStudioStore.getState().codeEditorOpen).toBe(true);
    expect(useStudioStore.getState().codeEditorTargetId).toBe(uno.id);

    const customCode = `
      void setup() {
        pinMode(13, OUTPUT);
        Serial.begin(9600);
        Serial.println("PERSIST_OK");
      }
      void loop() {
        digitalWrite(13, HIGH);
        delay(250);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, customCode).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    expect((useStudioStore.getState().mcuSerialLogs[uno.id] ?? []).some((l) => l.includes('PERSIST_OK'))).toBe(true);

    // Clear serial clears both live monitor store AND simResult iotTelemetry (stays empty even if paused!)
    useStudioStore.getState().clearMcuSerial(uno.id);
    expect(useStudioStore.getState().mcuSerialLogs[uno.id]).toEqual([]);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.serialLines ?? []).toEqual([]);

    // Save .vclab while running, reset project, reload & verify sketchCode + execution survive!
    const project = useStudioStore.getState().exportVclabProject();
    const parsed = parseVclab(serializeVclab(project));
    expect(parsed.valid).toBe(true);

    useStudioStore.getState().stopArduinoSketch(uno.id);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchRunning).toBe(false);

    useStudioStore.getState().newProject();
    useStudioStore.getState().loadVclabProject(parsed.project!);
    useStudioStore.getState().stepSimulation(0.05);

    const reloadedUno = useStudioStore.getState().components.find((c) => c.catalogId === 'arduino-uno-r3')!;
    expect(reloadedUno.iotConfig?.program).toBe('custom-code');
    expect(reloadedUno.iotConfig?.sketchCode).toContain('PERSIST_OK');
    expect((useStudioStore.getState().mcuSerialLogs[reloadedUno.id] ?? []).some((l) => l.includes('PERSIST_OK'))).toBe(true);

    // Esc via cancelActiveDraft closes open code editor
    useStudioStore.getState().openCodeEditor(reloadedUno.id);
    expect(useStudioStore.getState().codeEditorOpen).toBe(true);
    useStudioStore.getState().cancelActiveDraft();
    expect(useStudioStore.getState().codeEditorOpen).toBe(false);
  });

  it('Phase 16 Arduino Runtime Fix: pre-loads matching alarm sketch on openCodeEditor, executes delay(50) buzzer & tone()/noTone()', () => {
    // 1. Open code editor on Lab #19 (ESP32 Ultrasonic Proximity Alarm) -> MUST pre-load ultrasonic-alarm C++ sketch (NOT Blink D13!)
    expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
    const esp = useStudioStore.getState().components.find((c) => c.catalogId === 'esp32-devkit-v1')!;
    const bz = useStudioStore.getState().components.find((c) => c.catalogId === 'actuator-buzzer-5v')!;

    useStudioStore.getState().openCodeEditor(esp.id);
    const loadedCode = String(
      useStudioStore.getState().components.find((c) => c.id === esp.id)?.iotConfig?.sketchCode ?? ''
    );
    expect(loadedCode).toContain('readUltrasonicCm');
    expect(loadedCode).toContain('buzzerPin');

    // User changes delay(150) to delay(50) and clicks Run -> buzzer MUST stay active & sound cleanly!
    const fastCode = loadedCode.replace('delay(150);', 'delay(50);');
    expect(useStudioStore.getState().uploadArduinoSketch(esp.id, fastCode).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[bz.id]?.buzzerActive).toBe(true);

    // 2. Test explicit delay(50) alternating buzzer toggle + tone(pin, freq) / noTone(pin) on Arduino Uno
    useStudioStore.getState().newProject();
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const buzzer = store.placeRigidComponent('actuator-buzzer-5v', bb.id, 'E20', 0)!;
    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), { boardId: bb.id, holeId: 'A19' });
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND1'), { boardId: bb.id, holeId: 'A21' });
    wireConnect(makeComponentPinEndpoint(uno.id, 'D8'), { boardId: bb.id, holeId: 'A20' });

    const toggle50Code = `
      void setup() { pinMode(8, OUTPUT); }
      void loop() {
        digitalWrite(8, HIGH);
        delay(50);
        digitalWrite(8, LOW);
        delay(50);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, toggle50Code).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(false);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(true);

    // 3. Test tone(8, 1760) & noTone(8)
    const toneCode = `
      void setup() { pinMode(8, OUTPUT); }
      void loop() {
        tone(8, 1760);
        delay(50);
        noTone(8);
        delay(50);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, toneCode).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(true);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerFreqHz).toBe(1760);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(false);

    // 4. Verify program-matched getDefaultArduinoSketch returns real sketches for every mode
    expect(getDefaultArduinoSketch('motion-alarm', 'arduino-uno')).toContain('buzzerPin');
    expect(getDefaultArduinoSketch('rfid-lock', 'arduino-uno')).toContain('rfidIsAuthorized');
    expect(getDefaultArduinoSketch('weather-lcd', 'arduino-uno')).toContain('dhtReadTemp');
    expect(getDefaultArduinoSketch('soil-irrigation', 'arduino-uno')).toContain('soilReadPercent');
  });

  // =========================================================================
  // Phase 41: Pro Arduino C++ Compiler, Sandboxed Runtime, Bidirectional Serial & IDE Store
  // =========================================================================

  it('Phase 41.1: allocates uninitialized arrays, pads partial initializers, and executes compound array ops & ++/--', () => {
    const code = `
      int buf[8];
      int padded[5] = { 10, 20 };
      int postVal = 0;
      int preVal = 0;
      int decVal = 0;

      void setup() {
        Serial.begin(9600);
        // Verify zero initialization on buf[0..7]
        int initSum = 0;
        for (int i = 0; i < 8; i++) {
          initSum += buf[i];
        }
        buf[0] = 10;
        buf[0] += 5;    // 15
        buf[1] = 20;
        buf[1] -= 6;    // 14
        buf[2] = 4;
        buf[2] *= 3;    // 12
        buf[3] = 40;
        buf[3] /= 5;    // 8
        buf[4] = 7;
        postVal = buf[4]++; // postVal=7, buf[4]=8
        preVal = ++buf[5];  // buf[5]=1, preVal=1
        buf[6] = 9;
        decVal = buf[6]--;  // decVal=9, buf[6]=8
        --buf[7];           // buf[7]=-1

        Serial.print("INIT=");
        Serial.print(initSum);
        Serial.print(" PAD=");
        Serial.print(padded[0]);
        Serial.print(",");
        Serial.print(padded[1]);
        Serial.print(",");
        Serial.print(padded[4]);
        Serial.print(" POST=");
        Serial.print(postVal);
        Serial.print(" PRE=");
        Serial.print(preVal);
        Serial.print(" DEC=");
        Serial.println(decVal);
      }

      void loop() {
        delay(500);
      }
    `;
    const compiled = compileArduinoSketch(code);
    expect(compiled.ok, compiled.error?.messageEn).toBe(true);

    const rt = new ArduinoSketchRuntime(compiled.program!, 'arduino-uno');
    const snap = rt.tick(0.05, {
      boardType: 'arduino-uno',
      pinVoltagesV: {},
      ultrasonicCm: 0,
      dhtTempC: 25,
      dhtHumidityPct: 50,
      soilMoisturePct: 50,
      rfidAuthorized: false,
      pirMotion: false,
    });

    expect(snap.serialLines[0]).toContain('INIT=0 PAD=10,20,0 POST=7 PRE=1 DEC=9');
    expect(snap.globals.buf).toBe('[15, 14, 12, 8, 8, 1, 8, -1]');
    expect(snap.globals.padded).toBe('[10, 20, 0, 0, 0]');
    expect(snap.globals.postVal).toBe(7);
    expect(snap.globals.preVal).toBe(1);
    expect(snap.globals.decVal).toBe(9);
  });

  it('Phase 41.2: executes switch/case/default (break & fall-through), static locals across loops, and named/anonymous enums', () => {
    const code = `
      enum State { IDLE, WARMUP = 5, ACTIVE, ERROR };
      enum { OFFSET_A = 10, OFFSET_B };
      State currentState = WARMUP;
      int fallSum = 0;
      int defaultHit = 0;
      int lastStatic = 0;

      int classify(int v) {
        int acc = 0;
        switch (v) {
          case 1:
            acc += 10;
          case 2:
            acc += 20;
            break;
          case 5:
            return 55;
          default:
            defaultHit++;
            acc = -1;
            break;
        }
        return acc;
      }

      void setup() {
        Serial.begin(9600);
        fallSum = classify(1) + classify(2) + classify(currentState) + classify(99);
        // classify(1) = 30 (fall-through 1->2), classify(2) = 20, classify(5) = 55, classify(99) = -1 -> 104
        Serial.print("ENUM=");
        Serial.print(IDLE);
        Serial.print(",");
        Serial.print(ACTIVE);
        Serial.print(",");
        Serial.print(OFFSET_B);
        Serial.print(" FALL=");
        Serial.println(fallSum);
      }

      void loop() {
        static int iterCount = 0;
        iterCount++;
        lastStatic = iterCount;
        Serial.print("ITER=");
        Serial.println(iterCount);
        delay(50);
      }
    `;
    const compiled = compileArduinoSketch(code);
    expect(compiled.ok, compiled.error?.messageEn).toBe(true);

    const rt = new ArduinoSketchRuntime(compiled.program!, 'arduino-uno');
    const io = {
      boardType: 'arduino-uno' as const,
      pinVoltagesV: {},
      ultrasonicCm: 0,
      dhtTempC: 25,
      dhtHumidityPct: 50,
      soilMoisturePct: 50,
      rfidAuthorized: false,
      pirMotion: false,
    };

    const s1 = rt.tick(0.05, io);
    expect(s1.serialLines[0]).toContain('ENUM=0,6,11 FALL=104');
    expect(s1.globals.currentState).toBe(5);
    expect(s1.globals.fallSum).toBe(104);
    expect(s1.globals.defaultHit).toBe(1);
    expect(s1.globals.lastStatic).toBe(1);
    // Enum constants themselves MUST be excluded from user globals watch
    expect('IDLE' in s1.globals).toBe(false);
    expect('WARMUP' in s1.globals).toBe(false);
    expect('OFFSET_A' in s1.globals).toBe(false);

    // Run 2 more loop iterations past delay(50) -> static iterCount persists: 2, 3!
    const s2 = rt.tick(0.05, io);
    expect(s2.globals.lastStatic).toBe(2);
    const s3 = rt.tick(0.05, io);
    expect(s3.globals.lastStatic).toBe(3);

    // reset() clears staticLocals back to initial value
    rt.reset();
    const sReset = rt.tick(0.05, io);
    expect(sReset.globals.lastStatic).toBe(1);
  });

  it('Phase 41.3: reports bilingual compile diagnostics with exact line numbers & Levenshtein suggestions for typos', () => {
    const fnTypo = [
      'void setup() {',
      '  pinMode(13, OUTPUT);',
      '}',
      'void loop() {',
      '  digtalWrite(13, HIGH);',
      '  delay(500);',
      '}',
    ].join('\n');
    const r1 = compileArduinoSketch(fnTypo);
    expect(r1.ok).toBe(false);
    expect(r1.error?.line).toBe(5);
    expect(r1.error?.messageEn).toContain('digtalWrite');
    expect(r1.error?.messageEn).toContain('digitalWrite');
    expect(r1.error?.messageFa).toContain('digitalWrite');

    const objTypo = [
      'void setup() {',
      '  Serail.println("hi");',
      '}',
      'void loop() {}',
    ].join('\n');
    const r2 = compileArduinoSketch(objTypo);
    expect(r2.ok).toBe(false);
    expect(r2.error?.line).toBe(2);
    expect(r2.error?.messageEn).toContain('Serail');
    expect(r2.error?.messageEn).toContain('Serial');
    expect(r2.error?.messageFa).toContain('Serial');

    const methodTypo = [
      'void setup() {',
      '  Serial.begin(9600);',
      '  Serial.prntln("hello");',
      '}',
      'void loop() {}',
    ].join('\n');
    const r3 = compileArduinoSketch(methodTypo);
    expect(r3.ok).toBe(false);
    expect(r3.error?.line).toBe(3);
    expect(r3.error?.messageEn).toContain('prntln');
    expect(r3.error?.messageEn).toContain('println');
    expect(r3.error?.messageFa).toContain('println');
  });

  it('Phase 41.4: supports bidirectional Serial RX APIs, LED_RX blink, formatted Serial.print (HEX/BIN/OCT/float), and serial-cmd template', () => {
    // 1. Formatted Serial.print/println + low-level RX APIs (available, peek, read, readStringUntil, parseInt, parseFloat, write)
    const rxCode = `
      void setup() {
        Serial.begin(9600);
        Serial.print("HEX=");
        Serial.print(255, HEX);
        Serial.print(" BIN=");
        Serial.print(10, BIN);
        Serial.print(" OCT=");
        Serial.print(64, OCT);
        Serial.print(" FLT=");
        Serial.println(3.14159, 2);
      }

      void loop() {
        if (Serial.available() > 0) {
          int pk = Serial.peek();
          int rd = Serial.read();
          String token = Serial.readStringUntil(',');
          int iv = Serial.parseInt();
          float fv = Serial.parseFloat();
          Serial.print("PK=");
          Serial.print(pk);
          Serial.print(" RD=");
          Serial.print(rd);
          Serial.print(" TOK=");
          Serial.print(token);
          Serial.print(" I=");
          Serial.print(iv);
          Serial.print(" F=");
          Serial.println(fv, 2);
        }
        delay(20);
      }
    `;
    const comp = compileArduinoSketch(rxCode);
    expect(comp.ok, comp.error?.messageEn).toBe(true);
    const rt = new ArduinoSketchRuntime(comp.program!, 'arduino-uno');
    const io = {
      boardType: 'arduino-uno' as const,
      pinVoltagesV: {},
      ultrasonicCm: 0,
      dhtTempC: 25,
      dhtHumidityPct: 50,
      soilMoisturePct: 50,
      rfidAuthorized: false,
      pirMotion: false,
    };

    const s0 = rt.tick(0.05, io);
    expect(s0.serialLines[0]).toMatch(/^\[\d{2}:\d{2}\.\d{3}\]/);
    expect(s0.serialLines[0]).toContain('HEX=FF BIN=1010 OCT=100 FLT=3.14');
    expect(s0.rxActive).toBe(false);

    // Push "!CMD,-42 12.75\n" -> peek='!'(33), read='!'(33), readStringUntil(',')="CMD", parseInt=-42, parseFloat=12.75
    rt.pushSerialInput('!CMD,-42 12.75\n');
    expect(rt.getSnapshot().serialRxBufferedBytes).toBe(15);
    const s1 = rt.tick(0.05, io);
    expect(s1.rxActive).toBe(true);
    expect(s1.serialLines[1]).toContain('PK=33 RD=33 TOK=CMD I=-42 F=12.75');

    // 2. End-to-end store test: serial-cmd template + sendMcuSerialInput + LED_RX activation + Servo & LED_BUILTIN
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const servo = store.placeBenchComponent('actuator-servo-sg90', 0.14, 0.05, 0)!;
    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(servo.id, 'VCC'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND1'), makeComponentPinEndpoint(servo.id, 'GND'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D9'), makeComponentPinEndpoint(servo.id, 'PWM'));

    const serialTpl = ARDUINO_SKETCH_TEMPLATES.find((t) => t.id === 'serial-cmd')!.code;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, serialTpl).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);

    // Send "  on\n" -> LED_RX lights up immediately!
    expect(useStudioStore.getState().sendMcuSerialInput(uno.id, '  on\n')).toBe(true);
    const unoTelAfterRx = useStudioStore.getState().simResult.iotTelemetry?.[uno.id];
    const rxLed = unoTelAfterRx?.leds.find((l) => l.nodeName === 'LED_RX');
    expect(rxLed?.on).toBe(true);

    // Advance past loop delay(400) so sketch reads and executes "ON"
    for (let i = 0; i < 9; i++) useStudioStore.getState().stepSimulation(0.05);
    expect(
      (useStudioStore.getState().mcuSerialLogs[uno.id] ?? []).some((l) => l.includes('OK: LED ON'))
    ).toBe(true);
    expect(
      useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.leds.find((l) => l.nodeName === 'LED_Builtin')?.on
    ).toBe(true);

    // Send "s135\n" -> Servo moves to 135°
    expect(pushArduinoRuntimeSerialInput(uno.id, 's135\n')).toBe(true);
    for (let i = 0; i < 9; i++) useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[servo.id]?.servoAngleDeg).toBe(135);
    expect(
      (useStudioStore.getState().mcuSerialLogs[uno.id] ?? []).some((l) => l.includes('OK: SERVO=135'))
    ).toBe(true);

    // Send "STATUS\n" -> reports LED:1 Angle:135 WITHOUT matching startsWith("S") and clobbering servo to 0°!
    expect(useStudioStore.getState().sendMcuSerialInput(uno.id, 'STATUS\n')).toBe(true);
    for (let i = 0; i < 9; i++) useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[servo.id]?.servoAngleDeg).toBe(135);
    expect(
      (useStudioStore.getState().mcuSerialLogs[uno.id] ?? []).some((l) => l.includes('LED:1 Angle:135'))
    ).toBe(true);
  });

  it('Phase 41.5: supports pulseIn on HC-SR04, deterministic random/randomSeed, bitwise helpers, shiftOut, standard constructors & String methods', () => {
    const code = `
      #include <LiquidCrystal.h>
      #include <LiquidCrystal_I2C.h>
      #include <Adafruit_SSD1306.h>
      #include <DHT.h>

      LiquidCrystal myLcd(12, 11, 5, 4, 3, 2);
      LiquidCrystal_I2C auxLcd(0x27, 16, 4);
      Adafruit_SSD1306 screen(128, 64, &Wire, -1);
      DHT sensor(4, DHT22);

      int bits = 0;
      long dur = 0;
      long timedOut = 999;
      int r1 = 0;
      int r2 = 0;

      void setup() {
        pinMode(9, OUTPUT);
        pinMode(10, INPUT);
        pinMode(6, OUTPUT);
        pinMode(7, OUTPUT);
        Serial.begin(9600);
        myLcd.begin(16, 4);
        myLcd.setCursor(0, 0);
        myLcd.print("CTOR LCD OK");
        auxLcd.init();
        auxLcd.backlight();
        screen.begin(SSD1306_SWITCHCAPVCC, 0x3C);
        screen.clearDisplay();
        screen.println("CTOR OLED OK");
        screen.display();
        sensor.begin();

        // pulseIn wired to HC-SR04
        digitalWrite(9, HIGH);
        dur = pulseIn(10, HIGH);
        timedOut = pulseIn(10, HIGH, 500);

        // Deterministic PRNG
        randomSeed(42);
        r1 = random(100);
        r2 = random(50, 60);

        // Bitwise in-place helpers
        bitSet(bits, 3);       // 8
        bitWrite(bits, 1, 1);  // 10
        bitWrite(bits, 0, 1);  // 11
        bitClear(bits, 1);     // 9
        int b3 = bitRead(bits, 3);
        int b1 = bitRead(bits, 1);

        // shiftOut
        shiftOut(6, 7, MSBFIRST, 0b10101011);

        // String methods (in-place + chained)
        String raw = "  VoltCraft:42.5  ";
        raw.trim();
        int len = raw.length();
        int colon = raw.indexOf(":");
        String numPart = raw.substring(colon + 1);
        int asInt = numPart.toInt();
        float asFloat = numPart.toFloat();
        String up = raw.toUpperCase();
        String low = String("HELLO").toLowerCase();
        int eq = low.equals("hello");
        int sw = up.startsWith("VOLT");
        int ew = up.endsWith("42.5");
        String ch0 = low.charAt(0);

        Serial.print("DHT=");
        Serial.print(sensor.readTemperature(), 1);
        Serial.print("/");
        Serial.print(sensor.readHumidity(), 0);
        Serial.print(" BIT=");
        Serial.print(bits);
        Serial.print(",");
        Serial.print(b3);
        Serial.print(",");
        Serial.print(b1);
        Serial.print(" STR=");
        Serial.print(len);
        Serial.print(",");
        Serial.print(colon);
        Serial.print(",");
        Serial.print(asInt);
        Serial.print(",");
        Serial.print(asFloat, 1);
        Serial.print(",");
        Serial.print(eq);
        Serial.print(sw);
        Serial.print(ew);
        Serial.print(",");
        Serial.println(ch0);
      }

      void loop() {
        delay(500);
      }
    `;

    const compiled = compileArduinoSketch(code);
    expect(compiled.ok, compiled.error?.messageEn).toBe(true);

    const io = {
      boardType: 'arduino-uno' as const,
      pinVoltagesV: {},
      ultrasonicCm: 30.0,
      ultrasonicEchoPin: 'D10',
      dhtTempC: 26.4,
      dhtHumidityPct: 55,
      soilMoisturePct: 40,
      rfidAuthorized: false,
      pirMotion: false,
    };

    const rtA = new ArduinoSketchRuntime(compiled.program!, 'arduino-uno');
    const snapA = rtA.tick(0.05, io);

    // pulseIn check: duration / 58.2 ≈ 30.0 cm, and timeout 500 µs -> 0
    expect(Number(snapA.globals.dur) / 58.2).toBeCloseTo(30.0, 1);
    expect(snapA.globals.timedOut).toBe(0);
    expect(snapA.usedPins).toContain('D10');
    expect(snapA.usedPins).toContain('D6');
    expect(snapA.usedPins).toContain('D7');

    // Custom constructor instances drive LCD & OLED cleanly
    expect(snapA.lcdLines?.[0]).toContain('CTOR LCD OK');
    expect(snapA.oledData?.primaryText).toBe('CTOR OLED OK');

    // Bitwise, DHT, and String method checks
    expect(snapA.globals.bits).toBe(9);
    expect(snapA.serialLines[0]).toContain('DHT=26.4/55 BIT=9,1,0 STR=14,9,42,42.5,111,h');

    // Deterministic PRNG produces identical values across fresh runtimes with same seed
    const rtB = new ArduinoSketchRuntime(compiled.program!, 'arduino-uno');
    const snapB = rtB.tick(0.05, io);
    expect(snapA.globals.r1).toBe(snapB.globals.r1);
    expect(snapA.globals.r2).toBe(snapB.globals.r2);
    expect(Number(snapA.globals.r1)).toBeGreaterThanOrEqual(0);
    expect(Number(snapA.globals.r1)).toBeLessThan(100);
    expect(Number(snapA.globals.r2)).toBeGreaterThanOrEqual(50);
    expect(Number(snapA.globals.r2)).toBeLessThan(60);

    // Live 3D HC-SR04 workbench integration with pulseIn + ultrasonicEchoPin
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.18, 0.05, 0)!;
    const sonar = store.placeBenchComponent('sensor-hcsr04', 0.0, 0.05, 0)!;
    store.addSceneObject('obj-cube', { x: 0.0, z: 0.30 }); // Directly in front of HC-SR04 (+Z beam)
    wireConnect(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(sonar.id, 'VCC'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'GND1'), makeComponentPinEndpoint(sonar.id, 'GND'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D9'), makeComponentPinEndpoint(sonar.id, 'TRIG'));
    wireConnect(makeComponentPinEndpoint(uno.id, 'D10'), makeComponentPinEndpoint(sonar.id, 'ECHO'));

    const sonarPulseSketch = `
      float measuredCm = 0;
      void setup() {
        pinMode(9, OUTPUT);
        pinMode(10, INPUT);
      }
      void loop() {
        digitalWrite(9, HIGH);
        long us = pulseIn(10, HIGH);
        measuredCm = us / 58.2;
        delay(50);
      }
    `;
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, sonarPulseSketch).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    useStudioStore.getState().stepSimulation(0.05);
    const sonarDist = useStudioStore.getState().simResult.iotTelemetry?.[sonar.id]?.distanceCm;
    const dbg = useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchDebug;
    expect(typeof sonarDist).toBe('number');
    expect(sonarDist!).toBeGreaterThan(5);
    expect(Number(dbg?.globals.measuredCm)).toBeCloseTo(sonarDist!, 0);
  });

  it('Phase 41.6: emits live SketchDebugSnapshot (globals, usedPins, currentLine, virtualTimeMs, ADC), preserves mcuDraftCode, verifies without reset & resets cleanly', () => {
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;

    const watchSketch = [
      'int ticks = 0;',
      'int lastAdc = 0;',
      'void setup() {',
      '  pinMode(13, OUTPUT);',
      '  Serial.begin(9600);',
      '}',
      'void loop() {',
      '  ticks++;',
      '  lastAdc = analogRead(A0);',
      '  digitalWrite(13, HIGH);',
      '  delay(50);',
      '}',
    ].join('\n');

    useStudioStore.getState().openCodeEditor(uno.id);
    expect(useStudioStore.getState().uploadArduinoSketch(uno.id, watchSketch).ok).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);

    const dbg1: SketchDebugSnapshot | undefined =
      useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchDebug;
    expect(dbg1).toBeDefined();
    expect(dbg1!.globals.ticks).toBe(1);
    expect('HIGH' in dbg1!.globals).toBe(false);
    expect(dbg1!.usedPins).toEqual(['A0', 'D13']);
    expect(dbg1!.currentLine).toBe(11);
    expect(dbg1!.virtualTimeMs).toBeGreaterThanOrEqual(50);
    expect(dbg1!.serialRxBufferedBytes).toBe(0);
    expect(dbg1!.pins['A0']?.adcValue).toBeDefined();

    // Draft code survives closeCodeEditor() / openCodeEditor()
    const unsavedDraft = '// unsaved edit\n' + watchSketch;
    useStudioStore.getState().setMcuDraftCode(uno.id, unsavedDraft);
    useStudioStore.getState().closeCodeEditor();
    useStudioStore.getState().openCodeEditor(uno.id);
    expect(useStudioStore.getState().mcuDraftCode[uno.id]).toBe(unsavedDraft);

    // verifyArduinoSketch checks code & sets mcuCompileErrors WITHOUT stopping or resetting running MCU!
    const badVerify = useStudioStore.getState().verifyArduinoSketch(uno.id, 'void setup() { digtalWrite(13, HIGH); } void loop() {}');
    expect(badVerify.ok).toBe(false);
    expect(useStudioStore.getState().mcuCompileErrors[uno.id]?.messageEn).toContain('digitalWrite');
    // Step simulation: original running sketch keeps ticking (ticks becomes 2, NOT reset to 1!)
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchDebug?.globals.ticks).toBe(2);

    const goodVerify = useStudioStore.getState().verifyArduinoSketch(uno.id, watchSketch);
    expect(goodVerify.ok).toBe(true);
    expect(useStudioStore.getState().mcuCompileErrors[uno.id]).toBeNull();
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchDebug?.globals.ticks).toBe(3);

    // resetMcuSketch increments sketchUploadNonce, sets resetAtMs, and reboots runtime back to ticks = 1!
    const nonceBefore = Number(
      useStudioStore.getState().components.find((c) => c.id === uno.id)?.iotConfig?.sketchUploadNonce ?? 0
    );
    useStudioStore.getState().resetMcuSketch(uno.id);
    const cfgAfter = useStudioStore.getState().components.find((c) => c.id === uno.id)?.iotConfig;
    expect(Number(cfgAfter?.sketchUploadNonce ?? 0)).toBe(nonceBefore + 1);
    expect(Number(cfgAfter?.resetAtMs ?? 0)).toBeGreaterThan(0);

    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[uno.id]?.sketchDebug?.globals.ticks).toBe(1);

    // removeComponent cleans up mcuDraftCode entry
    useStudioStore.getState().removeComponent(uno.id);
    expect(useStudioStore.getState().mcuDraftCode[uno.id]).toBeUndefined();

    // startLab clears mcuDraftCode cleanly
    const uno2 = useStudioStore.getState().placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    useStudioStore.getState().setMcuDraftCode(uno2.id, '// lab draft');
    expect(useStudioStore.getState().mcuDraftCode[uno2.id]).toBe('// lab draft');
    useStudioStore.getState().startLab('lab-01-ohms-law');
    expect(useStudioStore.getState().mcuDraftCode).toEqual({});
  });
});
