import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  COMP_ENDPOINT_BOARD_ID,
  DEVICE_CATALOG,
  IOT_CATEGORIES,
  getCatalogDevice,
  getCatalogGroup,
  getDefaultIotConfig,
  isIotCategory,
  isIotDeviceId,
  makeComponentPinEndpoint,
  makeHoleKey,
  parseComponentPinEndpoint,
  resolveRigidPinHoles,
  compileNetlist,
  createSimulationSignalProvider,
  computeRigolWaveformMeasurements,
  serializeVclab,
  parseVclab,
  ArduinoUnoSimulator,
  Esp32DevKitSimulator,
  RfidRc522Model,
  Dht22Model,
  SoilMoistureModel,
  Lcd16x4Model,
  Oled096Model,
  Hcsr04Model,
  PirHcsr501Model,
  ServoSg90Model,
  Relay1ChModel,
  Buzzer5VModel,
  Oled128x64Framebuffer,
  Lcd16x4DotMatrix,
  FONT_5X8,
  OLED_CANVAS_WIDTH,
  OLED_CANVAS_HEIGHT,
  LCD_CANVAS_WIDTH,
  LCD_CANVAS_HEIGHT,
  populateOled128x64,
  populateLcd16x4,
  renderLcd16x4Canvas,
  renderOled096Canvas,
} from '../src/core';
import type { AssetManifest } from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

const MANIFEST_PATH = path.resolve(__dirname, '../public/models/asset-manifest.json');

function createMockCanvasCtx(width = 512, height = 256): CanvasRenderingContext2D {
  const noop = () => {};
  return {
    canvas: { width, height },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    save: noop,
    restore: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
  } as unknown as CanvasRenderingContext2D;
}

describe('Phase 5 Embedded & IoT Architecture (12 Modules, Universal Sockets, Live MNA Co-Sim)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('registers all 20 IoT/sensor/display/actuator devices under dedicated IoT categories and matches asset-manifest.json pins', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;
    const iotDevices = DEVICE_CATALOG.filter((d) => isIotCategory(d.category));
    expect(iotDevices).toHaveLength(31);
    expect(IOT_CATEGORIES).toEqual(['mcu', 'sensors', 'displays', 'actuators']);

    const coreIotModules = iotDevices.filter((d) => isIotDeviceId(d.id));
    expect(coreIotModules).toHaveLength(12);
    for (const dev of coreIotModules) {
      expect(getCatalogGroup(dev.category)).toBe('iot');
      expect(dev.catalogGroup).toBe('iot');
      expect(getDefaultIotConfig(dev.id)).toBeDefined();

      expect(dev.manifestAssetId, `manifestAssetId missing for ${dev.id}`).toBeDefined();
      const entry = manifest.assets[dev.manifestAssetId!];
      expect(entry, `Manifest entry missing for ${dev.id}`).toBeDefined();
      const manifestPinIds = new Set((entry.pins ?? []).map((p) => p.id));
      for (const pin of dev.pins) {
        expect(manifestPinIds.has(pin.id), `${dev.id} pin ${pin.id} missing in asset-manifest.json`).toBe(true);
      }
    }
  });

  it('snaps ESP32 DevKit V1 cleanly onto breadboard rows B and I, leaving rows A and J open', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const esp32 = getCatalogDevice('esp32-devkit-v1')!;

    const res = resolveRigidPinHoles(bb, 'B20', esp32.pins, 0);
    expect(res.valid).toBe(true);
    expect(res.mappedPins).toHaveLength(30);

    const byPin = Object.fromEntries(res.mappedPins.map((p) => [p.pinId, p.holeId]));
    // Every pin must sit strictly on row B or row I — NEVER A or J
    const rows = new Set(res.mappedPins.map((p) => p.holeId.charAt(0)));
    expect(rows).toEqual(new Set(['B', 'I']));
    expect(byPin['3V3']).toBe('B13');
    expect(byPin['GND_B']).toBe('B14');
    expect(byPin['GND_T']).toBe('I26');
    expect(byPin['D21']).toBe('B23');
    expect(byPin['D22']).toBe('B26');
    expect(byPin['VIN']).toBe('I27');

    // Rotated 180 deg also stays strictly on B & I
    const res180 = resolveRigidPinHoles(bb, 'I20', esp32.pins, 180);
    expect(res180.valid).toBe(true);
    expect(new Set(res180.mappedPins.map((p) => p.holeId.charAt(0)))).toEqual(new Set(['B', 'I']));
  });

  it('evaluates all 12 standalone IoT logic model classes cleanly (MCU, sensors, displays, actuators)', () => {
    // 1. Arduino Uno R3 — Blink & Custom Sketch
    const uno = new ArduinoUnoSimulator('blink');
    const unoTick1 = uno.step(0.1, { GND_1: 0 }, true);
    expect(uno.powered).toBe(true);
    expect(unoTick1.pinDrives['5V']?.driveVoltageV).toBe(5.0);
    expect(unoTick1.pinDrives['D13']?.driveVoltageV).toBe(5.0);
    expect(unoTick1.leds.find((l) => l.nodeName === 'LED_Power')?.on).toBe(true);
    expect(unoTick1.leds.find((l) => l.nodeName === 'LED_Builtin')?.on).toBe(true);
    const unoTick2 = uno.step(0.5, { GND_1: 0 }, true);
    expect(unoTick2.pinDrives['D13']?.driveVoltageV).toBe(0.0);

    // 2. ESP32 DevKit V1
    const esp = new Esp32DevKitSimulator('blink_io2');
    const espTick = esp.step(0.1, {}, true);
    expect(esp.powered).toBe(true);
    expect(espTick.pinDrives['3V3']?.driveVoltageV).toBe(3.3);
    expect(espTick.pinDrives['D2']?.driveVoltageV).toBe(3.3);
    expect(espTick.leds.find((l) => l.nodeName === 'LED_Power')?.on).toBe(true);

    // 3. RFID-RC522
    const rfid = new RfidRc522Model();
    rfid.presentTag('A4:7F:12:9C');
    expect(rfid.isAuthorized()).toBe(true);
    const rfidTick = rfid.step({ '3V3': 3.3, GND: 0, RST: 3.3 });
    expect(rfidTick.pinDrives['IRQ']?.driveVoltageV).toBe(0.0);
    expect(rfidTick.leds.find((l) => l.nodeName === 'LED_Power')?.on).toBe(true);

    // 4. DHT22 (including 40-bit checksum frame!)
    const dht = new Dht22Model();
    dht.temperatureC = 29.4;
    dht.humidityPct = 62.0;
    const frame = dht.encode40BitFrame();
    expect((frame[0] + frame[1] + frame[2] + frame[3]) & 0xff).toBe(frame[4]);
    const dhtTick = dht.step({ VCC: 3.3, GND: 0 });
    expect(dhtTick.pinDrives['DATA']?.driveVoltageV).toBeCloseTo(3.3, 2);

    // 5. Soil Moisture Sensor (dry vs wet threshold + trimpot rotation)
    const soil = new SoilMoistureModel();
    soil.moisturePct = 20;
    soil.threshold = 0.5;
    const soilDry = soil.step({ VCC: 5.0, GND: 0 });
    expect(soilDry.pinDrives['AO']?.driveVoltageV).toBeGreaterThan(3.5);
    expect(soilDry.pinDrives['DO']?.driveVoltageV).toBeCloseTo(5.0, 1);
    expect(soilDry.leds.find((l) => l.nodeName === 'LED_DO')?.on).toBe(false);
    expect(typeof soilDry.rotationsRad?.Pot_Trim_Screw).toBe('number');

    soil.moisturePct = 80;
    const soilWet = soil.step({ VCC: 5.0, GND: 0 });
    expect(soilWet.pinDrives['DO']?.driveVoltageV).toBeLessThan(0.5);
    expect(soilWet.leds.find((l) => l.nodeName === 'LED_DO')?.on).toBe(true);

    // 6. LCD 16x4 Green + Canvas Renderer
    const lcd = new Lcd16x4Model();
    lcd.setLine(0, 'CircuitLoft');
    const lcdTick = lcd.step({ VDD: 5.0, VSS: 0, A: 5.0, K: 0 });
    expect(lcd.backlightOn).toBe(true);
    expect(lcdTick.leds.find((l) => l.nodeName === 'LED_Backlight')?.on).toBe(true);
    expect(() => renderLcd16x4Canvas(createMockCanvasCtx(512, 256), lcd, true)).not.toThrow();

    // 7. OLED 0.96" I2C + Canvas Renderer
    const oled = new Oled096Model();
    oled.pushSample(0.75);
    const oledTick = oled.step({ VCC: 3.3, GND: 0 });
    expect(oledTick.faults).toEqual([]);
    expect(() => renderOled096Canvas(createMockCanvasCtx(256, 128), oled, true)).not.toThrow();

    // 8. HC-SR04 Ultrasonic
    const sonar = new Hcsr04Model();
    sonar.distanceCm = 35.0;
    expect(sonar.getEchoPulseUs()).toBeGreaterThan(1800);
    expect(sonar.getEchoPulseUs()).toBeLessThan(2300);
    const sonarTick = sonar.step({ VCC: 5.0, GND: 0, TRIG: 5.0 });
    expect(sonarTick.pinDrives['ECHO']?.pwmFreqHz).toBe(33);

    // 9. PIR HC-SR501
    const pir = new PirHcsr501Model();
    pir.motionInput = true;
    const pirOn = pir.step(0.05, { VCC: 5.0, GND: 0 });
    expect(pirOn.pinDrives['OUT']?.driveVoltageV).toBeCloseTo(3.3, 1);

    // 10. SG90 Micro Servo
    const servo = new ServoSg90Model();
    servo.setPulseWidthUs(2500); // 180 deg target
    const srvTick = servo.step(0.5, { VCC: 5.0, GND: 0 });
    expect(servo.currentAngleDeg).toBeCloseTo(180, 1);
    expect(srvTick.rotationsRad?.Servo_Horn).toBeCloseTo(Math.PI / 2, 2);

    // 11. 1-Ch 5V Relay Module
    const relay = new Relay1ChModel();
    const relayOn = relay.step({ VCC: 5.0, GND: 0, IN: 5.0 });
    expect(relay.energized).toBe(true);
    expect(relay.getContactResistances()).toEqual({ rComNo: 0.05, rComNc: 1e9 });
    expect(relayOn.leds.find((l) => l.nodeName === 'LED_Relay')?.on).toBe(true);

    // 12. 5V Active Buzzer
    const bz = new Buzzer5VModel();
    const bzOn = bz.step({ VCC: 5.0, GND: 0, IO: 5.0 });
    expect(bzOn.audio?.active).toBe(true);
    expect(bzOn.audio?.frequencyHz).toBe(2400);
    expect(bzOn.leds.find((l) => l.nodeName === 'LED_Active')?.on).toBe(true);
  });

  it('supports universal __comp__ bench-socket wiring, direct RIGOL probing, move/undo, and clean wire pruning', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const rigol = store.addInstrument('inst-rigol-ds1054z', { x: -0.22, z: -0.18 })!;
    expect(rigol).toBeTruthy();

    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.06, 0)!;
    expect(uno).toBeTruthy();
    expect(uno.benchPos).toEqual([-0.15, 0.06]);

    // Move bench component & verify Undo restores previous position
    store.moveBenchComponent(uno.id, -0.12, 0.08, 90);
    expect(useStudioStore.getState().components.find((c) => c.id === uno.id)?.benchPos).toEqual([-0.12, 0.08]);
    expect(useStudioStore.getState().components.find((c) => c.id === uno.id)?.rotationDeg).toBe(90);
    store.undo();
    expect(useStudioStore.getState().components.find((c) => c.id === uno.id)?.benchPos).toEqual([-0.15, 0.06]);

    // Wire Arduino D13 socket -> Breadboard A10 & attach RIGOL CH1 directly to Arduino D13 socket
    const d13Ep = makeComponentPinEndpoint(uno.id, 'D13');
    expect(parseComponentPinEndpoint(d13Ep)).toEqual({ componentId: uno.id, pinId: 'D13' });

    store.setWireStyle('arched');
    store.setWireColor('yellow');
    store.startWireDraft(d13Ep);
    const wire = store.commitWireDraft({ boardId: bb.id, holeId: 'A10' });
    expect(wire).not.toBeNull();

    store.connectRigolProbe(1, { kind: 'hole', boardId: d13Ep.boardId, holeId: d13Ep.holeId });
    store.setRigolTimeScale(100_000);

    // Netlist unifies Arduino D13 socket and breadboard strip A10..E10 with zero shorts
    const sNow = useStudioStore.getState();
    const nl = compileNetlist({
      modules: sNow.modules,
      components: sNow.components,
      wires: sNow.wires,
      instruments: sNow.instruments,
      rigol: sNow.rigol,
    });
    expect(nl.shortCircuits).toEqual([]);
    const d13Key = makeHoleKey(d13Ep.boardId, d13Ep.holeId);
    const bbKey = makeHoleKey(bb.id, 'A10');
    expect(nl.holeToNet[d13Key]).toBeDefined();
    expect(nl.holeToNet[d13Key]).toBe(nl.holeToNet[bbKey]);

    // Step simulation and verify direct socket probe measures Arduino 5V 2Hz Blink wave via RIGOL provider!
    for (let i = 0; i < 4; i++) useStudioStore.getState().stepSimulation(0.05);
    const afterStep = useStudioStore.getState();
    const provider = createSimulationSignalProvider({
      getSimResult: () => afterStep.simResult,
      getNetlist: () => afterStep.netlist,
      getFidelity: () => afterStep.simResult.fidelity,
    });
    const probe = afterStep.rigol.channels[1].probeTarget!;
    const frame = provider.sampleChannel(1, probe, (afterStep.rigol.timeScaleUs * 12) / 1e6, 512, 0);
    const metrics = computeRigolWaveformMeasurements(frame);
    expect(metrics.vpp ?? 0).toBeGreaterThan(3.5);
    expect(metrics.freq ?? 0).toBeGreaterThan(1.0);
    expect(metrics.freq ?? 0).toBeLessThan(3.5);

    // Deleting Arduino cleanly prunes both the __comp__ wire and the RIGOL probe target!
    useStudioStore.getState().removeComponent(uno.id);
    expect(useStudioStore.getState().wires).toHaveLength(0);
    expect(useStudioStore.getState().rigol.channels[1].probeTarget).toBeNull();
  });

  it('reacts live in MNA co-simulation: DHT22 slider -> OLED text, PIR toggle -> Relay & Buzzer, and real SPDT Relay switching', () => {
    // 1. Lab 23: ESP32 + DHT22 + OLED live reactivity
    expect(useStudioStore.getState().autoBuildLab('lab-23-esp32-weather-oled')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);

    const dht = useStudioStore.getState().components.find((c) => c.catalogId === 'sensor-dht22')!;
    const oled = useStudioStore.getState().components.find((c) => c.catalogId === 'oled-096-i2c')!;
    const initialOled = useStudioStore.getState().simResult.iotTelemetry?.[oled.id]?.oledData;
    expect(initialOled?.primaryText).toContain('24.5°C');
    expect(initialOled?.primaryText).toContain('48%');

    useStudioStore.getState().updateIotConfig(dht.id, { temperatureC: 33.8, humidityPct: 72 });
    useStudioStore.getState().stepSimulation(0.05);
    const updatedOled = useStudioStore.getState().simResult.iotTelemetry?.[oled.id]?.oledData;
    expect(updatedOled?.primaryText).toContain('33.8°C');
    expect(updatedOled?.primaryText).toContain('72%');

    // 2. Lab 24: PIR toggle dynamically activates & deactivates Relay + Buzzer through Arduino MNA
    expect(useStudioStore.getState().autoBuildLab('lab-24-arduino-motion-alarm')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const pir = useStudioStore.getState().components.find((c) => c.catalogId === 'sensor-pir-hcsr501')!;
    const relay = useStudioStore.getState().components.find((c) => c.catalogId === 'module-relay-1ch')!;
    const buzzer = useStudioStore.getState().components.find((c) => c.catalogId === 'actuator-buzzer-5v')!;
    expect(useStudioStore.getState().simResult.iotTelemetry?.[relay.id]?.relayClosed).toBe(true);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(true);

    // Clear motion -> Relay drops out and Buzzer silences!
    useStudioStore.getState().updateIotConfig(pir.id, { motionDetected: false });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[relay.id]?.relayClosed).toBe(false);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[buzzer.id]?.buzzerActive).toBe(false);

    // 3. Genuine MNA SPDT Contact Switching: PSU 5V -> Relay COM -> NO -> 1k Resistor -> GND
    useStudioStore.getState().newProject();
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0 })!;
    useStudioStore.getState().addInstrument('inst-matrix-psu', { x: -0.25, z: -0.18 });
    useStudioStore.getState().setPsuVoltage(1, 5);
    useStudioStore.getState().setPsuCurrentLimit(1, 1);
    useStudioStore.getState().togglePsuOutput();
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+5' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-5' });

    const k1 = useStudioStore.getState().placeBenchComponent('module-relay-1ch', 0.14, 0.05)!;
    useStudioStore.getState().startPlacingDevice('res-1k');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E20' });
    const r1 = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E26' })!;

    const wireConnect = (from: { boardId: string; holeId: string }, to: { boardId: string; holeId: string }) => {
      useStudioStore.getState().startWireDraft(from);
      useStudioStore.getState().commitWireDraft(to);
    };
    wireConnect({ boardId: bb.id, holeId: 'T+10' }, makeComponentPinEndpoint(k1.id, 'VCC'));
    wireConnect({ boardId: bb.id, holeId: 'B-10' }, makeComponentPinEndpoint(k1.id, 'GND'));
    wireConnect({ boardId: bb.id, holeId: 'T+15' }, makeComponentPinEndpoint(k1.id, 'COM'));
    wireConnect(makeComponentPinEndpoint(k1.id, 'NO'), { boardId: bb.id, holeId: 'A20' });
    wireConnect({ boardId: bb.id, holeId: 'A26' }, { boardId: bb.id, holeId: 'B-26' });

    // Relay OPEN -> ~0 mA through 1k load
    useStudioStore.getState().stepSimulation(0.05);
    expect(Math.abs(useStudioStore.getState().simResult.components[r1.id]?.currentA ?? 0)).toBeLessThan(1e-5);

    // Energize Relay -> COM↔NO closes (0.05 Ohm) -> ~5.0 mA flows through real MNA!
    useStudioStore.getState().updateIotConfig(k1.id, { manualTest: true });
    useStudioStore.getState().stepSimulation(0.05);
    expect(Math.abs(useStudioStore.getState().simResult.components[r1.id]?.currentA ?? 0)).toBeCloseTo(0.005, 3);
  });

  it('preserves benchPos, iotConfig, and __comp__ socket wires across .vclab save/load round-trip', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-24-arduino-motion-alarm')).toBe(true);
    const project = useStudioStore.getState().exportVclabProject();
    const json = serializeVclab(project);
    const parsed = parseVclab(json);
    expect(parsed.valid).toBe(true);
    expect(parsed.project).toBeDefined();

    useStudioStore.getState().newProject();
    useStudioStore.getState().loadVclabProject(parsed.project!);
    useStudioStore.getState().stepSimulation(0.05);

    const reloaded = useStudioStore.getState();
    const uno = reloaded.components.find((c) => c.catalogId === 'arduino-uno-r3')!;
    const relay = reloaded.components.find((c) => c.catalogId === 'module-relay-1ch')!;
    expect(uno.benchPos).toEqual([-0.145, 0.05]);
    expect(uno.iotConfig?.program).toBe('motion-alarm');
    expect(relay.benchPos).toEqual([0.14, 0.05]);
    expect(
      reloaded.wires.some(
        (w) => w.start.boardId === COMP_ENDPOINT_BOARD_ID || w.end.boardId === COMP_ENDPOINT_BOARD_ID
      )
    ).toBe(true);
    expect(reloaded.simResult.iotTelemetry?.[relay.id]?.relayClosed).toBe(true);
  });

  it('keeps unwired LCD 16x4 and OLED 0.96" strictly OFF/blank, blanks power-only displays without MCU bus, and renders live data only when wired', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const lcd = store.placeBenchComponent('lcd-16x4-green', 0.15, 0.08)!;
    const oled = store.placeRigidComponent('oled-096-i2c', bb.id, 'F47', 0)!;
    expect(lcd).toBeTruthy();
    expect(oled).toBeTruthy();

    // 1. Freshly dropped unwired LCD & OLED MUST be strictly OFF & 100% blank (ZERO phantom text/pixels!)
    const unwiredLcd = useStudioStore.getState().simResult.iotTelemetry?.[lcd.id];
    const unwiredOled = useStudioStore.getState().simResult.iotTelemetry?.[oled.id];
    expect(unwiredLcd?.powered).toBe(false);
    expect(unwiredLcd?.lcdBacklightOn).toBe(false);
    expect((unwiredLcd?.lcdLines ?? []).join('').trim()).toBe('');
    expect(unwiredOled?.powered).toBe(false);
    expect(unwiredOled?.oledData?.header).toBe('');
    expect(unwiredOled?.oledData?.primaryText).toBe('');
    expect(unwiredOled?.oledData?.sparkline).toEqual([]);

    // 2. Wire 5V power ONLY (no MCU data/I2C signal bus):
    //    - LCD powers backlight ON, but screen text MUST stay 100% BLANK!
    //    - OLED without SDA/SCL I2C bus stays strictly OFF & BLANK!
    const uno = useStudioStore.getState().placeBenchComponent('arduino-uno-r3', -0.15, 0.05)!;
    const wire = (a: { boardId: string; holeId: string }, b: { boardId: string; holeId: string }) => {
      useStudioStore.getState().startWireDraft(a);
      useStudioStore.getState().commitWireDraft(b);
    };
    wire(makeComponentPinEndpoint(uno.id, '5V'), { boardId: bb.id, holeId: 'T+4' });
    wire(makeComponentPinEndpoint(uno.id, 'GND1'), { boardId: bb.id, holeId: 'B-4' });
    wire({ boardId: bb.id, holeId: 'T+10' }, makeComponentPinEndpoint(lcd.id, 'VDD'));
    wire({ boardId: bb.id, holeId: 'B-10' }, makeComponentPinEndpoint(lcd.id, 'VSS'));
    wire({ boardId: bb.id, holeId: 'T+47' }, { boardId: bb.id, holeId: 'I47' }); // OLED VCC
    wire({ boardId: bb.id, holeId: 'B-46' }, { boardId: bb.id, holeId: 'I46' }); // OLED GND

    const powerOnlyLcd = useStudioStore.getState().simResult.iotTelemetry?.[lcd.id];
    const powerOnlyOled = useStudioStore.getState().simResult.iotTelemetry?.[oled.id];
    expect(powerOnlyLcd?.powered).toBe(true);
    expect(powerOnlyLcd?.lcdBacklightOn).toBe(true);
    expect((powerOnlyLcd?.lcdLines ?? []).join('').trim()).toBe('');
    expect(powerOnlyOled?.powered).toBe(false);
    expect(powerOnlyOled?.oledData?.primaryText).toBe('');

    // 3. Connect full physical signal buses (RS/E/D4..D7 to LCD, SDA/SCL to OLED) -> BOTH displays light up with live MCU data!
    wire(makeComponentPinEndpoint(uno.id, 'D12'), makeComponentPinEndpoint(lcd.id, 'RS'));
    wire(makeComponentPinEndpoint(uno.id, 'D11'), makeComponentPinEndpoint(lcd.id, 'E'));
    wire(makeComponentPinEndpoint(uno.id, 'D5'), makeComponentPinEndpoint(lcd.id, 'D4'));
    wire(makeComponentPinEndpoint(uno.id, 'D4'), makeComponentPinEndpoint(lcd.id, 'D5'));
    wire(makeComponentPinEndpoint(uno.id, 'D3'), makeComponentPinEndpoint(lcd.id, 'D6'));
    wire(makeComponentPinEndpoint(uno.id, 'D2'), makeComponentPinEndpoint(lcd.id, 'D7'));
    wire(makeComponentPinEndpoint(uno.id, 'SCL'), { boardId: bb.id, holeId: 'J48' });
    wire(makeComponentPinEndpoint(uno.id, 'SDA'), { boardId: bb.id, holeId: 'J49' });

    const wiredLcd = useStudioStore.getState().simResult.iotTelemetry?.[lcd.id];
    const wiredOled = useStudioStore.getState().simResult.iotTelemetry?.[oled.id];
    expect(wiredLcd?.powered).toBe(true);
    expect(wiredLcd?.lcdLines?.[0]).toContain('ARDUINO UNO');
    expect(wiredOled?.powered).toBe(true);
    expect(wiredOled?.oledData?.header).toContain('ARDUINO UNO');
  });

  it('renders TRUE 1-bit binary OLED 128x64 & LCD 16x4 5x8 dot-matrix displays with ZERO ctx.fillText calls', () => {
    // 1. Font ROM completeness (ASCII 32..126 + degree/symbols)
    for (let code = 32; code <= 126; code++) {
      expect(FONT_5X8[String.fromCharCode(code)], `Missing FONT_5X8 glyph for ASCII ${code}`).toHaveLength(8);
    }
    expect(FONT_5X8['°']).toHaveLength(8);
    expect(FONT_5X8['█']).toHaveLength(8);

    // 2. Oled128x64Framebuffer strict binary 0|1 pixels
    const fb = new Oled128x64Framebuffer();
    expect(fb.pixels).toHaveLength(128 * 64);
    fb.drawRect(0, 0, 128, 64, 1);
    fb.drawLine(0, 0, 127, 63, 1);
    fb.drawText(4, 18, '24.5°C', 2, 1);
    fb.drawSparkline(2, 36, 124, 15, [0.2, 0.5, 0.8, 0.4, 0.9]);
    for (let i = 0; i < fb.pixels.length; i++) {
      expect(fb.pixels[i] === 0 || fb.pixels[i] === 1).toBe(true);
    }
    expect(fb.countLitPixels()).toBeGreaterThan(200);

    // Populate from real telemetry & verify BOTH top yellow zone (y<16) and bottom cyan zone (y>=16) have lit pixels
    const populatedOled = populateOled128x64({
      header: 'ESP32 WEATHER',
      statusBadge: 'LIVE',
      primaryText: '24.5°C   48% RH',
      footerText: 'DHT22 • I2C 0x3C',
      sparkline: [0.3, 0.5, 0.7, 0.6, 0.8],
    });
    let yellowLit = 0;
    let cyanLit = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        const px = populatedOled.getPixel(x, y);
        expect(px === 0 || px === 1).toBe(true);
        if (px === 1) {
          if (y < 16) yellowLit++;
          else cyanLit++;
        }
      }
    }
    expect(yellowLit).toBeGreaterThan(100);
    expect(cyanLit).toBeGreaterThan(200);

    // 3. Lcd16x4DotMatrix strict binary 0|1 dots (16 x 4 x 5 x 8 = 2560)
    const lcdMat = populateLcd16x4([
      'ULTRASONIC RADAR',
      'DIST: 35.0 cm   ',
      'ECHO: 2030 us   ',
      'STATUS: CLEAR   ',
    ]);
    expect(lcdMat.dots).toHaveLength(16 * 4 * 5 * 8);
    for (let i = 0; i < lcdMat.dots.length; i++) {
      expect(lcdMat.dots[i] === 0 || lcdMat.dots[i] === 1).toBe(true);
    }
    expect(lcdMat.countLitDots()).toBeGreaterThan(350);

    // 4. Canvas painters MUST NEVER invoke fillText, MUST disable imageSmoothingEnabled, and MUST use strict colors
    const makeStrictNoTextCtx = (width: number, height: number) => {
      const fillStylesUsed = new Set<string>();
      let rectCount = 0;
      const ctx = {
        canvas: { width, height },
        imageSmoothingEnabled: true,
        _fillStyle: '',
        get fillStyle() {
          return this._fillStyle;
        },
        set fillStyle(v: string) {
          this._fillStyle = v;
          fillStylesUsed.add(v);
        },
        fillRect: () => {
          rectCount++;
        },
        fillText: () => {
          throw new Error('FORBIDDEN: ctx.fillText() must NEVER be called by binary pixel display engine!');
        },
      };
      return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx, fillStylesUsed, getRectCount: () => rectCount };
    };

    const oledSpy = makeStrictNoTextCtx(OLED_CANVAS_WIDTH, OLED_CANVAS_HEIGHT);
    renderOled096Canvas(
      oledSpy.ctx,
      {
        header: 'RFID ACCESS',
        statusBadge: 'UNLOCK',
        primaryText: 'GRANTED',
        footerText: 'A4:7F:12:9C 90°',
        sparkline: [0.2, 0.8, 0.8, 0.8],
      },
      true
    );
    expect(oledSpy.raw.imageSmoothingEnabled).toBe(false);
    expect(oledSpy.fillStylesUsed.has('#ffd43b')).toBe(true);
    expect(oledSpy.fillStylesUsed.has('#38d9ff')).toBe(true);
    expect(oledSpy.getRectCount()).toBeGreaterThan(128 * 64);

    const lcdSpy = makeStrictNoTextCtx(LCD_CANVAS_WIDTH, LCD_CANVAS_HEIGHT);
    renderLcd16x4Canvas(
      lcdSpy.ctx,
      {
        lines: ['WEATHER STATION ', 'TEMP: 26.5°C    ', 'HUM : 54% RH    ', 'STATUS: NORMAL  '],
        backlightOn: true,
      },
      true
    );
    expect(lcdSpy.raw.imageSmoothingEnabled).toBe(false);
    expect(lcdSpy.fillStylesUsed.has('#9ac836')).toBe(true);
    expect(lcdSpy.fillStylesUsed.has('#16260b')).toBe(true);
    expect(lcdSpy.getRectCount()).toBeGreaterThan(2560);
  });

  it('drives all 5 Phase 6/14 IoT workflows live (HC-SR04 3D scene-object raycast, Soil Irrigation, RFID Lock, ESP32 Proximity Alarm, Weather LCD)', () => {
    // 1. Lab #16 (HC-SR04 Radar + LCD): Moving/removing real PlacedSceneObject updates LCD 5x8 lines + ECHO us live!
    expect(useStudioStore.getState().autoBuildLab('lab-16-hcsr04-radar-lcd')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const lcd16 = useStudioStore.getState().components.find((c) => c.catalogId === 'lcd-16x4-green')!;
    const targetObj16 = useStudioStore.getState().sceneObjects[0]!;
    expect(targetObj16).toBeDefined();
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd16.id]?.lcdLines?.[1]).toMatch(/\d+\.\d cm/);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd16.id]?.lcdLines?.[3]).toContain('NEAR');

    // Move wall far away (40 cm) -> CLEAR; delete wall -> NO TARGET (never fake 35 cm!)
    useStudioStore.getState().moveSceneObject(targetObj16.id, targetObj16.x, 0.46);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd16.id]?.lcdLines?.[3]).toContain('CLEAR');
    useStudioStore.getState().removeSceneObject(targetObj16.id);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd16.id]?.lcdLines?.[1]).toContain('NO TARGET');

    // 2. Lab #17: Soil Moisture dry -> Relay closes + Pump (DC Motor / LED) active; wet -> Relay opens + OFF
    expect(useStudioStore.getState().autoBuildLab('lab-17-soil-auto-irrigation')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const soil17 = useStudioStore.getState().components.find((c) => c.catalogId === 'sensor-soil-moisture')!;
    const relay17 = useStudioStore.getState().components.find((c) => c.catalogId === 'module-relay-1ch')!;
    const pumpMotor = useStudioStore.getState().components.find((c) => c.catalogId === 'motor-dc-fa130');
    const blueLed = useStudioStore.getState().components.find((c) => c.catalogId === 'led-blue');
    expect(useStudioStore.getState().simResult.iotTelemetry?.[relay17.id]?.relayClosed).toBe(true);
    if (pumpMotor) {
      expect(Math.abs(useStudioStore.getState().simResult.motorStates?.[pumpMotor.id]?.rpm ?? 0)).toBeGreaterThan(1000);
    } else if (blueLed) {
      expect(useStudioStore.getState().simResult.components[blueLed.id]?.ledBrightness ?? 0).toBeGreaterThan(0.25);
    }

    useStudioStore.getState().updateIotConfig(soil17.id, { moisturePct: 78 });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[relay17.id]?.relayClosed).toBe(false);
    if (pumpMotor) {
      expect(Math.abs(useStudioStore.getState().simResult.motorStates?.[pumpMotor.id]?.rpm ?? 0)).toBe(0);
    } else if (blueLed) {
      expect(useStudioStore.getState().simResult.components[blueLed.id]?.ledBrightness ?? 0).toBeLessThan(0.02);
    }

    // 3. Lab #18: RFID authorized -> Servo 90°, Green LED ON, OLED GRANTED; unknown -> Servo 0°, LED OFF, OLED DENIED
    expect(useStudioStore.getState().autoBuildLab('lab-18-rfid-door-lock')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const rfid18 = useStudioStore.getState().components.find((c) => c.catalogId === 'rfid-rc522')!;
    const srv18 = useStudioStore.getState().components.find((c) => c.catalogId === 'actuator-servo-sg90')!;
    const oled18 = useStudioStore.getState().components.find((c) => c.catalogId === 'oled-096-i2c')!;
    const greenLed = useStudioStore.getState().components.find((c) => c.catalogId === 'led-green')!;
    expect(useStudioStore.getState().simResult.iotTelemetry?.[srv18.id]?.servoAngleDeg).toBe(90);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[oled18.id]?.oledData?.primaryText).toBe('GRANTED');
    expect(useStudioStore.getState().simResult.components[greenLed.id]?.ledBrightness ?? 0).toBeGreaterThan(0.3);

    useStudioStore.getState().updateIotConfig(rfid18.id, { cardPresent: 'unknown' });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[srv18.id]?.servoAngleDeg).toBe(0);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[oled18.id]?.oledData?.primaryText).toBe('DENIED');
    expect(useStudioStore.getState().simResult.components[greenLed.id]?.ledBrightness ?? 0).toBeLessThan(0.02);

    // 4. Lab #19: ESP32 Proximity Alarm -> near cube (<25cm) fires Buzzer + Yellow LED + OLED ALARM!; moving cube far clears all!
    expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const cube19 = useStudioStore.getState().sceneObjects[0]!;
    const bz19 = useStudioStore.getState().components.find((c) => c.catalogId === 'actuator-buzzer-5v')!;
    const oled19 = useStudioStore.getState().components.find((c) => c.catalogId === 'oled-096-i2c')!;
    const yellowLed = useStudioStore.getState().components.find((c) => c.catalogId === 'led-yellow')!;
    expect(cube19).toBeDefined();
    expect(useStudioStore.getState().simResult.iotTelemetry?.[bz19.id]?.buzzerActive).toBe(true);
    expect(useStudioStore.getState().simResult.components[yellowLed.id]?.ledBrightness ?? 0).toBeGreaterThan(0.25);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[oled19.id]?.oledData?.statusBadge).toBe('ALARM!');

    useStudioStore.getState().moveSceneObject(cube19.id, cube19.x, 0.52);
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[bz19.id]?.buzzerActive).toBe(false);
    expect(useStudioStore.getState().simResult.components[yellowLed.id]?.ledBrightness ?? 0).toBeLessThan(0.02);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[oled19.id]?.oledData?.statusBadge).toBe('CLEAR');

    // 5. Lab #20: Arduino Weather LCD -> 26.5°C normal (buzzer quiet); 38.5°C triggers OVERHEAT! + Buzzer ON!
    expect(useStudioStore.getState().autoBuildLab('lab-20-arduino-lcd-weather-station')).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const dht20 = useStudioStore.getState().components.find((c) => c.catalogId === 'sensor-dht22')!;
    const lcd20 = useStudioStore.getState().components.find((c) => c.catalogId === 'lcd-16x4-green')!;
    const bz20 = useStudioStore.getState().components.find((c) => c.catalogId === 'actuator-buzzer-5v')!;
    expect(useStudioStore.getState().simResult.iotTelemetry?.[bz20.id]?.buzzerActive).toBe(false);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd20.id]?.lcdLines?.[3]).toContain('NORMAL');

    useStudioStore.getState().updateIotConfig(dht20.id, { temperatureC: 38.5 });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[bz20.id]?.buzzerActive).toBe(true);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[lcd20.id]?.lcdLines?.[3]).toContain('OVERHEAT');
  });

  it('enforces real physical MCU power (OFF when unplugged, USB 5V, external MATRIX PSU VIN/5V, and >16V/>12V over-voltage burnout)', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    store.addInstrument('inst-matrix-psu', { x: -0.25, z: -0.18 });
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;

    // Wire a red LED + 220Ω resistor on Arduino D13 -> GND1
    useStudioStore.getState().startPlacingDevice('res-220');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E16' });
    useStudioStore.getState().startPlacingDevice('led-red');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'D16' });
    const led = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D20' })!;

    const wire = (a: { boardId: string; holeId: string }, b: { boardId: string; holeId: string }) => {
      useStudioStore.getState().startWireDraft(a);
      useStudioStore.getState().commitWireDraft(b);
    };
    wire(makeComponentPinEndpoint(uno.id, 'D13'), { boardId: bb.id, holeId: 'A10' });
    wire({ boardId: bb.id, holeId: 'A20' }, makeComponentPinEndpoint(uno.id, 'GND1'));

    // 1. Default USB powered -> powerSource === 'usb', LED lights up!
    useStudioStore.getState().stepSimulation(0.05);
    let unoTel = useStudioStore.getState().simResult.iotTelemetry?.[uno.id];
    expect(unoTel?.powered).toBe(true);
    expect(unoTel?.powerSource).toBe('usb');
    expect(unoTel?.supplyVoltageV).toBe(5);
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.3);

    // 2. Unplug USB with no external supply -> MCU completely OFF!
    useStudioStore.getState().updateIotConfig(uno.id, { usbPowered: false });
    useStudioStore.getState().stepSimulation(0.05);
    unoTel = useStudioStore.getState().simResult.iotTelemetry?.[uno.id];
    expect(unoTel?.powered).toBe(false);
    expect(unoTel?.powerSource).toBe('none');
    expect(unoTel?.supplyVoltageV).toBe(0);
    expect(unoTel?.leds.find((l) => l.nodeName === 'LED_Power')?.on).toBe(false);
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeLessThan(0.02);

    // 3. Connect external MATRIX PSU CH1 (9.0 V) to VIN + GND2 -> Arduino powers ON via VIN & blinks D13!
    useStudioStore.getState().setPsuVoltage(1, 9.0);
    useStudioStore.getState().setPsuCurrentLimit(1, 1.0);
    useStudioStore.getState().togglePsuOutput(); // Output ON
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+5' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-5' });
    wire({ boardId: bb.id, holeId: 'T+10' }, makeComponentPinEndpoint(uno.id, 'VIN'));
    wire({ boardId: bb.id, holeId: 'B-10' }, makeComponentPinEndpoint(uno.id, 'GND2'));

    useStudioStore.getState().stepSimulation(0.05);
    unoTel = useStudioStore.getState().simResult.iotTelemetry?.[uno.id];
    expect(unoTel?.powered).toBe(true);
    expect(unoTel?.powerSource).toBe('vin');
    expect(unoTel?.supplyVoltageV ?? 0).toBeCloseTo(9.0, 0);
    expect(unoTel?.leds.find((l) => l.nodeName === 'LED_Power')?.on).toBe(true);
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.3);

    // 4. Crank MATRIX PSU to 20.0 V (> 16 V max on Arduino VIN) -> permanent over-voltage BURNOUT!
    useStudioStore.getState().setPsuVoltage(1, 20.0);
    const burnRes = useStudioStore.getState().stepSimulation(0.05);
    expect(burnRes.components[uno.id]?.burnedOut).toBe(true);
    expect(burnRes.components[uno.id]?.burnReason).toBe('overvoltage');
    expect(burnRes.newlyBurnedIds).toContain(uno.id);
    expect(burnRes.iotTelemetry?.[uno.id]?.powered).toBe(false);
    expect(burnRes.iotTelemetry?.[uno.id]?.powerSource).toBe('none');

    // Even after lowering PSU back to 9 V, burned MCU stays dead until repaired!
    useStudioStore.getState().setPsuVoltage(1, 9.0);
    const deadRes = useStudioStore.getState().stepSimulation(0.05);
    expect(deadRes.components[uno.id]?.burnedOut).toBe(true);
    expect(deadRes.iotTelemetry?.[uno.id]?.powered).toBe(false);

    // Repairing the MCU revives it cleanly on 9 V VIN!
    useStudioStore.getState().repairComponent(uno.id);
    const revivedRes = useStudioStore.getState().stepSimulation(0.05);
    expect(revivedRes.components[uno.id]?.burnedOut).toBe(false);
    expect(revivedRes.iotTelemetry?.[uno.id]?.powered).toBe(true);
    expect(revivedRes.iotTelemetry?.[uno.id]?.powerSource).toBe('vin');

    // 5. ESP32 DevKit V1 physical power & >12V VIN over-voltage burnout
    useStudioStore.getState().newProject();
    const bb2 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0 })!;
    useStudioStore.getState().addInstrument('inst-matrix-psu', { x: -0.25, z: -0.18 });
    const esp = useStudioStore.getState().placeRigidComponent('esp32-devkit-v1', bb2.id, 'B20', 0)!;
    useStudioStore.getState().updateIotConfig(esp.id, { usbPowered: false });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[esp.id]?.powered).toBe(false);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[esp.id]?.powerSource).toBe('none');

    // Power ESP32 via external 5V on VIN (I27 -> row J27) + GND_T (I26 -> row J26)
    useStudioStore.getState().setPsuVoltage(1, 5.0);
    useStudioStore.getState().togglePsuOutput();
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'J27' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'J26' });
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[esp.id]?.powered).toBe(true);
    expect(useStudioStore.getState().simResult.iotTelemetry?.[esp.id]?.powerSource).toBe('vin');

    // Over-voltage 15V on ESP32 VIN (> 12V max) -> burns out!
    useStudioStore.getState().setPsuVoltage(1, 15.0);
    const espBurn = useStudioStore.getState().stepSimulation(0.05);
    expect(espBurn.components[esp.id]?.burnedOut).toBe(true);
    expect(espBurn.components[esp.id]?.burnReason).toBe('overvoltage');
    expect(espBurn.iotTelemetry?.[esp.id]?.powered).toBe(false);
  });

  it('re-simulates circuit & active lab INSTANTLY when lifting (startMovingComponent), cancelling (Esc), or deleting a resistor/sensor/MCU', () => {
    // 1. Lab #21: Arduino + 330Ω + Red LED + RIGOL
    expect(useStudioStore.getState().autoBuildLab('lab-21-arduino-blink')).toBe(true);
    const initialEval = useStudioStore.getState().evaluateActiveLab();
    expect(initialEval?.passed).toBe(true);

    const r1 = useStudioStore.getState().components.find((c) => c.catalogId === 'res-330')!;
    const led = useStudioStore.getState().components.find((c) => c.catalogId === 'led-red')!;
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.2);

    // Lift R1 off the breadboard -> IMMEDIATELY opens circuit & fails active lab (NO manual stepSimulation!)
    useStudioStore.getState().startMovingComponent(r1.id);
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeLessThan(0.02);
    expect(Math.abs(useStudioStore.getState().simResult.components[led.id]?.currentA ?? 0)).toBeLessThan(1e-4);
    expect(useStudioStore.getState().lastLabEval?.passed).toBe(false);

    // Press Esc (cancelActiveDraft) -> IMMEDIATELY seats R1 back, lights LED & passes lab again!
    useStudioStore.getState().cancelActiveDraft();
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeGreaterThan(0.2);
    expect(useStudioStore.getState().lastLabEval?.passed).toBe(true);

    // Delete R1 -> IMMEDIATELY turns LED OFF & invalidates active lab evaluation!
    useStudioStore.getState().removeComponent(r1.id);
    expect(useStudioStore.getState().simResult.components[led.id]?.ledBrightness ?? 0).toBeLessThan(0.02);
    expect(useStudioStore.getState().lastLabEval?.passed).toBe(false);

    // 2. Lab #16: Ultrasonic + LCD -> deleting SONAR1 immediately drops live distance -> "NO SENSOR"!
    expect(useStudioStore.getState().autoBuildLab('lab-16-hcsr04-radar-lcd')).toBe(true);
    const sonar = useStudioStore.getState().components.find((c) => c.catalogId === 'sensor-hcsr04')!;
    const mcu = useStudioStore.getState().components.find((c) => c.catalogId === 'arduino-uno-r3')!;
    const lcd = useStudioStore.getState().components.find((c) => c.catalogId === 'lcd-16x4-green')!;
    expect((useStudioStore.getState().simResult.iotTelemetry?.[lcd.id]?.lcdLines ?? []).join(' ')).toMatch(/\d+\.\d cm/);

    useStudioStore.getState().removeComponent(sonar.id);
    const afterSonarDelete = (useStudioStore.getState().simResult.iotTelemetry?.[lcd.id]?.lcdLines ?? []).join(' ');
    expect(afterSonarDelete).not.toMatch(/\d+\.\d cm/);
    expect(afterSonarDelete).toContain('NO SENSOR');

    // Deleting MCU1 immediately powers LCD1 100% OFF & blank!
    useStudioStore.getState().removeComponent(mcu.id);
    const afterMcuDelete = useStudioStore.getState().simResult.iotTelemetry?.[lcd.id];
    expect(afterMcuDelete?.powered).toBe(false);
    expect((afterMcuDelete?.lcdLines ?? []).join('').trim()).toBe('');
  });

  it('Phase 16 Strict Zero-Shortcut Physics: cutting ANY LCD 16x4 bus pin, ANY RFID SPI line, or swapping OLED I2C immediately breaks comms', () => {
    // 1. Strict 6-pin LCD 16x4 (Lab #16): cutting ANY ONE of RS, E, D4, D5, D6, D7 immediately blanks LCD!
    for (const pin of ['RS', 'E', 'D4', 'D5', 'D6', 'D7']) {
      expect(useStudioStore.getState().autoBuildLab('lab-16-hcsr04-radar-lcd')).toBe(true);
      const s0 = useStudioStore.getState();
      const lcd = s0.components.find((c) => c.catalogId === 'lcd-16x4-green')!;
      expect((s0.simResult.iotTelemetry?.[lcd.id]?.lcdLines ?? []).join(' ')).toContain('ULTRASONIC');

      const pinEp = `${lcd.id}:${pin}`;
      const busWire = s0.wires.find(
        (w) =>
          (w.start.boardId === '__comp__' && w.start.holeId === pinEp) ||
          (w.end.boardId === '__comp__' && w.end.holeId === pinEp)
      )!;
      expect(busWire, `Lab #16 LCD ${pin} wire`).toBeDefined();
      useStudioStore.getState().removeWire(busWire.id);
      const after = useStudioStore.getState().stepSimulation(0.05);
      expect(
        (after.iotTelemetry?.[lcd.id]?.lcdLines ?? []).join('').trim(),
        `Cutting LCD ${pin} must immediately blank LCD`
      ).toBe('');
    }

    // 2. Strict 4-pin SPI RFID RC522 (Lab #18): cutting ANY ONE of SDA, SCK, MOSI, MISO stops card auth!
    for (const pin of ['SDA', 'SCK', 'MOSI', 'MISO']) {
      expect(useStudioStore.getState().autoBuildLab('lab-18-rfid-door-lock')).toBe(true);
      const s0 = useStudioStore.getState();
      const rfid = s0.components.find((c) => c.catalogId === 'rfid-rc522')!;
      const oled = s0.components.find((c) => c.catalogId === 'oled-096-i2c')!;
      expect(s0.simResult.iotTelemetry?.[oled.id]?.oledData?.primaryText).toContain('GRANTED');

      const pinEp = `${rfid.id}:${pin}`;
      const spiWire = s0.wires.find(
        (w) =>
          (w.start.boardId === '__comp__' && w.start.holeId === pinEp) ||
          (w.end.boardId === '__comp__' && w.end.holeId === pinEp)
      )!;
      expect(spiWire, `Lab #18 RC522 SPI ${pin} wire`).toBeDefined();
      useStudioStore.getState().removeWire(spiWire.id);
      const after = useStudioStore.getState().stepSimulation(0.05);
      expect(
        after.iotTelemetry?.[oled.id]?.oledData?.primaryText,
        `Cutting RC522 SPI ${pin} must immediately block tag auth`
      ).toBe('NO SENSOR');
    }

    // 3. Strict role-matched OLED I2C: swapping SDA & SCL turns OLED OFF!
    useStudioStore.getState().newProject();
    const store = useStudioStore.getState();
    const uno = store.placeBenchComponent('arduino-uno-r3', -0.15, 0.05, 0)!;
    const oled = store.placeBenchComponent('oled-096-i2c', 0.12, 0.05, 0)!;
    const wire = (a: { boardId: string; holeId: string }, b: { boardId: string; holeId: string }) => {
      useStudioStore.getState().addWire({ start: a, end: b, style: 'arched', color: 'green', waypoints: [] });
    };
    wire(makeComponentPinEndpoint(uno.id, '5V'), makeComponentPinEndpoint(oled.id, 'VCC'));
    wire(makeComponentPinEndpoint(uno.id, 'GND1'), makeComponentPinEndpoint(oled.id, 'GND'));
    // Intentionally swap SDA <-> SCL!
    wire(makeComponentPinEndpoint(uno.id, 'SDA'), makeComponentPinEndpoint(oled.id, 'SCL'));
    wire(makeComponentPinEndpoint(uno.id, 'SCL'), makeComponentPinEndpoint(oled.id, 'SDA'));
    const swappedRes = useStudioStore.getState().stepSimulation(0.05);
    expect(swappedRes.iotTelemetry?.[oled.id]?.powered).toBe(false);
  });
});
