/**
 * CircuitLoft — Phase 5 Behavioral & Electrical Simulation Logic for ALL 12 Embedded & IoT Modules
 *
 * Includes all 12 core classes + live CanvasTexture renderers (`renderLcd16x4Canvas`, `renderOled096Canvas`)
 * + workbench MNA co-simulation evaluator (`evaluateWorkbenchIotModules`).
 */

import type {
  BurnReason,
  IotLedVisualState,
  IotTelemetryState,
  McuPowerSource,
  SketchDebugSnapshot,
  SketchPinDebugState,
} from '../contracts';
import type { NetMembership } from '../netlist';
import type { BenchModule, IotConfigMap, PlacedComponent, PlacedSceneObject } from '../types';
import {
  getDefaultArduinoSketch,
  getOrCreateArduinoRuntime,
  resetArduinoRuntime,
  type SketchTickOutput,
} from './arduinoSketchEngine';
import { raycastUltrasonicToSceneObjects } from './sceneRaycast';
export {
  renderLcd16x4Canvas,
  renderOled096Canvas,
  type LcdRenderData,
  type OledRenderData,
} from './pixelDisplayEngine';

// ---------------------------------------------------------------------------
// Shared Co-Simulation Pin Voltage & Driver Interface
// ---------------------------------------------------------------------------

export type PinMode = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';

export interface PinDriveOutput {
  /** Driven Thevenin voltage (V) or undefined when High-Z input */
  driveVoltageV?: number;
  /** Output source impedance (Ohms): ~25Ω CMOS push-pull, 30kΩ pull-up, 1e8Ω High-Z */
  impedanceOhms: number;
  /** Optional PWM duty cycle (0..1) and frequency for oscilloscope transient rendering */
  pwmDuty?: number;
  pwmFreqHz?: number;
  /** Optional peak HIGH voltage for PWM/digital square wave transient rendering */
  pwmHighV?: number;
}

export type LedVisualState = IotLedVisualState;

export interface ModuleTickResult {
  pinDrives: Record<string, PinDriveOutput>;
  leds: LedVisualState[];
  rotationsRad?: Record<string, number>;
  faults: string[];
  audio?: { active: boolean; frequencyHz: number; gain: number };
}

export type McuProgramMode =
  | 'blink'
  | 'pwm-servo'
  | 'sensor-display'
  | 'motion-alarm'
  | 'ultrasonic-lcd'
  | 'soil-irrigation'
  | 'rfid-lock'
  | 'ultrasonic-alarm'
  | 'weather-lcd'
  | 'custom-code'
  | 'manual';

// ---------------------------------------------------------------------------
// 1. Arduino Uno R3 (ATmega328P — 5V CMOS, 20 GPIOs, 6 PWM, 6×10-bit ADC)
// ---------------------------------------------------------------------------

export type ArduinoSketchId =
  | 'blink'
  | 'pwm_fade'
  | 'dht_lcd_monitor'
  | 'rfid_access_gate'
  | 'soil_auto_pump'
  | 'custom';

export interface ArduinoSketchAPI {
  pinMode(pin: string, mode: PinMode): void;
  digitalWrite(pin: string, high: boolean | 0 | 1): void;
  digitalRead(pin: string): 0 | 1;
  analogWrite(pin: string, value0To255: number): void;
  analogRead(analogPin: string): number;
  millis(): number;
  serialPrint(line: string): void;
}

const UNO_PWM_PINS = new Set(['D3', 'D5', 'D6', 'D9', 'D10', 'D11']);
const UNO_ALL_GPIOS = [
  'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
  'A0', 'A1', 'A2', 'A3', 'A4', 'A5',
];

export class ArduinoUnoSimulator {
  public powered = true;
  public sketchId: ArduinoSketchId = 'blink';
  public elapsedMs = 0;
  public serialLog: string[] = [];
  public customLoop: ((api: ArduinoSketchAPI, dtS: number) => void) | null = null;

  private modes: Record<string, PinMode> = {};
  private outDigital: Record<string, boolean> = {};
  private outPwm: Record<string, number | null> = {};
  private lastPinVoltages: Record<string, number> = {};
  private txBlinkTimer = 0;
  private rxBlinkTimer = 0;

  constructor(initialSketch: ArduinoSketchId = 'blink') {
    this.sketchId = initialSketch;
    this.reset();
  }

  public reset(): void {
    this.elapsedMs = 0;
    this.modes = {};
    this.outDigital = {};
    this.outPwm = {};
    for (const p of UNO_ALL_GPIOS) {
      this.modes[p] = 'INPUT';
      this.outDigital[p] = false;
      this.outPwm[p] = null;
    }
    this.modes['D13'] = 'OUTPUT';
    this.txBlinkTimer = 0.15;
    this.rxBlinkTimer = 0.1;
  }

  public getApi(): ArduinoSketchAPI {
    return {
      pinMode: (pin, mode) => {
        if (pin in this.modes) this.modes[pin] = mode;
      },
      digitalWrite: (pin, high) => {
        if (pin in this.outDigital) {
          this.outPwm[pin] = null;
          this.outDigital[pin] = Boolean(high);
        }
      },
      digitalRead: (pin) => ((this.lastPinVoltages[pin] ?? 0) >= 2.2 ? 1 : 0),
      analogWrite: (pin, val) => {
        if (UNO_PWM_PINS.has(pin)) {
          this.modes[pin] = 'OUTPUT';
          this.outPwm[pin] = Math.max(0, Math.min(255, Math.round(val)));
        }
      },
      analogRead: (pin) => {
        const v = Math.max(0, Math.min(5.0, this.lastPinVoltages[pin] ?? 0));
        return Math.round((v / 5.0) * 1023);
      },
      millis: () => Math.floor(this.elapsedMs),
      serialPrint: (line) => {
        this.serialLog.push(line);
        if (this.serialLog.length > 50) this.serialLog.shift();
        this.txBlinkTimer = 0.12;
      },
    };
  }

  public step(dtS: number, pinVoltagesV: Record<string, number>, usbConnected = true): ModuleTickResult {
    this.lastPinVoltages = pinVoltagesV;
    const faults: string[] = [];

    const vin = pinVoltagesV['VIN'] ?? 0;
    const v5In = pinVoltagesV['5V'] ?? 0;
    this.powered = usbConnected || vin >= 6.5 || v5In >= 4.2;
    if (vin > 16.0) faults.push('UNO_VIN_OVERVOLTAGE (>16V)');

    const rstV = pinVoltagesV['RESET'];
    if (this.powered && rstV !== undefined && rstV < 1.0) {
      this.reset();
    }

    const pinDrives: Record<string, PinDriveOutput> = {
      GND1: { driveVoltageV: 0, impedanceOhms: 0.02 },
      GND2: { driveVoltageV: 0, impedanceOhms: 0.02 },
      GND_DIG: { driveVoltageV: 0, impedanceOhms: 0.02 },
    };

    if (!this.powered) {
      return {
        pinDrives,
        leds: [
          { nodeName: 'LED_Power', on: false, brightness: 0, colorHex: '#22c55e' },
          { nodeName: 'LED_Builtin', on: false, brightness: 0, colorHex: '#f59e0b' },
          { nodeName: 'LED_TX', on: false, brightness: 0, colorHex: '#f59e0b' },
          { nodeName: 'LED_RX', on: false, brightness: 0, colorHex: '#f59e0b' },
        ],
        faults,
      };
    }

    this.elapsedMs += dtS * 1000;
    this.txBlinkTimer = Math.max(0, this.txBlinkTimer - dtS);
    this.rxBlinkTimer = Math.max(0, this.rxBlinkTimer - dtS);

    pinDrives['5V'] = { driveVoltageV: 5.0, impedanceOhms: 0.15 };
    pinDrives['IOREF'] = { driveVoltageV: 5.0, impedanceOhms: 0.25 };
    pinDrives['3V3'] = { driveVoltageV: 3.3, impedanceOhms: 0.4 };

    const api = this.getApi();
    if (this.sketchId === 'blink') {
      api.pinMode('D13', 'OUTPUT');
      api.digitalWrite('D13', Math.floor(this.elapsedMs / 500) % 2 === 0);
    } else if (this.sketchId === 'pwm_fade') {
      const duty = Math.round((Math.sin(this.elapsedMs * 0.003) * 0.5 + 0.5) * 255);
      api.analogWrite('D9', duty);
      api.pinMode('D13', 'OUTPUT');
      api.digitalWrite('D13', duty > 128);
    } else if (this.sketchId === 'soil_auto_pump') {
      api.pinMode('D7', 'OUTPUT');
      api.pinMode('D13', 'OUTPUT');
      const dry = api.analogRead('A0') > 600;
      api.digitalWrite('D7', dry);
      api.digitalWrite('D13', dry);
    } else if (this.sketchId === 'rfid_access_gate') {
      api.pinMode('D2', 'INPUT_PULLUP');
      api.pinMode('D8', 'OUTPUT');
      const cardPresent = api.digitalRead('D2') === 0;
      api.analogWrite('D9', cardPresent ? 190 : 64);
      api.digitalWrite('D8', cardPresent);
      api.digitalWrite('D13', cardPresent);
    } else if (this.sketchId === 'custom' && this.customLoop) {
      this.customLoop(api, dtS);
    }

    for (const p of UNO_ALL_GPIOS) {
      const vExt = pinVoltagesV[p] ?? 0;
      if (vExt > 5.6) faults.push(`UNO_${p}_OVERVOLTAGE (${vExt.toFixed(1)}V > 5.5V)`);

      const mode = this.modes[p];
      if (mode === 'OUTPUT') {
        const pwm = this.outPwm[p];
        if (pwm !== null && pwm !== undefined) {
          const duty = pwm / 255;
          pinDrives[p] = {
            driveVoltageV: 5.0 * duty,
            impedanceOhms: 25.0,
            pwmDuty: duty,
            pwmFreqHz: p === 'D5' || p === 'D6' ? 980 : 490,
            pwmHighV: 5.0,
          };
        } else {
          pinDrives[p] = {
            driveVoltageV: this.outDigital[p] ? 5.0 : 0.0,
            impedanceOhms: 25.0,
          };
        }
      } else if (mode === 'INPUT_PULLUP') {
        pinDrives[p] = { driveVoltageV: 5.0, impedanceOhms: 35_000 };
      } else {
        pinDrives[p] = { impedanceOhms: 1e8 };
      }
    }

    const d13On = this.modes['D13'] === 'OUTPUT' && Boolean(this.outDigital['D13']);
    return {
      pinDrives,
      leds: [
        { nodeName: 'LED_Power', on: true, brightness: 1.0, colorHex: '#22c55e' },
        { nodeName: 'LED_Builtin', on: d13On, brightness: d13On ? 1.0 : 0.0, colorHex: '#f59e0b' },
        { nodeName: 'LED_TX', on: this.txBlinkTimer > 0, brightness: this.txBlinkTimer > 0 ? 1.0 : 0, colorHex: '#f59e0b' },
        { nodeName: 'LED_RX', on: this.rxBlinkTimer > 0, brightness: this.rxBlinkTimer > 0 ? 1.0 : 0, colorHex: '#f59e0b' },
      ],
      faults,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. ESP32 DevKit V1 (30-Pin 3.3V Dual-Core Wi-Fi + BLE MCU)
// ---------------------------------------------------------------------------

export type Esp32SketchId = 'blink_io2' | 'iot_sensor_hub' | 'pir_alarm' | 'custom';

export interface Esp32SketchAPI {
  pinMode(pin: string, mode: PinMode): void;
  digitalWrite(pin: string, high: boolean | 0 | 1): void;
  digitalRead(pin: string): 0 | 1;
  ledcWrite(pin: string, duty0To255: number, freqHz?: number): void;
  dacWrite(pin: 'D25' | 'D26', val0To255: number): void;
  analogRead12(pin: string): number;
  millis(): number;
}

const ESP32_INPUT_ONLY = new Set(['VP', 'VN', 'D34', 'D35']);
const ESP32_GPIOS = [
  'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13',
  'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23',
];

export class Esp32DevKitSimulator {
  public powered = true;
  public wifiConnected = true;
  public wifiSsid = 'CircuitLoft-Lab-2.4G';
  public ipAddress = '192.168.1.42';
  public sketchId: Esp32SketchId = 'blink_io2';
  public elapsedMs = 0;
  public customLoop: ((api: Esp32SketchAPI, dtS: number) => void) | null = null;

  private modes: Record<string, PinMode> = {};
  private outDigital: Record<string, boolean> = {};
  private outPwm: Record<string, { duty: number; freq: number } | null> = {};
  private outDac: Record<string, number | null> = { D25: null, D26: null };
  private lastVoltages: Record<string, number> = {};

  constructor(initialSketch: Esp32SketchId = 'blink_io2') {
    this.sketchId = initialSketch;
    this.reset();
  }

  public reset(): void {
    this.elapsedMs = 0;
    for (const p of ESP32_GPIOS) {
      this.modes[p] = 'INPUT';
      this.outDigital[p] = false;
      this.outPwm[p] = null;
    }
    this.outDac = { D25: null, D26: null };
    this.modes['D2'] = 'OUTPUT';
  }

  public getApi(): Esp32SketchAPI {
    return {
      pinMode: (pin, mode) => {
        if (pin in this.modes) {
          this.modes[pin] = ESP32_INPUT_ONLY.has(pin) ? 'INPUT' : mode;
        }
      },
      digitalWrite: (pin, high) => {
        if (pin in this.outDigital && !ESP32_INPUT_ONLY.has(pin)) {
          this.outPwm[pin] = null;
          this.outDac[pin] = null;
          this.outDigital[pin] = Boolean(high);
        }
      },
      digitalRead: (pin) => ((this.lastVoltages[pin] ?? 0) >= 1.65 ? 1 : 0),
      ledcWrite: (pin, duty0To255, freqHz = 5000) => {
        if (pin in this.modes && !ESP32_INPUT_ONLY.has(pin)) {
          this.modes[pin] = 'OUTPUT';
          this.outDac[pin] = null;
          this.outPwm[pin] = { duty: Math.max(0, Math.min(255, duty0To255)) / 255, freq: freqHz };
        }
      },
      dacWrite: (pin, val0To255) => {
        this.modes[pin] = 'OUTPUT';
        this.outPwm[pin] = null;
        this.outDac[pin] = (Math.max(0, Math.min(255, val0To255)) / 255) * 3.3;
      },
      analogRead12: (pin) => {
        const v = Math.max(0, Math.min(3.3, this.lastVoltages[pin] ?? 0));
        return Math.round((v / 3.3) * 4095);
      },
      millis: () => Math.floor(this.elapsedMs),
    };
  }

  public step(dtS: number, pinVoltagesV: Record<string, number>, usbConnected = true): ModuleTickResult {
    this.lastVoltages = pinVoltagesV;
    const faults: string[] = [];

    const vin = pinVoltagesV['VIN'] ?? 0;
    const v33 = pinVoltagesV['3V3'] ?? 0;
    this.powered = usbConnected || vin >= 4.5 || v33 >= 2.9;

    const enV = pinVoltagesV['EN'];
    if (this.powered && enV !== undefined && enV < 0.8) {
      this.reset();
    }

    const pinDrives: Record<string, PinDriveOutput> = {
      GND_T: { driveVoltageV: 0, impedanceOhms: 0.02 },
      GND_B: { driveVoltageV: 0, impedanceOhms: 0.02 },
    };

    if (!this.powered) {
      return {
        pinDrives,
        leds: [
          { nodeName: 'LED_Power', on: false, brightness: 0, colorHex: '#ef4444' },
          { nodeName: 'LED_Builtin', on: false, brightness: 0, colorHex: '#3b82f6' },
        ],
        faults,
      };
    }

    this.elapsedMs += dtS * 1000;
    pinDrives['3V3'] = { driveVoltageV: 3.3, impedanceOhms: 0.2 };
    if (usbConnected) pinDrives['VIN'] = { driveVoltageV: 5.0, impedanceOhms: 0.3 };

    const api = this.getApi();
    if (this.sketchId === 'blink_io2') {
      api.pinMode('D2', 'OUTPUT');
      api.digitalWrite('D2', Math.floor(this.elapsedMs / 400) % 2 === 0);
    } else if (this.sketchId === 'iot_sensor_hub') {
      const dacVal = Math.round((Math.sin(this.elapsedMs * 0.015) * 0.5 + 0.5) * 255);
      api.dacWrite('D25', dacVal);
      api.pinMode('D2', 'OUTPUT');
      api.digitalWrite('D2', Math.floor(this.elapsedMs / 800) % 2 === 0);
    } else if (this.sketchId === 'pir_alarm') {
      api.pinMode('D13', 'INPUT');
      api.pinMode('D4', 'OUTPUT');
      api.pinMode('D2', 'OUTPUT');
      const motion = api.digitalRead('D13') === 1;
      api.digitalWrite('D4', motion);
      api.digitalWrite('D2', motion);
    } else if (this.sketchId === 'custom' && this.customLoop) {
      this.customLoop(api, dtS);
    }

    for (const p of ESP32_GPIOS) {
      const vExt = pinVoltagesV[p] ?? 0;
      if (vExt > 3.7) faults.push(`ESP32_${p}_OVERVOLTAGE (${vExt.toFixed(1)}V > 3.6V MAX!)`);
      const mode = this.modes[p];
      if (mode === 'OUTPUT') {
        if (this.outDac[p] !== null && this.outDac[p] !== undefined) {
          pinDrives[p] = { driveVoltageV: this.outDac[p]!, impedanceOhms: 150.0 };
        } else if (this.outPwm[p]) {
          const pwm = this.outPwm[p]!;
          pinDrives[p] = {
            driveVoltageV: 3.3 * pwm.duty,
            impedanceOhms: 28.0,
            pwmDuty: pwm.duty,
            pwmFreqHz: pwm.freq,
            pwmHighV: 3.3,
          };
        } else {
          pinDrives[p] = { driveVoltageV: this.outDigital[p] ? 3.3 : 0.0, impedanceOhms: 28.0 };
        }
      } else if (mode === 'INPUT_PULLUP' && !ESP32_INPUT_ONLY.has(p)) {
        pinDrives[p] = { driveVoltageV: 3.3, impedanceOhms: 45_000 };
      } else {
        pinDrives[p] = { impedanceOhms: 1e8 };
      }
    }

    const io2On = this.modes['D2'] === 'OUTPUT' && Boolean(this.outDigital['D2']);
    return {
      pinDrives,
      leds: [
        { nodeName: 'LED_Power', on: true, brightness: 1.0, colorHex: '#ef4444' },
        { nodeName: 'LED_Builtin', on: io2On, brightness: io2On ? 1.0 : 0.0, colorHex: '#3b82f6' },
      ],
      faults,
    };
  }
}

// ---------------------------------------------------------------------------
// 3–12. Peripheral Sensors, Displays & Actuators Models
// ---------------------------------------------------------------------------

export class RfidRc522Model {
  public presentUid: string | null = null;
  public authorizedUids: string[] = ['A4:7F:12:9C', '04:E1:5B:22'];

  public presentTag(uid = 'A4:7F:12:9C'): void {
    this.presentUid = uid.toUpperCase();
  }
  public removeTag(): void {
    this.presentUid = null;
  }
  public isAuthorized(): boolean {
    return this.presentUid !== null && this.authorizedUids.includes(this.presentUid);
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['3V3'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const faults: string[] = [];
    if (vcc > 3.7) faults.push(`RC522_OVERVOLTAGE (${vcc.toFixed(1)}V > 3.6V — use 3.3V only!)`);
    const powered = vcc >= 2.5 && vcc <= 3.7;
    const rstLow = (pinVoltagesV['RST'] ?? 3.3) < 0.8;
    const active = powered && !rstLow;
    const tagDetected = active && this.presentUid !== null;

    return {
      pinDrives: {
        IRQ: active ? { driveVoltageV: tagDetected ? 0.0 : 3.3, impedanceOhms: 1000 } : { impedanceOhms: 1e8 },
        MISO: active ? { driveVoltageV: tagDetected ? 3.3 : 0.0, impedanceOhms: 100 } : { impedanceOhms: 1e8 },
      },
      leds: [{ nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' }],
      faults,
    };
  }
}

export class Dht22Model {
  public humidityPct = 48.0;
  public temperatureC = 24.5;

  public encode40BitFrame(): [number, number, number, number, number] {
    const rhRaw = Math.max(0, Math.min(1000, Math.round(this.humidityPct * 10)));
    const neg = this.temperatureC < 0;
    const tMag = Math.max(0, Math.min(800, Math.round(Math.abs(this.temperatureC) * 10)));
    const tRaw = neg ? 0x8000 | tMag : tMag;
    const b0 = (rhRaw >> 8) & 0xff;
    const b1 = rhRaw & 0xff;
    const b2 = (tRaw >> 8) & 0xff;
    const b3 = tRaw & 0xff;
    const chk = (b0 + b1 + b2 + b3) & 0xff;
    return [b0, b1, b2, b3, chk];
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const faults: string[] = [];
    if (vcc > 5.6) faults.push(`DHT22_OVERVOLTAGE (${vcc.toFixed(1)}V > 5.5V)`);
    const powered = vcc >= 3.0 && vcc <= 5.6;
    return {
      pinDrives: {
        DATA: powered ? { driveVoltageV: vcc, impedanceOhms: 10_000 } : { impedanceOhms: 1e8 },
      },
      leds: [{ nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#22c55e' }],
      faults,
    };
  }
}

export class SoilMoistureModel {
  public moisturePct = 42.0;
  public threshold = 0.5;

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const faults: string[] = [];
    if (vcc > 5.6) faults.push(`SOIL_OVERVOLTAGE (${vcc.toFixed(1)}V > 5.5V)`);
    const powered = vcc >= 3.0 && vcc <= 5.6;

    const normDry = 1.0 - Math.max(0, Math.min(1, this.moisturePct / 100.0));
    const vAo = powered ? 0.35 + normDry * Math.max(0, vcc - 0.35) : 0.0;
    const wetTriggered = powered && this.moisturePct / 100.0 >= this.threshold;
    const potAngleRad = ((this.threshold - 0.5) * 270 * Math.PI) / 180;

    return {
      pinDrives: {
        AO: powered ? { driveVoltageV: vAo, impedanceOhms: 2200 } : { impedanceOhms: 1e8 },
        DO: powered ? { driveVoltageV: wetTriggered ? 0.05 : vcc, impedanceOhms: 1000 } : { impedanceOhms: 1e8 },
      },
      leds: [
        { nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' },
        { nodeName: 'LED_DO', on: wetTriggered, brightness: wetTriggered ? 1.0 : 0, colorHex: '#22c55e' },
      ],
      rotationsRad: { Pot_Trim_Screw: potAngleRad },
      faults,
    };
  }
}

export class Lcd16x4Model {
  public lines: [string, string, string, string] = [
    'CIRCUITLOFT 16x4  ',
    'TEMP:24.5C RH:48',
    'SOIL:42%  D:35cm',
    'STATUS: READY   ',
  ];
  public backlightOn = true;
  public contrast = 0.9;

  public clear(): void {
    this.lines = ['                ', '                ', '                ', '                '];
  }
  public setLine(row: 0 | 1 | 2 | 3, text: string): void {
    this.lines[row] = text.slice(0, 16).padEnd(16, ' ');
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vdd = (pinVoltagesV['VDD'] ?? 0) - (pinVoltagesV['VSS'] ?? 0);
    const vBl = (pinVoltagesV['A'] ?? vdd) - (pinVoltagesV['K'] ?? 0);
    const powered = vdd >= 4.2 && vdd <= 5.6;
    this.backlightOn = powered && vBl >= 2.8;
    const faults = vdd > 5.6 ? [`LCD1604_OVERVOLTAGE (${vdd.toFixed(1)}V)`] : [];
    return {
      pinDrives: {},
      leds: [{ nodeName: 'LED_Backlight', on: this.backlightOn, brightness: this.backlightOn ? 1.0 : 0, colorHex: '#8ce62a' }],
      faults,
    };
  }
}

export class Oled096Model {
  public i2cAddress = 0x3c;
  public header = 'ESP32 IoT NODE';
  public statusBadge = 'WiFi OK';
  public primaryText = '24.5°C   48% RH';
  public footerText = 'I2C 0x3C • LIVE';
  public sparkline: number[] = [0.42, 0.48, 0.56, 0.64, 0.58, 0.52, 0.48, 0.55, 0.68, 0.72, 0.61, 0.54];

  public pushSample(norm0To1: number): void {
    this.sparkline.push(Math.max(0, Math.min(1, norm0To1)));
    if (this.sparkline.length > 32) this.sparkline.shift();
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const faults = vcc > 5.6 ? [`OLED_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [];
    return { pinDrives: {}, leds: [], faults };
  }
}

export class Hcsr04Model {
  public distanceCm = 35.0;
  public ambientTempC = 22.0;

  public getEchoPulseUs(): number {
    const speedCmPerUs = (331.3 + 0.606 * this.ambientTempC) * 1e-4;
    const d = Math.max(2.0, Math.min(400.0, this.distanceCm));
    return (2.0 * d) / speedCmPerUs;
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const powered = vcc >= 4.5 && vcc <= 5.6;
    const trigHigh = (pinVoltagesV['TRIG'] ?? 0) >= 2.2;
    const duty = Math.min(0.95, this.getEchoPulseUs() / 30_000);
    return {
      pinDrives: {
        ECHO: powered
          ? { driveVoltageV: trigHigh ? vcc * duty : 0.0, impedanceOhms: 100, pwmDuty: duty, pwmFreqHz: 33, pwmHighV: vcc }
          : { impedanceOhms: 1e8 },
      },
      leds: [],
      faults: vcc > 5.6 ? [`HCSR04_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
    };
  }
}

export class PirHcsr501Model {
  public motionInput = false;
  public holdDelayS = 5.0;
  private holdTimerS = 0.0;

  public triggerMotion(): void {
    this.holdTimerS = this.holdDelayS;
  }

  public step(dtS: number, pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const powered = vcc >= 4.5 && vcc <= 20.5;
    if (this.motionInput) this.holdTimerS = this.holdDelayS;
    else this.holdTimerS = Math.max(0, this.holdTimerS - dtS);

    const active = powered && this.holdTimerS > 0;
    return {
      pinDrives: {
        OUT: powered ? { driveVoltageV: active ? 3.3 : 0.0, impedanceOhms: 1200 } : { impedanceOhms: 1e8 },
      },
      leds: [],
      faults: vcc > 20.5 ? [`PIR_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
    };
  }
}

export class ServoSg90Model {
  public targetAngleDeg = 90.0;
  public currentAngleDeg = 90.0;
  public maxSlewDegPerS = 500.0;

  public setPulseWidthUs(pulseUs: number): void {
    const norm = Math.max(0, Math.min(1, (pulseUs - 500) / 2000));
    this.targetAngleDeg = norm * 180.0;
  }

  public step(dtS: number, pinVoltagesV: Record<string, number>, pwmDuty0To1?: number): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const powered = vcc >= 4.2 && vcc <= 6.2;
    const faults = vcc > 6.5 ? [`SG90_OVERVOLTAGE (${vcc.toFixed(1)}V > 6.0V)`] : [];

    if (powered) {
      if (pwmDuty0To1 !== undefined) {
        this.targetAngleDeg = Math.max(0, Math.min(180, pwmDuty0To1 * 180.0));
      }
      const err = this.targetAngleDeg - this.currentAngleDeg;
      const maxStep = this.maxSlewDegPerS * dtS;
      if (Math.abs(err) <= maxStep) this.currentAngleDeg = this.targetAngleDeg;
      else this.currentAngleDeg += Math.sign(err) * maxStep;
    }

    const rad = ((this.currentAngleDeg - 90.0) * Math.PI) / 180.0;
    return {
      pinDrives: {},
      leds: [],
      rotationsRad: { Servo_Horn: rad },
      faults,
    };
  }
}

export class Relay1ChModel {
  public activeLow = false;
  public energized = false;

  public getContactResistances(): { rComNo: number; rComNc: number } {
    return this.energized ? { rComNo: 0.05, rComNc: 1e9 } : { rComNo: 1e9, rComNc: 0.05 };
  }

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const vIn = (pinVoltagesV['IN'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const powered = vcc >= 4.0 && vcc <= 5.8;
    const triggered = this.activeLow ? vIn < 1.2 : vIn >= 2.2;
    this.energized = powered && triggered;

    return {
      pinDrives: {},
      leds: [
        { nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' },
        { nodeName: 'LED_Relay', on: this.energized, brightness: this.energized ? 1.0 : 0, colorHex: '#22c55e' },
      ],
      faults: vcc > 6.0 ? [`RELAY_COIL_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
    };
  }
}

export class Buzzer5VModel {
  public resonantHz = 2400;

  public step(pinVoltagesV: Record<string, number>): ModuleTickResult {
    const vcc = (pinVoltagesV['VCC'] ?? 0) - (pinVoltagesV['GND'] ?? 0);
    const vIo = (pinVoltagesV['IO'] ?? vcc) - (pinVoltagesV['GND'] ?? 0);
    const powered = vcc >= 2.8 && vcc <= 5.6;
    const sounding = powered && vIo >= 2.0;

    return {
      pinDrives: {},
      leds: [{ nodeName: 'LED_Active', on: sounding, brightness: sounding ? 1.0 : 0, colorHex: '#22c55e' }],
      audio: { active: sounding, frequencyHz: this.resonantHz, gain: sounding ? 0.08 : 0.0 },
      faults: vcc > 5.8 ? [`BUZZER_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
    };
  }
}

// ---------------------------------------------------------------------------
// Workbench MNA Co-Simulation Evaluator for All 12 Embedded & IoT Modules
// ---------------------------------------------------------------------------

export interface IotMnaPinDrive {
  componentId: string;
  pinId: string;
  netId: string;
  driveVoltageV: number;
  impedanceOhms: number;
  pwmDuty?: number;
  pwmFreqHz?: number;
  pwmHighV?: number;
}

export interface IotMnaRelayContact {
  componentId: string;
  comNet: string;
  noNet: string;
  ncNet: string;
  rComNo: number;
  rComNc: number;
}

export interface IotWorkbenchEvalResult {
  pinDrives: IotMnaPinDrive[];
  relayContacts: IotMnaRelayContact[];
  telemetry: Record<string, IotTelemetryState>;
  /** Net-level PWM metadata (so Servo SG90 & RIGOL read exact PWM duty/freq on the connected net) */
  netPwmInfo: Record<string, { duty: number; freqHz: number; highV: number; servoAngleNorm?: number }>;
  /** Preferred MCU ground net when no external PSU/AC source is connected */
  preferredGroundNet: string | null;
  /** IoT / MCU overvoltage burnout faults triggered during this pass */
  burnouts: Record<string, BurnReason>;
}

function cfgNum(cfg: IotConfigMap | undefined, key: string, fallback: number): number {
  const v = cfg?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function cfgBool(cfg: IotConfigMap | undefined, key: string, fallback: boolean): boolean {
  const v = cfg?.[key];
  return typeof v === 'boolean' ? v : fallback;
}

function cfgStr(cfg: IotConfigMap | undefined, key: string, fallback: string): string {
  const v = cfg?.[key];
  return typeof v === 'string' ? v : fallback;
}

/** Fast O(1) lookup set of all 12 Embedded & IoT module catalog IDs evaluated by evaluateWorkbenchIotModules */
export const IOT_MODULE_CATALOG_IDS: ReadonlySet<string> = new Set([
  'arduino-uno-r3',
  'esp32-devkit-v1',
  'sensor-dht22',
  'sensor-hcsr04',
  'sensor-pir-hcsr501',
  'sensor-soil-moisture',
  'rfid-rc522',
  'actuator-servo-sg90',
  'module-relay-1ch',
  'actuator-buzzer-5v',
  'lcd-16x4-green',
  'oled-096-i2c',
]);

export function isIotCatalogId(catalogId: string): boolean {
  return IOT_MODULE_CATALOG_IDS.has(catalogId);
}

/**
 * Evaluate all placed IoT / MCU / Sensor / Display / Actuator modules against the
 * current MNA net voltages and simulation clock, producing real Thevenin pin drivers,
 * live relay contact resistances, and full 3D visual/display telemetry.
 */
export function evaluateWorkbenchIotModules(input: {
  components: PlacedComponent[];
  compPinNets: Record<string, Record<string, string>>;
  nodeVoltagesV: Record<string, number>;
  simTimeS: number;
  dtSec: number;
  prevTelemetry?: Record<string, IotTelemetryState>;
  netMembers?: Record<string, NetMembership>;
  externalSourceNets?: ReadonlySet<string>;
  advanceSketchClock?: boolean;
  burnedComponentIds?: ReadonlySet<string>;
  modules?: BenchModule[];
  sceneObjects?: PlacedSceneObject[];
  /** Phase 43: Optional per-tick shared raycast cache to avoid redundant OBB raycasts across Pass 1 & Pass 2 */
  sonarRaycastCache?: Map<string, number | null>;
}): IotWorkbenchEvalResult {
  const {
    components,
    compPinNets,
    nodeVoltagesV,
    simTimeS,
    dtSec,
    prevTelemetry,
    netMembers,
    externalSourceNets,
    advanceSketchClock = true,
    burnedComponentIds,
    modules = [],
    sceneObjects = [],
    sonarRaycastCache,
  } = input;

  // Phase 43: O(1) Zero-IoT fast path — skip all 6 passes & allocations when no IoT modules are on the bench!
  let hasAnyIot = false;
  for (let i = 0; i < components.length; i++) {
    if (IOT_MODULE_CATALOG_IDS.has(components[i].catalogId)) {
      hasAnyIot = true;
      break;
    }
  }
  if (!hasAnyIot) {
    return {
      pinDrives: [],
      relayContacts: [],
      telemetry: {},
      netPwmInfo: {},
      preferredGroundNet: null,
      burnouts: {},
    };
  }
  const pinDrives: IotMnaPinDrive[] = [];
  const relayContacts: IotMnaRelayContact[] = [];
  const telemetry: Record<string, IotTelemetryState> = {};
  const netPwmInfo: Record<string, { duty: number; freqHz: number; highV: number; servoAngleNorm?: number }> = {};
  const burnouts: Record<string, BurnReason> = {};
  let preferredGroundNet: string | null = null;

  const pinV = (compId: string, pinId: string): number => {
    const net = compPinNets[compId]?.[pinId];
    return net ? (nodeVoltagesV[net] ?? 0) : 0;
  };
  const pinNet = (compId: string, pinId: string): string | undefined => compPinNets[compId]?.[pinId];
  const isNetConnected = (netId: string | undefined): boolean => {
    if (!netId || netId.startsWith('FLOAT_')) return false;
    if (externalSourceNets?.has(netId)) return true;
    if (!netMembers) return true;
    const member = netMembers[netId];
    if (!member) return false;
    return member.wireIds.length > 0 || member.pinRefs.length > 1;
  };
  const isPinConnected = (compId: string, pinId: string): boolean => isNetConnected(pinNet(compId, pinId));
  const isSupplyConnected = (compId: string, posPin: string, gndPin: string): boolean =>
    isPinConnected(compId, posPin) && isPinConnected(compId, gndPin);
  const pushDrive = (
    compId: string,
    pinId: string,
    driveVoltageV: number,
    impedanceOhms: number,
    pwm?: { duty: number; freqHz: number; highV: number; servoAngleNorm?: number }
  ) => {
    const netId = pinNet(compId, pinId);
    if (!netId) return;
    pinDrives.push({
      componentId: compId,
      pinId,
      netId,
      driveVoltageV,
      impedanceOhms,
      pwmDuty: pwm?.duty,
      pwmFreqHz: pwm?.freqHz,
      pwmHighV: pwm?.highV,
    });
    if (pwm) {
      netPwmInfo[netId] = pwm;
    }
  };

  const MCU_POWER_PINS = new Set([
    '5V', '3V3', 'VIN', 'IOREF', 'GND1', 'GND2', 'GND_DIG', 'GND_B', 'GND_T', 'RESET', 'EN', 'AREF',
  ]);
  const getComponentSignalNets = (compId: string, pins?: readonly string[]): string[] => {
    const map = compPinNets[compId] ?? {};
    const out: string[] = [];
    if (pins) {
      for (const p of pins) {
        const net = map[p];
        if (net && !net.startsWith('FLOAT_')) out.push(net);
      }
    } else {
      for (const [p, net] of Object.entries(map)) {
        if (!MCU_POWER_PINS.has(p) && net && !net.startsWith('FLOAT_')) out.push(net);
      }
    }
    return out;
  };
  const sharesAnyNet = (mcuSignalNets: ReadonlySet<string>, nets: readonly string[]): boolean =>
    nets.some((n) => mcuSignalNets.has(n));
  const sharesAllDistinctNets = (
    mcuSignalNets: ReadonlySet<string>,
    nets: readonly string[],
    requiredCount: number
  ): boolean => {
    if (nets.length < requiredCount) return false;
    const distinct = new Set(nets);
    if (distinct.size < requiredCount) return false;
    return nets.every((n) => mcuSignalNets.has(n));
  };

  interface PoweredMcuInfo {
    id: string;
    label: string;
    program: McuProgramMode;
    signalNets: Set<string>;
    i2cSdaNets: Set<string>;
    i2cSclNets: Set<string>;
    customLcdLines: [string, string, string, string] | null;
    customOledData: IotTelemetryState['oledData'] | null;
  }
  const poweredMcus = new Map<string, PoweredMcuInfo>();

  // Track physically wired & powered sensors (NO global telepathy!)
  const liveDhtList: Array<{ tempC: number; humPct: number; powered: boolean; signalNets: string[] }> = [];
  const liveSonarList: Array<{ distCm: number | null; echoUs: number; powered: boolean; signalNets: string[] }> = [];
  const liveSoilList: Array<{ moisturePct: number; thresholdPct: number; wet: boolean; powered: boolean; signalNets: string[] }> = [];
  const liveRfidList: Array<{
    cardState: string;
    uid: string | null;
    powered: boolean;
    spiAllConnected: boolean;
    signalNets: string[];
  }> = [];
  const livePirList: Array<{ motion: boolean; powered: boolean; signalNets: string[] }> = [];

  // Phase 14/43: Pre-compute real 3D ultrasonic raycast hits for every HC-SR04 against PlacedSceneObjects
  // (reusing per-tick sonarRaycastCache across Pass 1 & Pass 2, and skipping when sceneObjects is empty!)
  const sonarRaycastByComp = sonarRaycastCache ?? new Map<string, number | null>();
  if (sceneObjects.length > 0 && sonarRaycastByComp.size === 0) {
    for (const sc of components) {
      if (sc.catalogId === 'sensor-hcsr04') {
        const hit = raycastUltrasonicToSceneObjects(sc, modules, sceneObjects);
        sonarRaycastByComp.set(sc.id, hit ? hit.distanceCm : null);
      }
    }
  }

  // Lightweight pre-scan of sensor state (checking actual MNA pin voltages from previous pass + signal nets)
  // so Pass A MCU firmware programs (`rfid-lock`, `ultrasonic-alarm`, `weather-lcd`, `custom-code`) react within the same tick
  // ONLY when the sensor is present, powered, AND electrically wired to that MCU!
  const preSonarList: Array<{ distCm: number | null; powered: boolean; signalNets: string[]; echoNet: string | null }> = [];
  const preRfidList: Array<{
    cardState: string;
    powered: boolean;
    spiAllConnected: boolean;
    signalNets: string[];
  }> = [];
  const preDhtList: Array<{ tempC: number; humPct: number; powered: boolean; signalNets: string[] }> = [];
  const preSoilList: Array<{ moisturePct: number; powered: boolean; signalNets: string[] }> = [];
  const prePirList: Array<{ motion: boolean; powered: boolean; signalNets: string[] }> = [];
  for (const sc of components) {
    const scfg = sc.iotConfig;
    if (sc.catalogId === 'sensor-hcsr04') {
      const vcc = pinV(sc.id, 'VCC') - pinV(sc.id, 'GND');
      preSonarList.push({
        distCm: sonarRaycastByComp.get(sc.id) ?? null,
        powered: isSupplyConnected(sc.id, 'VCC', 'GND') && vcc >= 4.2 && vcc <= 5.6,
        signalNets: getComponentSignalNets(sc.id, ['TRIG', 'ECHO']),
        echoNet: pinNet(sc.id, 'ECHO') ?? null,
      });
    } else if (sc.catalogId === 'rfid-rc522') {
      const vcc = pinV(sc.id, '3V3') - pinV(sc.id, 'GND');
      const spiPins = ['SDA', 'SCK', 'MOSI', 'MISO'] as const;
      preRfidList.push({
        cardState: cfgStr(scfg, 'cardPresent', 'none'),
        powered: isSupplyConnected(sc.id, '3V3', 'GND') && vcc >= 2.5 && vcc <= 3.7,
        spiAllConnected: spiPins.every((p) => isPinConnected(sc.id, p)),
        signalNets: getComponentSignalNets(sc.id, spiPins),
      });
    } else if (sc.catalogId === 'sensor-dht22') {
      const vcc = pinV(sc.id, 'VCC') - pinV(sc.id, 'GND');
      preDhtList.push({
        tempC: cfgNum(scfg, 'temperatureC', 24.5),
        humPct: cfgNum(scfg, 'humidityPct', 48),
        powered: isSupplyConnected(sc.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6,
        signalNets: getComponentSignalNets(sc.id, ['DATA']),
      });
    } else if (sc.catalogId === 'sensor-soil-moisture') {
      const vcc = pinV(sc.id, 'VCC') - pinV(sc.id, 'GND');
      preSoilList.push({
        moisturePct: cfgNum(scfg, 'moisturePct', 42),
        powered: isSupplyConnected(sc.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6,
        signalNets: getComponentSignalNets(sc.id, ['DO', 'AO']),
      });
    } else if (sc.catalogId === 'sensor-pir-hcsr501') {
      const vcc = pinV(sc.id, 'VCC') - pinV(sc.id, 'GND');
      const pow = isSupplyConnected(sc.id, 'VCC', 'GND') && vcc >= 4.2 && vcc <= 20.5;
      prePirList.push({
        motion: pow && cfgBool(scfg, 'motionDetected', false),
        powered: pow,
        signalNets: getComponentSignalNets(sc.id, ['OUT']),
      });
    }
  }

  // --- PASS A: MCUs (Arduino Uno R3 & ESP32 DevKit V1) ---
  for (const comp of components) {
    if (comp.catalogId !== 'arduino-uno-r3' && comp.catalogId !== 'esp32-devkit-v1') continue;
    const cfg = comp.iotConfig;
    const isUno = comp.catalogId === 'arduino-uno-r3';
    const usbPowered = cfgBool(cfg, 'usbPowered', true);
    const program = cfgStr(cfg, 'program', 'blink') as McuProgramMode;
    const vLogic = isUno ? 5.0 : 3.3;

    const gndPins = isUno ? ['GND1', 'GND2', 'GND_DIG'] : ['GND_B', 'GND_T'];
    // Physically bond all PCB ground pins together (50 mΩ ground plane)
    const gndNets = gndPins.map((gp) => pinNet(comp.id, gp)).filter((n): n is string => Boolean(n));
    if (gndNets.length >= 2) {
      relayContacts.push({
        componentId: `${comp.id}:pcb-gnd`,
        comNet: gndNets[0],
        noNet: gndNets[1],
        ncNet: gndNets[2] ?? gndNets[1],
        rComNo: 0.05,
        rComNc: gndNets.length >= 3 ? 0.05 : 1e9,
      });
    }

    const anyGndConnected = gndPins.some((gp) => isPinConnected(comp.id, gp));
    // Measure reference GND potential from wired ground pin (or 0 V when USB provides ground)
    let vGnd = 0;
    if (!usbPowered && anyGndConnected) {
      const wiredGndPin = gndPins.find((gp) => isPinConnected(comp.id, gp))!;
      vGnd = pinV(comp.id, wiredGndPin);
    }

    const vinConnected = isPinConnected(comp.id, 'VIN');
    const v5Connected = isUno && isPinConnected(comp.id, '5V');
    const v33Connected = !isUno && isPinConnected(comp.id, '3V3');
    const vVin = vinConnected && anyGndConnected ? pinV(comp.id, 'VIN') - vGnd : 0;
    const v5In = v5Connected && anyGndConnected ? pinV(comp.id, '5V') - vGnd : 0;
    const v33In = v33Connected && anyGndConnected ? pinV(comp.id, '3V3') - vGnd : 0;

    let powerSource: McuPowerSource = 'none';
    let supplyVoltageV = 0;
    const faults: string[] = [];

    // Check external over-voltage burnout first!
    const alreadyBurned = Boolean(comp.burnedOut || burnedComponentIds?.has(comp.id));
    if (!alreadyBurned) {
      if (isUno && vinConnected && anyGndConnected && vVin > 16.0) {
        burnouts[comp.id] = 'overvoltage';
        faults.push(`ARDUINO_VIN_OVERVOLTAGE (${vVin.toFixed(1)}V > 16V MAX!)`);
      } else if (isUno && !usbPowered && v5Connected && anyGndConnected && v5In > 6.5) {
        burnouts[comp.id] = 'overvoltage';
        faults.push(`ARDUINO_5V_OVERVOLTAGE (${v5In.toFixed(1)}V > 6.5V MAX!)`);
      } else if (!isUno && !usbPowered && vinConnected && anyGndConnected && vVin > 12.0) {
        burnouts[comp.id] = 'overvoltage';
        faults.push(`ESP32_VIN_OVERVOLTAGE (${vVin.toFixed(1)}V > 12V MAX!)`);
      } else if (!isUno && !usbPowered && v33Connected && anyGndConnected && v33In > 3.8) {
        burnouts[comp.id] = 'overvoltage';
        faults.push(`ESP32_3V3_OVERVOLTAGE (${v33In.toFixed(1)}V > 3.8V MAX!)`);
      }
    }

    const isBurned = Boolean(alreadyBurned || burnouts[comp.id]);

    if (!isBurned) {
      if (usbPowered) {
        powerSource = 'usb';
        supplyVoltageV = 5.0;
        for (const gp of gndPins) {
          const gn = pinNet(comp.id, gp);
          if (gn && !preferredGroundNet) preferredGroundNet = gn;
          pushDrive(comp.id, gp, 0, 0.02);
        }
      } else if (isUno) {
        if (vVin >= 6.5 && vVin <= 16.0) {
          powerSource = 'vin';
          supplyVoltageV = vVin;
        } else if (v5In >= 4.5 && v5In <= 6.5) {
          powerSource = '5v';
          supplyVoltageV = v5In;
        }
      } else {
        if (vVin >= 4.5 && vVin <= 12.0) {
          powerSource = 'vin';
          supplyVoltageV = vVin;
        } else if (v33In >= 3.0 && v33In <= 3.8) {
          powerSource = '3v3';
          supplyVoltageV = v33In;
        }
      }
    }

    const powered = !isBurned && powerSource !== 'none';
    const gpioHighlights: Record<string, boolean> = {};

    if (!powered) {
      // Unpowered or burned MCU resets custom sketch runtime so next power-on boots fresh from setup()!
      if (program === 'custom-code' && advanceSketchClock) {
        resetArduinoRuntime(comp.id);
      }
      telemetry[comp.id] = {
        powered: false,
        powerSource: 'none',
        supplyVoltageV: 0,
        leds: isUno
          ? [
              { nodeName: 'LED_Power', on: false, brightness: 0, colorHex: '#22c55e' },
              { nodeName: 'LED_Builtin', on: false, brightness: 0, colorHex: '#f59e0b' },
              { nodeName: 'LED_TX', on: false, brightness: 0, colorHex: '#f59e0b' },
              { nodeName: 'LED_RX', on: false, brightness: 0, colorHex: '#f59e0b' },
            ]
          : [
              { nodeName: 'LED_Power', on: false, brightness: 0, colorHex: '#ef4444' },
              { nodeName: 'LED_Builtin', on: false, brightness: 0, colorHex: '#3b82f6' },
            ],
        gpioHighlights,
        sketchRunning: false,
        statusTextFa: isBurned ? 'سوخته! (اضافه‌ولتاژ)' : 'خاموش — بدون تغذیه',
        statusTextEn: isBurned ? 'BURNED! (Overvoltage)' : 'OFF — No Power',
        faults,
      };
      continue;
    }

    const mcuSignalNets = new Set<string>(getComponentSignalNets(comp.id));
    const mcuLabel = isUno ? 'ARDUINO UNO R3' : 'ESP32 WiFi NODE';
    let mcuCustomLcdLines: [string, string, string, string] | null = null;
    let mcuCustomOledData: IotTelemetryState['oledData'] | null = null;

    // Resolve ONLY sensors that are present, powered, AND electrically signal-wired to THIS MCU
    // HC-SR04 requires BOTH TRIG & ECHO wired to the MCU (cutting either disconnects sonar!)
    const wiredPreSonar =
      preSonarList.find((s) => s.powered && sharesAllDistinctNets(mcuSignalNets, s.signalNets, 2)) ?? null;
    // Phase 16 Strict SPI: RFID-RC522 requires ALL 4 SPI lines (SDA, SCK, MOSI, MISO) + 3V3/GND wired!
    const wiredPreRfid =
      preRfidList.find(
        (s) => s.powered && s.spiAllConnected && sharesAllDistinctNets(mcuSignalNets, s.signalNets, 4)
      ) ?? null;
    const wiredPreDht =
      preDhtList.find((s) => s.powered && sharesAnyNet(mcuSignalNets, s.signalNets)) ?? null;
    const wiredPreSoil =
      preSoilList.find((s) => s.powered && sharesAnyNet(mcuSignalNets, s.signalNets)) ?? null;
    const wiredPrePir =
      prePirList.find((s) => s.powered && sharesAnyNet(mcuSignalNets, s.signalNets)) ?? null;

    // Regulated power rails (do not back-drive whichever pin is externally feeding the board!)
    if (isUno) {
      if (powerSource !== '5v') pushDrive(comp.id, '5V', vGnd + 5.0, 0.12);
      pushDrive(comp.id, 'IOREF', vGnd + 5.0, 0.25);
      pushDrive(comp.id, '3V3', vGnd + 3.3, 0.35);
    } else {
      if (powerSource !== '3v3') pushDrive(comp.id, '3V3', vGnd + 3.3, 0.18);
      if (powerSource === 'usb') pushDrive(comp.id, 'VIN', vGnd + 5.0, 0.25);
    }

    const resetTs = cfgNum(cfg, 'resetPulseAt', 0);
    const recentlyReset = resetTs > 0 && Math.abs(simTimeS - resetTs) < 0.25;
    let builtinOn = false;
    let txOn = recentlyReset;
    let rxOn = false;
    let serialLines: string[] | undefined = prevTelemetry?.[comp.id]?.serialLines;
    let sketchRunning = false;
    let sketchDebug: SketchDebugSnapshot | undefined = undefined;

    if (program === 'blink') {
      // 1 Hz classic Arduino/ESP32 blink: HIGH on [0, 0.5s), LOW on [0.5, 1.0s)
      const blinkPin = isUno ? 'D13' : 'D2';
      const high = Math.floor(simTimeS * 2) % 2 === 0;
      builtinOn = high;
      gpioHighlights[blinkPin] = high;
      pushDrive(comp.id, blinkPin, high ? vLogic : 0, 25, {
        duty: 0.5,
        freqHz: 2.0,
        highV: vLogic,
      });
    } else if (program === 'pwm-servo') {
      // Smooth sweeping 50 Hz servo PWM on D9 (Uno) or D18 (ESP32)
      const pwmPin = isUno ? 'D9' : 'D18';
      const sweepNorm = 0.5 + 0.5 * Math.sin(simTimeS * 1.35); // 0..1 smooth sweep
      const angleNorm = 0.1 + 0.8 * sweepNorm; // ~18°..162°
      // Real servo pulse is 0.5..2.5 ms over 20 ms (2.5%..12.5% duty); widen slightly to 5%..25% for crisp RIGOL visual!
      const visDuty = 0.05 + 0.2 * angleNorm;
      builtinOn = sweepNorm > 0.5;
      gpioHighlights[pwmPin] = true;
      pushDrive(comp.id, pwmPin, vLogic * visDuty, 25, {
        duty: visDuty,
        freqHz: 50,
        highV: vLogic,
        servoAngleNorm: angleNorm,
      });
      if (isUno) {
        pushDrive(comp.id, 'D13', builtinOn ? 5.0 : 0.0, 25);
        gpioHighlights['D13'] = builtinOn;
      }
    } else if (program === 'sensor-display') {
      const hbPin = isUno ? 'D13' : 'D2';
      builtinOn = Math.floor(simTimeS * 1.5) % 2 === 0;
      txOn = true;
      gpioHighlights[hbPin] = builtinOn;
      pushDrive(comp.id, hbPin, builtinOn ? vLogic : 0, 25);
      // Drive I2C pull-ups high so SCL/SDA lines stay cleanly defined
      if (isUno) {
        pushDrive(comp.id, 'SDA', 5.0, 4700);
        pushDrive(comp.id, 'SCL', 5.0, 4700);
      } else {
        pushDrive(comp.id, 'D21', 3.3, 4700);
        pushDrive(comp.id, 'D22', 3.3, 4700);
      }
    } else if (program === 'motion-alarm') {
      // Reads PIR/sensor input on D2 (Uno) or D13 (ESP32), drives Relay (D7/D5) + Buzzer (D8/D4) + LED
      const inPin = isUno ? 'D2' : 'D13';
      const relayPin = isUno ? 'D7' : 'D5';
      const buzzerPin = isUno ? 'D8' : 'D4';
      const ledPin = isUno ? 'D13' : 'D2';
      const triggered = pinV(comp.id, inPin) >= 1.8;
      builtinOn = triggered;
      txOn = triggered;
      gpioHighlights[inPin] = triggered;
      gpioHighlights[relayPin] = triggered;
      gpioHighlights[buzzerPin] = triggered;
      gpioHighlights[ledPin] = triggered;
      pushDrive(comp.id, relayPin, triggered ? vLogic : 0, 25);
      pushDrive(comp.id, buzzerPin, triggered ? vLogic : 0, 25);
      pushDrive(comp.id, ledPin, triggered ? vLogic : 0, 25);
    } else if (program === 'ultrasonic-lcd') {
      // Triggers HC-SR04 TRIG (D9 / D18) and streams live distance + echo us to LCD 16x4
      const trigPin = isUno ? 'D9' : 'D18';
      const hbPin = isUno ? 'D13' : 'D2';
      const near = Boolean(wiredPreSonar && wiredPreSonar.distCm !== null && wiredPreSonar.distCm < 25);
      builtinOn = near || Math.floor(simTimeS * 2) % 2 === 0;
      txOn = true;
      gpioHighlights[trigPin] = true;
      gpioHighlights[hbPin] = builtinOn;
      pushDrive(comp.id, trigPin, vLogic, 25);
      pushDrive(comp.id, hbPin, builtinOn ? vLogic : 0, 25);
    } else if (program === 'soil-irrigation') {
      // Reads Soil Moisture DO on D2 (HIGH when soil is DRY -> moisturePct < thresholdPct)
      // Drives Relay IN on D7 (Uno) / D5 (ESP32) to switch pump / LED-BLUE through COM<->NO!
      const inPin = isUno ? 'D2' : 'D13';
      const relayPin = isUno ? 'D7' : 'D5';
      const ledPin = isUno ? 'D13' : 'D2';
      const dryTriggered = pinV(comp.id, inPin) >= 2.0;
      builtinOn = dryTriggered;
      txOn = dryTriggered;
      gpioHighlights[inPin] = dryTriggered;
      gpioHighlights[relayPin] = dryTriggered;
      gpioHighlights[ledPin] = dryTriggered;
      pushDrive(comp.id, relayPin, dryTriggered ? vLogic : 0, 25);
      pushDrive(comp.id, ledPin, dryTriggered ? vLogic : 0, 25);
    } else if (program === 'rfid-lock') {
      // Reads RFID MISO (D12) + card authorization -> drives Servo SG90 on D9 (90° UNLOCK / 0° LOCK) + LED-GREEN on D6
      const misoPin = isUno ? 'D12' : 'D19';
      const servoPin = isUno ? 'D9' : 'D18';
      const greenPin = isUno ? 'D6' : 'D4';
      const cardWiredSignal = pinV(comp.id, misoPin) >= 1.8;
      const authorized = Boolean(cardWiredSignal && wiredPreRfid && wiredPreRfid.cardState === 'authorized');
      const angleNorm = authorized ? 0.5 : 0.0; // 90 deg UNLOCKED vs 0 deg LOCKED
      const visDuty = 0.05 + 0.2 * angleNorm;
      builtinOn = authorized;
      txOn = cardWiredSignal;
      gpioHighlights[servoPin] = true;
      gpioHighlights[greenPin] = authorized;
      pushDrive(comp.id, servoPin, vLogic * visDuty, 25, {
        duty: visDuty,
        freqHz: 50,
        highV: vLogic,
        servoAngleNorm: angleNorm,
      });
      pushDrive(comp.id, greenPin, authorized ? vLogic : 0, 25);
      if (isUno) {
        pushDrive(comp.id, 'SDA', 5.0, 4700);
        pushDrive(comp.id, 'SCL', 5.0, 4700);
      } else {
        pushDrive(comp.id, 'D21', 3.3, 4700);
        pushDrive(comp.id, 'D22', 3.3, 4700);
      }
    } else if (program === 'ultrasonic-alarm') {
      // Triggers HC-SR04 (D18 on ESP32 / D9 on Uno); if distance < 25cm, fires Buzzer (D4/D8) + LED-YELLOW (D19/D6)
      const trigPin = isUno ? 'D9' : 'D18';
      const buzzerPin = isUno ? 'D8' : 'D4';
      const warnLedPin = isUno ? 'D6' : 'D19';
      const hbPin = isUno ? 'D13' : 'D2';
      const alarm = Boolean(wiredPreSonar && wiredPreSonar.distCm !== null && wiredPreSonar.distCm < 25);
      builtinOn = alarm;
      txOn = true;
      gpioHighlights[trigPin] = true;
      gpioHighlights[buzzerPin] = alarm;
      gpioHighlights[warnLedPin] = alarm;
      gpioHighlights[hbPin] = alarm;
      pushDrive(comp.id, trigPin, vLogic, 25);
      pushDrive(comp.id, buzzerPin, alarm ? vLogic : 0, 25);
      pushDrive(comp.id, warnLedPin, alarm ? vLogic : 0, 25);
      pushDrive(comp.id, hbPin, alarm ? vLogic : 0, 25);
      if (isUno) {
        pushDrive(comp.id, 'SDA', 5.0, 4700);
        pushDrive(comp.id, 'SCL', 5.0, 4700);
      } else {
        pushDrive(comp.id, 'D21', 3.3, 4700);
        pushDrive(comp.id, 'D22', 3.3, 4700);
      }
    } else if (program === 'weather-lcd') {
      // Reads DHT22 -> renders 4-line weather on LCD 16x4 + fires Buzzer (D8/D4) if temp > 35°C!
      const buzzerPin = isUno ? 'D8' : 'D4';
      const hbPin = isUno ? 'D13' : 'D2';
      const overheat = Boolean(wiredPreDht && wiredPreDht.tempC > 35);
      builtinOn = overheat || Math.floor(simTimeS * 1.5) % 2 === 0;
      txOn = true;
      gpioHighlights[buzzerPin] = overheat;
      gpioHighlights[hbPin] = builtinOn;
      pushDrive(comp.id, buzzerPin, overheat ? vLogic : 0, 25);
      pushDrive(comp.id, hbPin, builtinOn ? vLogic : 0, 25);
    } else if (program === 'custom-code') {
      const wantRun = cfgBool(cfg, 'sketchRunning', true);
      const sketchCode = cfgStr(cfg, 'sketchCode', getDefaultArduinoSketch());
      const uploadNonce = cfgNum(cfg, 'sketchUploadNonce', 0);
      const effectiveNonce = uploadNonce + (resetTs > 0 ? resetTs : 0);
      if (wantRun) {
        const rt = getOrCreateArduinoRuntime(
          comp.id,
          sketchCode,
          effectiveNonce,
          isUno ? 'arduino-uno' : 'esp32'
        );
        if (rt) {
          sketchRunning = true;
          const pinVoltagesV: Record<string, number> = {};
          for (const pKey of Object.keys(compPinNets[comp.id] ?? {})) {
            pinVoltagesV[pKey] = pinV(comp.id, pKey) - vGnd;
          }
          let ultrasonicEchoPin: string | null = null;
          if (wiredPreSonar?.echoNet) {
            const mcuPinMap = compPinNets[comp.id] ?? {};
            for (const [pKey, pNet] of Object.entries(mcuPinMap)) {
              if (!MCU_POWER_PINS.has(pKey) && pNet === wiredPreSonar.echoNet) {
                ultrasonicEchoPin = pKey;
                break;
              }
            }
          }
          const io = {
            boardType: (isUno ? 'arduino-uno' : 'esp32') as 'arduino-uno' | 'esp32',
            pinVoltagesV,
            ultrasonicCm: wiredPreSonar && wiredPreSonar.distCm !== null ? wiredPreSonar.distCm : 0,
            ultrasonicEchoPin,
            dhtTempC: wiredPreDht ? wiredPreDht.tempC : 0,
            dhtHumidityPct: wiredPreDht ? wiredPreDht.humPct : 0,
            soilMoisturePct: wiredPreSoil ? wiredPreSoil.moisturePct : 0,
            rfidAuthorized: Boolean(wiredPreRfid && wiredPreRfid.cardState === 'authorized'),
            pirMotion: Boolean(wiredPrePir?.motion),
          };
          const out = advanceSketchClock ? rt.tick(dtSec, io) : rt.getSnapshot();
          for (const [pName, pOut] of Object.entries(out.pins)) {
            if (pOut.servoAngleDeg !== undefined) {
              const angleNorm = Math.max(0, Math.min(1, pOut.servoAngleDeg / 180));
              const duty = pOut.pwmDuty ?? 0.05 + 0.2 * angleNorm;
              gpioHighlights[pName] = true;
              pushDrive(comp.id, pName, vGnd + vLogic * duty, 25, {
                duty,
                freqHz: pOut.pwmFreqHz ?? 50,
                highV: vLogic,
                servoAngleNorm: angleNorm,
              });
            } else if (pOut.pwmDuty !== undefined) {
              const duty = Math.max(0, Math.min(1, pOut.pwmDuty));
              gpioHighlights[pName] = duty > 0.05;
              pushDrive(comp.id, pName, vGnd + vLogic * duty, 25, {
                duty,
                freqHz: pOut.pwmFreqHz ?? 490,
                highV: vLogic,
              });
            } else if (pOut.mode === 'OUTPUT' || pOut.digitalHigh !== undefined) {
              const isHigh = Boolean(pOut.digitalHigh);
              gpioHighlights[pName] = isHigh;
              pushDrive(comp.id, pName, vGnd + (isHigh ? vLogic : 0), 25);
            } else if (pOut.mode === 'INPUT_PULLUP') {
              pushDrive(comp.id, pName, vGnd + vLogic, 30_000);
            }
          }
          const biPin = out.pins[isUno ? 'D13' : 'D2'];
          builtinOn = Boolean(biPin && (biPin.digitalHigh || (biPin.pwmDuty ?? 0) > 0.05));
          txOn = txOn || out.txActive;
          rxOn = rxOn || out.rxActive;
          serialLines = out.serialLines;
          if (out.lcdLines) mcuCustomLcdLines = out.lcdLines;
          if (out.oledData) mcuCustomOledData = out.oledData;

          const debugPins: Record<string, SketchPinDebugState> = {};
          for (const [pName, pOut] of Object.entries(out.pins)) {
            debugPins[pName] = { ...pOut };
          }
          const ESP32_ADC_PINS = new Set([
            'VP', 'VN', 'D32', 'D33', 'D34', 'D35', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'D15', 'D2', 'D4',
          ]);
          for (const pName of out.usedPins) {
            if (!debugPins[pName]) {
              debugPins[pName] = { mode: 'INPUT' };
            }
            const isAnalogPin = isUno ? /^A[0-5]$/.test(pName) : ESP32_ADC_PINS.has(pName);
            if (isAnalogPin) {
              const vPin = Math.max(0, pinVoltagesV[pName] ?? 0);
              debugPins[pName].adcValue = isUno
                ? Math.round(Math.min(1, vPin / 5.0) * 1023)
                : Math.round(Math.min(1, vPin / 3.3) * 4095);
            }
          }
          sketchDebug = {
            currentLine: out.currentLine,
            globals: out.globals,
            usedPins: out.usedPins,
            virtualTimeMs: out.virtualTimeMs,
            serialRxBufferedBytes: out.serialRxBufferedBytes,
            pins: debugPins,
          };
        } else {
          faults.push('ARDUINO_SKETCH_COMPILE_ERROR');
        }
      }
    } else if (program === 'manual') {
      const manualList = isUno
        ? ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13']
        : ['D2', 'D4', 'D5', 'D12', 'D13', 'D14', 'D15', 'D18', 'D19', 'D21', 'D22', 'D23', 'D25', 'D26', 'D27', 'D32', 'D33'];
      for (const p of manualList) {
        const isHigh = cfgBool(cfg, `pin_${p}`, false);
        gpioHighlights[p] = isHigh;
        pushDrive(comp.id, p, isHigh ? vLogic : 0, 25);
        if ((isUno && p === 'D13') || (!isUno && p === 'D2')) builtinOn = isHigh;
      }
    }

    const i2cSdaNets = new Set<string>(
      getComponentSignalNets(comp.id, isUno ? ['SDA', 'A4'] : ['D21'])
    );
    const i2cSclNets = new Set<string>(
      getComponentSignalNets(comp.id, isUno ? ['SCL', 'A5'] : ['D22'])
    );

    poweredMcus.set(comp.id, {
      id: comp.id,
      label: mcuLabel,
      program,
      signalNets: mcuSignalNets,
      i2cSdaNets,
      i2cSclNets,
      customLcdLines: mcuCustomLcdLines,
      customOledData: mcuCustomOledData,
    });

    const progLabels: Record<McuProgramMode, { fa: string; en: string }> = {
      blink: { fa: 'برنامه چشمک‌زن (Blink)', en: 'Running: Blink' },
      'pwm-servo': { fa: 'برنامه سروو PWM (50Hz)', en: 'Running: PWM Servo Sweep' },
      'sensor-display': { fa: 'خواندن سنسور و نمایشگر', en: 'Running: Sensor → Display' },
      'motion-alarm': { fa: 'دزدگیر هوشمند (PIR→رله)', en: 'Running: Motion Alarm' },
      'ultrasonic-lcd': { fa: 'رادار اولتراسونیک + LCD', en: 'Running: Ultrasonic Radar' },
      'soil-irrigation': { fa: 'آبیاری هوشمند خاک → رله', en: 'Running: Soil Auto-Irrigation' },
      'rfid-lock': { fa: 'قفل هوشمند RFID → سروو', en: 'Running: RFID Smart Lock' },
      'ultrasonic-alarm': { fa: 'هشدار نزدیکی مانع (<25cm)', en: 'Running: Proximity Alarm' },
      'weather-lcd': { fa: 'ایستگاه هواشناسی + LCD', en: 'Running: Weather Station LCD' },
      'custom-code': { fa: 'کد سفارشی آردوینو (C++)', en: 'Running: Custom C++ Sketch' },
      manual: { fa: 'کنترل دستی GPIO', en: 'Manual GPIO Mode' },
    };

    const statusFa =
      program === 'custom-code' && !sketchRunning
        ? 'کد متوقف شده (Stopped)'
        : (progLabels[program]?.fa ?? 'روشن');
    const statusEn =
      program === 'custom-code' && !sketchRunning
        ? 'Sketch Stopped'
        : (progLabels[program]?.en ?? 'Powered ON');

    telemetry[comp.id] = {
      powered: true,
      powerSource,
      supplyVoltageV: Number(supplyVoltageV.toFixed(2)),
      serialLines,
      sketchRunning: program === 'custom-code' ? sketchRunning : undefined,
      sketchDebug,
      leds: isUno
        ? [
            { nodeName: 'LED_Power', on: true, brightness: 1.0, colorHex: '#22c55e' },
            { nodeName: 'LED_Builtin', on: builtinOn, brightness: builtinOn ? 1.0 : 0, colorHex: '#f59e0b' },
            { nodeName: 'LED_TX', on: txOn, brightness: txOn ? 0.9 : 0, colorHex: '#f59e0b' },
            { nodeName: 'LED_RX', on: recentlyReset || rxOn, brightness: recentlyReset || rxOn ? 0.9 : 0, colorHex: '#f59e0b' },
          ]
        : [
            { nodeName: 'LED_Power', on: true, brightness: 1.0, colorHex: '#ef4444' },
            { nodeName: 'LED_Builtin', on: builtinOn, brightness: builtinOn ? 1.0 : 0, colorHex: '#3b82f6' },
          ],
      gpioHighlights,
      statusTextFa: statusFa,
      statusTextEn: statusEn,
      faults,
    };
  }

  // --- PASS B: SENSORS (DHT22, HC-SR04, PIR, Soil Moisture, RFID) ---
  for (const comp of components) {
    const cfg = comp.iotConfig;

    if (comp.catalogId === 'sensor-dht22') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const powered = isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6;
      const tempC = cfgNum(cfg, 'temperatureC', 24.5);
      const humPct = cfgNum(cfg, 'humidityPct', 48);
      if (powered) {
        pushDrive(comp.id, 'DATA', vcc, 10_000);
      }
      liveDhtList.push({
        tempC,
        humPct,
        powered,
        signalNets: getComponentSignalNets(comp.id, ['DATA']),
      });
      telemetry[comp.id] = {
        powered,
        leds: [{ nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#22c55e' }],
        statusTextFa: powered ? `${tempC.toFixed(1)}°C | ${Math.round(humPct)}٪ رطوبت` : 'بدون تغذیه (VCC/GND)',
        statusTextEn: powered ? `${tempC.toFixed(1)}°C | ${Math.round(humPct)}% RH` : 'Unpowered (3.3–5V)',
        faults: vcc > 5.6 ? [`DHT22_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'sensor-hcsr04') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const powered = isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 4.2 && vcc <= 5.6;
      const trigWired = isPinConnected(comp.id, 'TRIG');
      // Phase 14: True 3D raycast to PlacedSceneObjects — returns null (Out of Range) when NO object is in front!
      const distCm = sonarRaycastByComp.get(comp.id) ?? null;
      let echoUs = 0;
      if (distCm !== null && trigWired) {
        const model = new Hcsr04Model();
        model.distanceCm = distCm;
        echoUs = model.getEchoPulseUs();
        const duty = Math.max(0.06, Math.min(0.92, echoUs / 25_000));
        if (powered) {
          pushDrive(comp.id, 'ECHO', vcc * duty, 100, { duty, freqHz: 33, highV: vcc });
        }
      } else if (powered) {
        pushDrive(comp.id, 'ECHO', 0, 100);
      }
      liveSonarList.push({
        distCm,
        echoUs,
        powered,
        signalNets: getComponentSignalNets(comp.id, ['TRIG', 'ECHO']),
      });
      telemetry[comp.id] = {
        powered,
        leds: [],
        distanceCm: powered ? distCm : null,
        echoPulseUs: Math.round(echoUs),
        statusTextFa: !powered
          ? 'بدون تغذیه ۵V'
          : distCm !== null
            ? `فاصله: ${distCm.toFixed(1)} cm (${Math.round(echoUs)} µs)`
            : 'بدون مانع (خارج از برد)',
        statusTextEn: !powered
          ? 'Unpowered (5V)'
          : distCm !== null
            ? `Distance: ${distCm.toFixed(1)} cm (${Math.round(echoUs)} µs)`
            : 'Out of Range (No Target)',
        faults: vcc > 5.6 ? [`HCSR04_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'sensor-pir-hcsr501') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const powered = isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 4.2 && vcc <= 20.5;
      const motion = cfgBool(cfg, 'motionDetected', false);
      const active = powered && motion;
      if (powered) {
        pushDrive(comp.id, 'OUT', active ? 3.3 : 0.0, 1200);
      }
      livePirList.push({
        motion: active,
        powered,
        signalNets: getComponentSignalNets(comp.id, ['OUT']),
      });
      telemetry[comp.id] = {
        powered,
        leds: [],
        gpioHighlights: { OUT: active },
        statusTextFa: !powered ? 'بدون تغذیه ۵V' : active ? 'حرکت تشخیص داده شد! (3.3V)' : 'آرام — بدون حرکت (0V)',
        statusTextEn: !powered ? 'Unpowered (5V)' : active ? 'MOTION DETECTED (3.3V)' : 'Clear — Idle (0V)',
        faults: vcc > 20.5 ? [`PIR_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'sensor-soil-moisture') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const powered = isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6;
      const moisturePct = cfgNum(cfg, 'moisturePct', 42);
      const thresholdPct = cfgNum(cfg, 'thresholdPct', 50);
      const normDry = 1.0 - Math.max(0, Math.min(1, moisturePct / 100));
      const vAo = powered ? 0.35 + normDry * Math.max(0, vcc - 0.35) : 0;
      const wet = powered && moisturePct >= thresholdPct;
      const potRad = ((thresholdPct / 100 - 0.5) * 270 * Math.PI) / 180;
      if (powered) {
        pushDrive(comp.id, 'AO', vAo, 2200);
        pushDrive(comp.id, 'DO', wet ? 0.05 : vcc, 1000);
      }
      liveSoilList.push({
        moisturePct,
        thresholdPct,
        wet,
        powered,
        signalNets: getComponentSignalNets(comp.id, ['DO', 'AO']),
      });
      telemetry[comp.id] = {
        powered,
        leds: [
          { nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' },
          { nodeName: 'LED_DO', on: wet, brightness: wet ? 1.0 : 0, colorHex: '#22c55e' },
        ],
        rotationsRad: { Pot_Trim_Screw: potRad },
        statusTextFa: !powered ? 'بدون تغذیه' : `رطوبت ${Math.round(moisturePct)}٪ (${wet ? 'مرطوب' : 'خشک'})`,
        statusTextEn: !powered ? 'Unpowered' : `Moisture ${Math.round(moisturePct)}% (${wet ? 'Wet' : 'Dry'})`,
        faults: vcc > 5.6 ? [`SOIL_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'rfid-rc522') {
      const vcc = pinV(comp.id, '3V3') - pinV(comp.id, 'GND');
      const powered = isSupplyConnected(comp.id, '3V3', 'GND') && vcc >= 2.5 && vcc <= 3.7;
      const cardState = cfgStr(cfg, 'cardPresent', 'none');
      const uid =
        cardState === 'authorized'
          ? 'A4:7F:12:9C'
          : cardState === 'unknown'
            ? 'DE:AD:BE:EF'
            : null;
      const detected = powered && uid !== null;
      if (powered) {
        pushDrive(comp.id, 'IRQ', detected ? 0.0 : 3.3, 1000);
        pushDrive(comp.id, 'MISO', detected ? 3.3 : 0.0, 100);
      }
      const spiPins = ['SDA', 'SCK', 'MOSI', 'MISO'] as const;
      const spiAllConnected = spiPins.every((p) => isPinConnected(comp.id, p));
      liveRfidList.push({
        cardState,
        uid,
        powered,
        spiAllConnected,
        signalNets: getComponentSignalNets(comp.id, spiPins),
      });
      telemetry[comp.id] = {
        powered,
        leds: [{ nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' }],
        statusTextFa: !powered
          ? 'نیازمند تغذیه 3.3V'
          : cardState === 'authorized'
            ? 'کارت مجاز: A4:7F:12:9C'
            : cardState === 'unknown'
              ? 'کارت ناشناس: DE:AD:BE:EF'
              : 'آماده خواندن کارت...',
        statusTextEn: !powered
          ? 'Needs 3.3V Supply'
          : cardState === 'authorized'
            ? 'Authorized: A4:7F:12:9C'
            : cardState === 'unknown'
              ? 'Unknown Tag: DE:AD:BE:EF'
              : 'Ready — No Card',
        faults: vcc > 3.7 ? [`RC522_OVERVOLTAGE (${vcc.toFixed(1)}V > 3.6V!)`] : [],
      };
    }
  }

  // --- PASS C: ACTUATORS (Servo SG90, 1-Ch Relay, 5V Buzzer) ---
  for (const comp of components) {
    const cfg = comp.iotConfig;

    if (comp.catalogId === 'actuator-servo-sg90') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const manualTest = cfgBool(cfg, 'manualTest', false);
      const powered = manualTest || (isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 4.0 && vcc <= 6.2);
      const pwmNet = pinNet(comp.id, 'PWM');
      const pwmInfo = pwmNet ? netPwmInfo[pwmNet] : undefined;
      const prevAngle = prevTelemetry?.[comp.id]?.servoAngleDeg ?? 90;

      let targetDeg = prevAngle;
      if (manualTest) {
        targetDeg = cfgNum(cfg, 'manualAngleDeg', 90);
      } else if (powered && pwmInfo) {
        const norm = pwmInfo.servoAngleNorm ?? Math.max(0, Math.min(1, pwmInfo.duty));
        targetDeg = Math.round(norm * 180);
      } else if (powered) {
        const vPwm = pinV(comp.id, 'PWM') - pinV(comp.id, 'GND');
        if (vPwm > 0.1) targetDeg = Math.round(Math.max(0, Math.min(1, vPwm / 5.0)) * 180);
      }

      const angleDeg = Math.max(0, Math.min(180, Math.round(targetDeg)));
      const hornRad = ((angleDeg - 90) * Math.PI) / 180;
      telemetry[comp.id] = {
        powered,
        leds: [],
        rotationsRad: { Servo_Horn: hornRad },
        servoAngleDeg: angleDeg,
        statusTextFa: powered ? `زاویه بازو: ${angleDeg}°` : 'بدون تغذیه ۵V',
        statusTextEn: powered ? `Angle: ${angleDeg}°` : 'Unpowered (5V)',
        faults: vcc > 6.5 ? [`SG90_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'module-relay-1ch') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const vIn = pinV(comp.id, 'IN') - pinV(comp.id, 'GND');
      const manualTest = cfgBool(cfg, 'manualTest', false);
      const powered = manualTest || (isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 3.8 && vcc <= 5.8);
      const energized = manualTest || (powered && isPinConnected(comp.id, 'IN') && vIn >= 2.0);

      const comNet = pinNet(comp.id, 'COM');
      const noNet = pinNet(comp.id, 'NO');
      const ncNet = pinNet(comp.id, 'NC');
      if (comNet && noNet && ncNet) {
        relayContacts.push({
          componentId: comp.id,
          comNet,
          noNet,
          ncNet,
          rComNo: energized ? 0.05 : 1e9,
          rComNc: energized ? 1e9 : 0.05,
        });
      }

      telemetry[comp.id] = {
        powered,
        leds: [
          { nodeName: 'LED_Power', on: powered, brightness: powered ? 1.0 : 0, colorHex: '#ef4444' },
          { nodeName: 'LED_Relay', on: energized, brightness: energized ? 1.0 : 0, colorHex: '#22c55e' },
        ],
        relayClosed: energized,
        statusTextFa: !powered ? 'خاموش (نیازمند ۵V)' : energized ? 'رله وصل (COM↔NO)' : 'رله قطع (COM↔NC)',
        statusTextEn: !powered ? 'Unpowered (5V)' : energized ? 'Energized (COM↔NO)' : 'Idle (COM↔NC)',
        faults: vcc > 6.0 ? [`RELAY_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'actuator-buzzer-5v') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const vIo = pinV(comp.id, 'IO') - pinV(comp.id, 'GND');
      const ioNet = pinNet(comp.id, 'IO');
      const pwmInfo = ioNet ? netPwmInfo[ioNet] : undefined;
      const toneActive = Boolean(
        pwmInfo && pwmInfo.freqHz >= 20 && pwmInfo.duty > 0.01 && (pwmInfo.highV ?? 0) >= 2.0
      );
      const manualTest = cfgBool(cfg, 'manualTest', false);
      const powered = manualTest || (isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6);
      const active = manualTest || (powered && isPinConnected(comp.id, 'IO') && (vIo >= 2.0 || toneActive));
      const freqHz = toneActive && pwmInfo ? Math.round(pwmInfo.freqHz) : 2400;
      const freqLabel = freqHz >= 1000 ? `${(freqHz / 1000).toFixed(1)} kHz` : `${freqHz} Hz`;

      telemetry[comp.id] = {
        powered,
        leds: [{ nodeName: 'LED_Active', on: active, brightness: active ? 1.0 : 0, colorHex: '#22c55e' }],
        buzzerActive: active,
        buzzerFreqHz: freqHz,
        statusTextFa: active ? `بازر فعال (${freqLabel} بوق!)` : powered ? 'آماده — بی‌صدا' : 'بدون تغذیه',
        statusTextEn: active ? `Buzzer ON (${freqLabel})` : powered ? 'Standby — OFF' : 'Unpowered',
        faults: vcc > 5.8 ? [`BUZZER_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    }
  }

  // --- PASS D: DISPLAYS (LCD 16×4 Green & OLED 0.96" I2C — Strictly Physical Power + Wired Signal Bus!) ---
  const BLANK_LCD_LINES: [string, string, string, string] = [
    '                ',
    '                ',
    '                ',
    '                ',
  ];

  for (const comp of components) {
    const cfg = comp.iotConfig;

    if (comp.catalogId === 'lcd-16x4-green') {
      const vdd = pinV(comp.id, 'VDD') - pinV(comp.id, 'VSS');
      // STRICT physical power: requires real wired VDD & VSS with MNA VDD − VSS in [4.0 V, 5.6 V]
      const powered = isSupplyConnected(comp.id, 'VDD', 'VSS') && vdd >= 4.0 && vdd <= 5.6;
      const autoSync = cfgBool(cfg, 'autoDisplayConnected', true);
      const backlightPref = cfgBool(cfg, 'backlightOn', true);
      const akWired = isPinConnected(comp.id, 'A') || isPinConnected(comp.id, 'K');
      const vBacklight = pinV(comp.id, 'A') - pinV(comp.id, 'K');
      const backlightOn = powered && backlightPref && (!akWired || vBacklight >= 2.5);

      // Phase 16 Strict HD44780 4-Bit Bus Check (ZERO shortcuts!):
      // Requires ALL 6 essential control & data lines (RS, E, D4, D5, D6, D7) wired to distinct pins of the SAME powered MCU!
      const lcdRequiredPins = ['RS', 'E', 'D4', 'D5', 'D6', 'D7'] as const;
      const lcdAllBusConnected = lcdRequiredPins.every((p) => isPinConnected(comp.id, p));
      const lcdBusNets = getComponentSignalNets(comp.id, lcdRequiredPins);
      let connectedMcu: PoweredMcuInfo | null = null;
      if (powered && lcdAllBusConnected && lcdBusNets.length === 6) {
        for (const mcu of poweredMcus.values()) {
          if (sharesAllDistinctNets(mcu.signalNets, lcdBusNets, 6)) {
            connectedMcu = mcu;
            break;
          }
        }
      }

      let lines: [string, string, string, string] = [...BLANK_LCD_LINES] as [string, string, string, string];

      if (powered && connectedMcu) {
        const mcuSonar =
          liveSonarList.find((s) => s.powered && sharesAllDistinctNets(connectedMcu!.signalNets, s.signalNets, 2)) ?? null;
        const mcuDht =
          liveDhtList.find((s) => s.powered && sharesAnyNet(connectedMcu!.signalNets, s.signalNets)) ?? null;
        const mcuSoil =
          liveSoilList.find((s) => s.powered && sharesAnyNet(connectedMcu!.signalNets, s.signalNets)) ?? null;
        const mcuRfid =
          liveRfidList.find(
            (s) => s.powered && s.spiAllConnected && sharesAllDistinctNets(connectedMcu!.signalNets, s.signalNets, 4)
          ) ?? null;
        const mcuPir =
          livePirList.find((s) => s.powered && sharesAnyNet(connectedMcu!.signalNets, s.signalNets)) ?? null;

        if (!autoSync) {
          lines = [
            cfgStr(cfg, 'customLine1', '').slice(0, 16).padEnd(16, ' '),
            cfgStr(cfg, 'customLine2', '').slice(0, 16).padEnd(16, ' '),
            cfgStr(cfg, 'customLine3', '').slice(0, 16).padEnd(16, ' '),
            cfgStr(cfg, 'customLine4', '').slice(0, 16).padEnd(16, ' '),
          ];
        } else if (connectedMcu.customLcdLines) {
          lines = connectedMcu.customLcdLines;
        } else if (connectedMcu.program === 'ultrasonic-lcd') {
          if (mcuSonar) {
            if (mcuSonar.distCm === null) {
              lines = [
                'ULTRASONIC RADAR',
                'DIST: NO TARGET ',
                'ECHO: 0 us      ',
                'STATUS: CLEAR   ',
              ];
            } else {
              const near = mcuSonar.distCm < 25;
              lines = [
                'ULTRASONIC RADAR',
                `DIST: ${mcuSonar.distCm.toFixed(1)} cm`.slice(0, 16).padEnd(16, ' '),
                `ECHO: ${Math.round(mcuSonar.echoUs)} us`.slice(0, 16).padEnd(16, ' '),
                near ? 'STATUS: NEAR!!  ' : 'STATUS: CLEAR   ',
              ];
            }
          } else {
            lines = [
              'ULTRASONIC RADAR',
              'DIST: ---       ',
              'ECHO: ---       ',
              'NO SENSOR       ',
            ];
          }
        } else if (connectedMcu.program === 'weather-lcd') {
          if (mcuDht) {
            const overheat = mcuDht.tempC > 35;
            lines = [
              'WEATHER STATION ',
              `TEMP: ${mcuDht.tempC.toFixed(1)}°C`.slice(0, 16).padEnd(16, ' '),
              `HUM : ${Math.round(mcuDht.humPct)}% RH`.slice(0, 16).padEnd(16, ' '),
              overheat ? 'ALERT: OVERHEAT!' : 'STATUS: NORMAL  ',
            ];
          } else {
            lines = [
              'WEATHER STATION ',
              'TEMP: ---       ',
              'HUM : ---       ',
              'NO SENSOR       ',
            ];
          }
        } else {
          const l1 = connectedMcu.label.slice(0, 16).padEnd(16, ' ');
          const l2 = mcuDht
            ? `T:${mcuDht.tempC.toFixed(1)}°C RH:${Math.round(mcuDht.humPct)}%`.slice(0, 16).padEnd(16, ' ')
            : mcuSonar
              ? (mcuSonar.distCm !== null ? `DIST: ${mcuSonar.distCm.toFixed(1)} cm` : 'DIST: NO TARGET').slice(0, 16).padEnd(16, ' ')
              : '                ';
          const l3 = mcuSonar
            ? (mcuSonar.distCm !== null ? `ECHO: ${Math.round(mcuSonar.echoUs)} us` : 'RANGE: CLEAR').slice(0, 16).padEnd(16, ' ')
            : mcuSoil
              ? `SOIL:${Math.round(mcuSoil.moisturePct)}% ${mcuSoil.wet ? 'WET' : 'DRY'}`.slice(0, 16).padEnd(16, ' ')
              : '                ';
          const l4 = mcuPir?.motion
            ? 'ALARM: MOTION!! '
            : mcuRfid?.uid
              ? `RFID:${mcuRfid.uid.slice(0, 11)}`.padEnd(16, ' ')
              : 'MCU BUS: OK     ';
          lines = [l1, l2, l3, l4];
        }
      }

      telemetry[comp.id] = {
        powered,
        leds: [{ nodeName: 'LED_Backlight', on: backlightOn, brightness: backlightOn ? 1.0 : 0, colorHex: '#8ce62a' }],
        lcdLines: lines,
        lcdBacklightOn: backlightOn,
        statusTextFa: !powered
          ? 'خاموش (نیازمند ۵V)'
          : !connectedMcu
            ? 'روشن — بدون سیگنال MCU'
            : backlightOn
              ? 'روشن — نور پس‌زمینه سبز'
              : 'روشن — بدون نور پس‌زمینه',
        statusTextEn: !powered
          ? 'Powered OFF (5V)'
          : !connectedMcu
            ? 'Powered — No MCU Signal'
            : backlightOn
              ? 'ON — Green Backlight'
              : 'ON — Backlight OFF',
        faults: vdd > 5.6 ? [`LCD1604_OVERVOLTAGE (${vdd.toFixed(1)}V)`] : [],
      };
    } else if (comp.catalogId === 'oled-096-i2c') {
      const vcc = pinV(comp.id, 'VCC') - pinV(comp.id, 'GND');
      const vccOk = isSupplyConnected(comp.id, 'VCC', 'GND') && vcc >= 2.8 && vcc <= 5.6;
      const autoSync = cfgBool(cfg, 'autoDisplayConnected', true);
      const backlightPref = cfgBool(cfg, 'backlightOn', true);

      // Phase 16 Strict Role-Matched I2C Bus Check (ZERO shortcuts!):
      // Requires OLED SDA -> MCU SDA/A4/D21 AND OLED SCL -> MCU SCL/A5/D22 on distinct connected nets!
      const sdaNet = pinNet(comp.id, 'SDA');
      const sclNet = pinNet(comp.id, 'SCL');
      const i2cDistinct = Boolean(
        sdaNet &&
          sclNet &&
          isPinConnected(comp.id, 'SDA') &&
          isPinConnected(comp.id, 'SCL') &&
          sdaNet !== sclNet
      );
      let connectedMcu: PoweredMcuInfo | null = null;
      if (vccOk && i2cDistinct && sdaNet && sclNet) {
        for (const mcu of poweredMcus.values()) {
          const hasDedicatedI2c = mcu.i2cSdaNets.size > 0 && mcu.i2cSclNets.size > 0;
          const roleMatched = hasDedicatedI2c
            ? mcu.i2cSdaNets.has(sdaNet) && mcu.i2cSclNets.has(sclNet)
            : mcu.signalNets.has(sdaNet) && mcu.signalNets.has(sclNet);
          if (roleMatched) {
            connectedMcu = mcu;
            break;
          }
        }
      }

      const displayOn = vccOk && backlightPref && connectedMcu !== null;

      if (!displayOn || !connectedMcu) {
        telemetry[comp.id] = {
          powered: false,
          leds: [],
          oledData: {
            header: '',
            statusBadge: '',
            primaryText: '',
            footerText: '',
            sparkline: [],
          },
          statusTextFa: !vccOk ? 'خاموش (VCC/GND)' : 'خاموش (بدون باس I2C)',
          statusTextEn: !vccOk ? 'OLED OFF (3.3–5V)' : 'OLED OFF (No I2C)',
          faults: vcc > 5.6 ? [`OLED_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
        };
        continue;
      }

      const mcuSonar =
        liveSonarList.find((s) => s.powered && sharesAllDistinctNets(connectedMcu!.signalNets, s.signalNets, 2)) ?? null;
      const mcuDht =
        liveDhtList.find((s) => s.powered && sharesAnyNet(connectedMcu!.signalNets, s.signalNets)) ?? null;
      const mcuSoil =
        liveSoilList.find((s) => s.powered && sharesAnyNet(connectedMcu!.signalNets, s.signalNets)) ?? null;
      const mcuRfid =
        liveRfidList.find(
          (s) => s.powered && s.spiAllConnected && sharesAllDistinctNets(connectedMcu!.signalNets, s.signalNets, 4)
        ) ?? null;

      let header = connectedMcu.label;
      let statusBadge = 'I2C OK';
      let primaryText = 'READY';
      let footerText = 'NO SENSOR WIRED';

      const prevSpark = prevTelemetry?.[comp.id]?.oledData?.sparkline ?? [];
      const sparkline = prevSpark.length > 0 ? [...prevSpark] : [];

      if (!autoSync) {
        header = cfgStr(cfg, 'customLine1', connectedMcu.label);
        statusBadge = 'I2C 0x3C';
        primaryText = cfgStr(cfg, 'customLine2', '');
        footerText = cfgStr(cfg, 'customLine3', '');
      } else if (connectedMcu.customOledData) {
        header = connectedMcu.customOledData.header;
        statusBadge = connectedMcu.customOledData.statusBadge;
        primaryText = connectedMcu.customOledData.primaryText;
        footerText = connectedMcu.customOledData.footerText;
        sparkline.splice(0, sparkline.length, ...connectedMcu.customOledData.sparkline);
      } else if (connectedMcu.program === 'rfid-lock') {
        header = 'RFID ACCESS';
        if (mcuRfid) {
          const isAuth = mcuRfid.cardState === 'authorized';
          const isUnknown = mcuRfid.cardState === 'unknown';
          statusBadge = isAuth ? 'UNLOCK' : isUnknown ? 'DENY!' : 'LOCK';
          primaryText = isAuth ? 'GRANTED' : isUnknown ? 'DENIED' : 'LOCKED';
          footerText = isAuth
            ? `${mcuRfid.uid ?? ''} 90°`
            : isUnknown
              ? `${mcuRfid.uid ?? ''} 0°`
              : 'TAP RFID CARD';
        } else {
          statusBadge = 'NO TAG';
          primaryText = 'NO SENSOR';
          footerText = 'CHECK RC522';
          sparkline.length = 0;
        }
      } else if (connectedMcu.program === 'ultrasonic-alarm') {
        header = 'PROXIMITY ALERT';
        if (mcuSonar) {
          if (mcuSonar.distCm === null) {
            statusBadge = 'CLEAR';
            primaryText = 'NO TARGET';
            footerText = 'OUT OF RANGE';
            sparkline.length = 0;
          } else {
            const alarm = mcuSonar.distCm < 25;
            statusBadge = alarm ? 'ALARM!' : 'CLEAR';
            primaryText = `${mcuSonar.distCm.toFixed(1)} cm`;
            const normDist = Math.max(0.08, Math.min(0.95, 1 - Math.min(mcuSonar.distCm, 120) / 120));
            if (sparkline.length === 0) {
              sparkline.push(normDist, normDist, normDist);
            } else if (Math.abs(normDist - sparkline[sparkline.length - 1]) > 0.015) {
              sparkline.push(Number(normDist.toFixed(3)));
              if (sparkline.length > 24) sparkline.shift();
            }
            footerText = alarm ? 'OBJECT <25cm BUZZ!' : 'SAFE RANGE >25cm';
          }
        } else {
          statusBadge = 'OFFLINE';
          primaryText = 'NO SENSOR';
          footerText = 'CHECK HC-SR04';
          sparkline.length = 0;
        }
      } else if (mcuDht) {
        header = connectedMcu.label;
        statusBadge = 'LIVE';
        primaryText = `${mcuDht.tempC.toFixed(1)}°C   ${Math.round(mcuDht.humPct)}% RH`;
        const normTemp = Math.max(0.08, Math.min(0.95, (mcuDht.tempC + 10) / 70));
        if (sparkline.length === 0) {
          sparkline.push(normTemp, normTemp, normTemp);
        } else if (Math.abs(normTemp - sparkline[sparkline.length - 1]) > 0.015) {
          sparkline.push(Number(normTemp.toFixed(3)));
          if (sparkline.length > 24) sparkline.shift();
        }
        footerText = mcuSoil
          ? `SOIL: ${Math.round(mcuSoil.moisturePct)}% | DHT22`
          : mcuSonar
            ? mcuSonar.distCm !== null
              ? `DIST: ${Math.round(mcuSonar.distCm)}cm | DHT22`
              : 'NO TARGET | DHT22'
            : 'DHT22 • I2C 0x3C';
      } else if (mcuSonar) {
        header = 'HC-SR04 SONAR';
        if (mcuSonar.distCm === null) {
          statusBadge = 'CLEAR';
          primaryText = 'NO TARGET';
          footerText = 'OUT OF RANGE';
        } else {
          statusBadge = mcuSonar.distCm < 25 ? 'NEAR!' : 'LIVE';
          primaryText = `${mcuSonar.distCm.toFixed(1)} cm`;
          footerText = `ECHO ${Math.round(mcuSonar.echoUs)}us • LIVE`;
        }
      } else if (mcuRfid) {
        header = 'RFID ACCESS';
        statusBadge = mcuRfid.cardState === 'authorized' ? 'AUTH' : 'SCAN';
        primaryText = mcuRfid.cardState === 'authorized' ? 'GRANTED' : (mcuRfid.uid ?? 'SCAN TAG');
        footerText = mcuRfid.cardState === 'authorized' ? 'A4:7F:12:9C OK' : 'MFRC522 13.56MHz';
      }

      telemetry[comp.id] = {
        powered: true,
        leds: [],
        oledData: {
          header,
          statusBadge,
          primaryText,
          footerText,
          sparkline,
        },
        statusTextFa: primaryText,
        statusTextEn: primaryText,
        faults: vcc > 5.6 ? [`OLED_OVERVOLTAGE (${vcc.toFixed(1)}V)`] : [],
      };
    }
  }

  return {
    pinDrives,
    relayContacts,
    telemetry,
    netPwmInfo,
    preferredGroundNet,
    burnouts,
  };
}
