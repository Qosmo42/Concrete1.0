/**
 * CircuitLoft — Phase 5 Embedded & IoT Modules Catalog (12 Devices)
 *
 * Dedicated IoT categories:
 *  - 'mcu'       (2): Arduino Uno R3, ESP32 DevKit V1
 *  - 'sensors'   (5): RFID-RC522, DHT22, Soil Moisture, HC-SR04, PIR HC-SR501
 *  - 'displays'  (2): LCD 16x4 Green (HD44780), OLED 0.96" I2C (SSD1306)
 *  - 'actuators' (3): SG90 Micro Servo, 1-Ch 5V Relay Module, 5V Active Buzzer
 */

import type { ComponentParameters15, PortSpec } from './contracts';
import type { CatalogDevice } from './catalog';
import type { IotConfigMap } from './types';

const BASE_IOT_P15: ComponentParameters15 = {
  nominalValue: 5.0,
  tolerancePercent: 2,
  seriesResistanceRs: 0.25,
  parallelLeakageR: 1e7,
  maxVoltageV: 5.5,
  maxCurrentA: 0.5,
  parasiticCapF: 12e-12,
  leadInductanceH: 15e-9,
  hfCouplingFactor: 0.1,
  ratedPowerW: 1.0,
  thermalResistanceCPerW: 90,
  thermalCapacitanceJPerC: 0.45,
  maxTempC: 85,
  tempCoeffPpm: 50,
  thermalNoiseFactor: 1.0,
  shotNoiseFactor: 0.2,
  flickerNoiseFactor: 0.15,
};

function p15(ov: Partial<ComponentParameters15>): ComponentParameters15 {
  return { ...BASE_IOT_P15, ...ov };
}

export const IOT_DEVICE_IDS = new Set<string>([
  'arduino-uno-r3',
  'esp32-devkit-v1',
  'rfid-rc522',
  'sensor-dht22',
  'sensor-soil-moisture',
  'lcd-16x4-green',
  'oled-096-i2c',
  'sensor-hcsr04',
  'sensor-pir-hcsr501',
  'actuator-servo-sg90',
  'module-relay-1ch',
  'actuator-buzzer-5v',
]);

export function isIotDeviceId(catalogId: string): boolean {
  return IOT_DEVICE_IDS.has(catalogId);
}

/** Return clean default interactive config for Embedded/IoT modules, optical/thermal sensors & DIP switches */
export function getDefaultIotConfig(catalogId: string): IotConfigMap | undefined {
  switch (catalogId) {
    case 'arduino-uno-r3':
      return { usbPowered: true, program: 'blink' };
    case 'esp32-devkit-v1':
      return { usbPowered: true, program: 'blink' };
    case 'sensor-dht22':
      return { temperatureC: 24.5, humidityPct: 48 };
    case 'sensor-hcsr04':
      return { showBeam: true };
    case 'sensor-ldr-gl5528':
      return { lightLux: 100 };
    case 'sensor-ntc-mf52':
      return { ambientTempC: 25 };
    case 'sw-dip-4':
      return { dipStates: [false, false, false, false] };
    case 'sensor-pir-hcsr501':
      return { motionDetected: false };
    case 'sensor-soil-moisture':
      return { moisturePct: 42, thresholdPct: 50 };
    case 'rfid-rc522':
      return { cardPresent: 'none' };
    case 'lcd-16x4-green':
      return {
        backlightOn: true,
        autoDisplayConnected: true,
        customLine1: 'CIRCUITLOFT 16x4  ',
        customLine2: 'READY FOR MCU   ',
        customLine3: 'WIRE VDD+VSS+SIG',
        customLine4: 'STATUS: ONLINE  ',
      };
    case 'oled-096-i2c':
      return {
        backlightOn: true,
        autoDisplayConnected: true,
        customLine1: 'CIRCUITLOFT OLED',
        customLine2: '24.5°C  48% RH',
        customLine3: 'I2C 0x3C • READY',
      };
    case 'actuator-servo-sg90':
      return { manualTest: false, manualAngleDeg: 90 };
    case 'module-relay-1ch':
      return { manualTest: false };
    case 'actuator-buzzer-5v':
      return { manualTest: false };
    case 'display-7seg-5161as':
    case 'display-7seg-bcd4':
      return { segmentColor: 'red' };
    default:
      return undefined;
  }
}

export function buildIotCatalogDevices(): CatalogDevice[] {
  const unoPins: PortSpec[] = [
    ...['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map((d) => ({
      id: d,
      name: `Digital ${d}`,
      shortLabel: d,
      domain: 'digital' as const,
      direction: 'bidirectional' as const,
    })),
    { id: 'GND_DIG', name: 'Digital GND', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative' },
    { id: 'AREF', name: 'Analog Reference', shortLabel: 'AREF', domain: 'analog', direction: 'input' },
    { id: 'SDA', name: 'I2C SDA', shortLabel: 'SDA', domain: 'digital', direction: 'bidirectional' },
    { id: 'SCL', name: 'I2C SCL', shortLabel: 'SCL', domain: 'digital', direction: 'bidirectional' },
    { id: 'NC', name: 'Not Connected', shortLabel: 'NC', domain: 'analog', direction: 'passive' },
    { id: 'IOREF', name: 'I/O Reference (5V)', shortLabel: 'IOREF', domain: 'analog', direction: 'power', polarity: 'positive' },
    { id: 'RESET', name: 'Active-Low Reset', shortLabel: 'RST', domain: 'digital', direction: 'input' },
    { id: '3V3', name: '3.3V Regulated Out', shortLabel: '3.3V', domain: 'analog', direction: 'power', polarity: 'positive' },
    { id: '5V', name: '5V Regulated Out', shortLabel: '5V', domain: 'analog', direction: 'power', polarity: 'positive' },
    { id: 'GND1', name: 'Ground 1', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative' },
    { id: 'GND2', name: 'Ground 2', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative' },
    { id: 'VIN', name: 'External Power In (7-12V)', shortLabel: 'VIN', domain: 'analog', direction: 'power', polarity: 'positive' },
    ...['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((a) => ({
      id: a,
      name: `Analog In ${a}`,
      shortLabel: a,
      domain: 'analog' as const,
      direction: 'bidirectional' as const,
    })),
  ];

  const esp32Pins: PortSpec[] = [
    ...['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND_T', 'VIN'].map(
      (id, i): PortSpec => ({
        id,
        name: id,
        shortLabel: id === 'GND_T' ? 'GND' : id,
        domain: id === 'VIN' || id === 'GND_T' ? 'analog' : 'digital',
        direction:
          id === 'VIN' || id === 'GND_T'
            ? 'power'
            : id === 'EN' || id === 'VP' || id === 'VN' || id === 'D34' || id === 'D35'
              ? 'input'
              : 'bidirectional',
        pinOffsetCols: i - 7,
        pinOffsetRows: -9,
      })
    ),
    ...['3V3', 'GND_B', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'].map(
      (id, i): PortSpec => ({
        id,
        name: id,
        shortLabel: id === 'GND_B' ? 'GND' : id,
        domain: id === '3V3' || id === 'GND_B' ? 'analog' : 'digital',
        direction: id === '3V3' || id === 'GND_B' ? 'power' : 'bidirectional',
        pinOffsetCols: i - 7,
        pinOffsetRows: 0,
      })
    ),
  ];

  const rfidPins: PortSpec[] = ['SDA', 'SCK', 'MOSI', 'MISO', 'IRQ', 'GND', 'RST', '3V3'].map(
    (id): PortSpec => ({
      id,
      name: id,
      shortLabel: id,
      domain: id === 'GND' || id === '3V3' ? 'analog' : 'digital',
      direction: id === 'GND' || id === '3V3' ? 'power' : id === 'MISO' || id === 'IRQ' ? 'output' : 'input',
    })
  );

  const lcdPins: PortSpec[] = [
    'VSS', 'VDD', 'V0', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K',
  ].map(
    (id): PortSpec => ({
      id,
      name: id,
      shortLabel: id,
      domain: ['VSS', 'VDD', 'V0', 'A', 'K'].includes(id) ? 'analog' : 'digital',
      direction: ['VSS', 'VDD', 'A', 'K'].includes(id)
        ? 'power'
        : id.startsWith('D')
          ? 'bidirectional'
          : 'input',
    })
  );

  return [
    // ==================== 1. MICROCONTROLLERS (2) ====================
    {
      id: 'arduino-uno-r3',
      partNumber: 'ARDUINO UNO R3',
      nameEn: 'Arduino Uno R3 Microcontroller Board',
      nameFa: 'برد میکروکنترلر آردوینو Uno R3',
      descriptionEn:
        'Official 5V ATmega328P 16MHz MCU board with 32 addressable female sockets (D0–D13, 6 PWM, A0–A5, 5V/3.3V/GND), USB-B, Reset button & status LEDs.',
      descriptionFa:
        'برد میکروکنترلر ۵ ولتی ATmega328P با ۳۲ سوکت مادگی مستقیم (D0–D13، ۶ کانال PWM، A0–A5، تغذیه ۵V/3.3V)، کلید Reset و LEDهای وضعیت.',
      category: 'mcu',
      catalogGroup: 'iot',
      packageName: 'PCB-68.6×53.4mm',
      placementMode: 'bench-component',
      designatorPrefix: 'MCU',
      defaultValue: 'ATmega328P 16MHz',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '5V CMOS logic • 14 Digital I/O (6 PWM) • 6× 10-bit ADC • 5V/3.3V rails • USB powered.',
      datasheetSummaryFa: 'منطق ۵ ولت CMOS • ۱۴ پایه دیجیتال (۶ PWM) • ۶ ورودی آنالوگ ۱۰ بیتی • تغذیه مستقیم USB.',
      defaultParams15: p15({ nominalValue: 5.0, maxVoltageV: 12.0, maxCurrentA: 0.5, ratedPowerW: 2.5 }),
      pins: unoPins,
      schematicSymbolId: 'arduino-uno',
      physicalPreviewId: 'arduino-uno',
      glbPath: '/models/arduino_uno_r3.glb',
      manifestAssetId: 'arduino_uno_r3',
      logicModelId: 'ArduinoUnoSimulator',
      assetContract: {
        glbPath: '/models/arduino_uno_r3.glb',
        scale: 1.0,
        bodyNodes: [
          'Uno_PCB',
          'Uno_Hardware_Dark',
          'Uno_Metal_Parts',
          'Btn_Reset',
          'LED_Power',
          'LED_Builtin',
          'LED_TX',
          'LED_RX',
        ],
        leadNodes: [],
        spicePrefix: 'U',
        spiceModel: 'ARDUINO_UNO_R3',
        spicePinOrder: unoPins.map((p) => p.id),
        packageName: 'PCB-68.6x53.4mm',
      },
      keywords: ['arduino', 'uno', 'r3', 'atmega328p', 'mcu', 'microcontroller', 'iot', 'آردوینو', 'میکروکنترلر'],
      specs: { MCU: 'ATmega328P 16MHz', Logic: '5.0V CMOS', Sockets: '32 Pins', PWM: '6 Channels' },
    },
    {
      id: 'esp32-devkit-v1',
      partNumber: 'ESP32 DEVKIT V1',
      nameEn: 'ESP32 DevKit V1 Wi-Fi + BLE (Breadboard 0.9")',
      nameFa: 'برد ESP32 DevKit V1 وای‌فای و بلوتوث (بردبردی)',
      descriptionEn:
        'Dual-core 240MHz Wi-Fi/BLE 3.3V MCU with 30 breadboard-friendly pins spanning rows B & I (leaving rows A & J open for jumper wires).',
      descriptionFa:
        'میکروکنترلر دوهسته‌ای ۲۴۰MHz با وای‌فای و بلوتوث و ۳۰ پایه استاندارد بردبردی روی ردیف‌های B و I (ردیف‌های A و J آزاد برای سیم‌کشی).',
      category: 'mcu',
      catalogGroup: 'iot',
      packageName: 'DIP30-0.9"',
      placementMode: 'multi-pin-rigid',
      straddlesTrench: true,
      designatorPrefix: 'ESP',
      defaultValue: 'ESP32 240MHz 3.3V',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3V logic • Dual-Core 240MHz • Wi-Fi + BLE • 30-Pin 0.9" Pitch (Rows B & I).',
      datasheetSummaryFa: 'منطق ۳٫۳ ولت • دوهسته‌ای ۲۴۰MHz • وای‌فای و بلوتوث • ۳۰ پایه روی ردیف‌های B و I بردبورد.',
      defaultParams15: p15({ nominalValue: 3.3, maxVoltageV: 3.6, maxCurrentA: 0.5, ratedPowerW: 1.8 }),
      pins: esp32Pins,
      schematicSymbolId: 'esp32-devkit',
      physicalPreviewId: 'esp32-devkit',
      glbPath: '/models/esp32_devkit_v1.glb',
      manifestAssetId: 'esp32_devkit_v1',
      logicModelId: 'Esp32DevKitSimulator',
      assetContract: {
        glbPath: '/models/esp32_devkit_v1.glb',
        scale: 1.0,
        bodyNodes: [
          'ESP32_PCB',
          'ESP32_RF_Shield',
          'ESP32_Hardware_Dark',
          'ESP32_USB_Port',
          'Btn_EN',
          'Btn_BOOT',
          'LED_Power',
          'LED_Builtin',
        ],
        leadNodes: ['ESP32_Leads'],
        spicePrefix: 'U',
        spiceModel: 'ESP32_DEVKIT_V1',
        spicePinOrder: esp32Pins.map((p) => p.id),
        packageName: 'DIP30-0.9"',
      },
      keywords: ['esp32', 'wroom', 'wifi', 'ble', 'iot', 'mcu', 'microcontroller', 'ای اس پی', 'وای فای', 'میکروکنترلر'],
      specs: { CPU: 'Dual-Core 240MHz', Logic: '3.3V', Wireless: 'Wi-Fi + BLE', Pitch: 'Rows B & I' },
    },

    // ==================== 2. SENSORS (5) ====================
    {
      id: 'rfid-rc522',
      partNumber: 'RFID-RC522',
      nameEn: 'RFID-RC522 13.56 MHz Contactless Reader',
      nameFa: 'ماژول کارت‌خوان RFID مدل RC522',
      descriptionEn:
        '13.56 MHz ISO14443A/MIFARE RFID reader/writer with integrated spiral PCB antenna, 8-pin SPI header & interactive card tap simulation.',
      descriptionFa:
        'ماژول تشخیص و خواندن تگ و کارت RFID فرکانس ۱۳٫۵۶MHz با آنتن مارپیچ روی برد، رابط ۸ پایه SPI و شبیه‌سازی لمس کارت.',
      category: 'sensors',
      catalogGroup: 'iot',
      packageName: 'PCB-60×40mm',
      placementMode: 'bench-component',
      designatorPrefix: 'RF',
      defaultValue: '13.56 MHz SPI',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3V supply • 13.56 MHz MIFARE UID reader • Active-LOW IRQ & SPI interface.',
      datasheetSummaryFa: 'تغذیه ۳٫۳ ولت • فرکانس ۱۳٫۵۶MHz • تشخیص کارت مجاز/غیرمجاز با خروجی IRQ.',
      defaultParams15: p15({ nominalValue: 3.3, maxVoltageV: 3.6, maxCurrentA: 0.05, ratedPowerW: 0.15 }),
      pins: rfidPins,
      schematicSymbolId: 'rfid-rc522',
      physicalPreviewId: 'rfid-rc522',
      glbPath: '/models/rfid_rc522.glb',
      manifestAssetId: 'rfid_rc522',
      logicModelId: 'RfidRc522Model',
      assetContract: {
        glbPath: '/models/rfid_rc522.glb',
        scale: 1.0,
        bodyNodes: ['RC522_PCB', 'RC522_IC_Header', 'RC522_Crystal', 'LED_Power'],
        leadNodes: ['RC522_Leads'],
        spicePrefix: 'U',
        spiceModel: 'RFID_RC522',
        spicePinOrder: rfidPins.map((p) => p.id),
        packageName: 'PCB-60x40mm',
      },
      keywords: ['rfid', 'rc522', 'mfrc522', 'nfc', 'card', 'sensor', 'iot', 'کارت خوان', 'آر اف آی دی', 'سنسور'],
      specs: { Frequency: '13.56 MHz', Interface: 'SPI (8-Pin)', Supply: '3.3V', Range: '0–5 cm' },
    },
    {
      id: 'sensor-dht22',
      partNumber: 'DHT22 (AM2302)',
      nameEn: 'DHT22 Digital Temperature & Humidity Sensor',
      nameFa: 'سنسور دیجیتال دما و رطوبت DHT22',
      descriptionEn:
        'Calibrated ambient temperature (−40..+80°C) & relative humidity (0..100% RH) 1-Wire digital sensor module with live Inspector sliders.',
      descriptionFa:
        'ماژول دقیق اندازه‌گیری دمای محیط (۴۰- تا ۸۰+ درجه) و رطوبت نسبی (۰ تا ۱۰۰٪) با اسلایدرهای زنده در Inspector.',
      category: 'sensors',
      catalogGroup: 'iot',
      packageName: 'AM2302-3Pin',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'SEN',
      defaultValue: '24.5°C / 48%',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3–5.5V supply • −40..+80°C (±0.5°C) • 0–100% RH (±2%) • 1-Wire DATA.',
      datasheetSummaryFa: 'تغذیه ۳٫۳ تا ۵٫۵ ولت • دقت دما ±۰٫۵ درجه و رطوبت ±۲٪ • رابط دیجیتال تک‌سیمه.',
      defaultParams15: p15({ nominalValue: 48.0, maxVoltageV: 5.5, maxCurrentA: 0.0025, ratedPowerW: 0.02 }),
      pins: [
        { id: 'VCC', name: 'Supply (3.3-5V)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'DATA', name: '1-Wire Digital Data', shortLabel: 'DAT', domain: 'digital', direction: 'bidirectional', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: 1, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'dht22',
      physicalPreviewId: 'dht22',
      glbPath: '/models/sensor_dht22.glb',
      manifestAssetId: 'sensor_dht22',
      logicModelId: 'Dht22Model',
      assetContract: {
        glbPath: '/models/sensor_dht22.glb',
        scale: 1.0,
        bodyNodes: ['DHT22_Body', 'DHT22_Header', 'LED_Power'],
        leadNodes: ['DHT22_Leads'],
        spicePrefix: 'U',
        spiceModel: 'DHT22',
        spicePinOrder: ['VCC', 'DATA', 'GND'],
        packageName: 'AM2302-3Pin',
      },
      keywords: ['dht22', 'dht11', 'am2302', 'humidity', 'temperature', 'weather', 'sensor', 'iot', 'دما', 'رطوبت', 'سنسور'],
      specs: { Temp: '-40..+80°C', Humidity: '0–100% RH', Supply: '3.3–5.5V', Pins: 'VCC/DATA/GND' },
    },
    {
      id: 'sensor-soil-moisture',
      partNumber: 'YL-69 HYGROMETER',
      nameEn: 'Soil Moisture Hygrometer Sensor Module',
      nameFa: 'سنسور رطوبت خاک (هایگرومتر YL-69)',
      descriptionEn:
        'Dual ENIG gold-prong soil moisture sensor with LM393 comparator, rotatable sensitivity trimpot (Pot_Trim_Screw), analog AO & digital DO.',
      descriptionFa:
        'ماژول تشخیص رطوبت خاک با شاخک‌های طلایی، مقایسه‌گر LM393، پیچ تنظیم حساسیت متحرک و خروجی هم‌زمان آنالوگ (AO) و دیجیتال (DO).',
      category: 'sensors',
      catalogGroup: 'iot',
      packageName: 'HYGRO-4Pin',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'MOIST',
      defaultValue: '42% Moisture',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3–5V supply • LM393 comparator + rotatable trimpot • Analog AO + Digital DO + LED.',
      datasheetSummaryFa: 'تغذیه ۳٫۳ تا ۵ ولت • مقایسه‌گر LM393 با پیچ تنظیم آستانه • خروجی AO/DO و LED.',
      defaultParams15: p15({ nominalValue: 42.0, maxVoltageV: 5.5, maxCurrentA: 0.035, ratedPowerW: 0.15 }),
      pins: [
        { id: 'VCC', name: 'Supply (3.3-5V)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'DO', name: 'Digital Threshold Out', shortLabel: 'DO', domain: 'digital', direction: 'output', pinOffsetCols: 1, pinOffsetRows: 0 },
        { id: 'AO', name: 'Analog Moisture Out', shortLabel: 'AO', domain: 'analog', direction: 'output', pinOffsetCols: 2, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'soil-moisture',
      physicalPreviewId: 'soil-moisture',
      glbPath: '/models/sensor_soil_moisture.glb',
      manifestAssetId: 'sensor_soil_moisture',
      logicModelId: 'SoilMoistureModel',
      assetContract: {
        glbPath: '/models/sensor_soil_moisture.glb',
        scale: 1.0,
        bodyNodes: ['Soil_Probe_PCB', 'Soil_Comparator_Body', 'Pot_Trim_Screw', 'Soil_Header', 'LED_Power', 'LED_DO'],
        leadNodes: ['Soil_Leads'],
        spicePrefix: 'U',
        spiceModel: 'SOIL_MOISTURE',
        spicePinOrder: ['VCC', 'GND', 'DO', 'AO'],
        packageName: 'HYGRO-4Pin',
      },
      keywords: ['soil', 'moisture', 'hygrometer', 'water', 'sensor', 'iot', 'رطوبت', 'خاک', 'سنسور'],
      specs: { Outputs: 'AO + DO', Comparator: 'LM393 Trimpot', Supply: '3.3–5V', Pins: '4-Pin' },
    },
    {
      id: 'sensor-hcsr04',
      partNumber: 'HC-SR04',
      nameEn: 'HC-SR04 Ultrasonic Distance Sensor',
      nameFa: 'سنسور فاصله‌سنج اولتراسونیک HC-SR04',
      descriptionEn:
        '40 kHz twin-transducer ultrasonic sonar measuring 2–400 cm via TRIG/ECHO time-of-flight pulses.',
      descriptionFa:
        'سنسور فاصله‌سنج فراصوت ۴۰ کیلوهرتز با دو مبدل آلومینیومی و برد ۲ تا ۴۰۰ سانتی‌متر روی پایه‌های TRIG و ECHO.',
      category: 'sensors',
      catalogGroup: 'iot',
      packageName: 'HCSR04-4Pin',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'SONAR',
      defaultValue: '35 cm',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '5V supply (15mA) • 2–400 cm range • 40 kHz sonar • TRIG/ECHO time-of-flight.',
      datasheetSummaryFa: 'تغذیه ۵ ولت • برد ۲ تا ۴۰۰ سانتی‌متر • پالس زمان پرواز TRIG/ECHO.',
      defaultParams15: p15({ nominalValue: 35.0, maxVoltageV: 5.5, maxCurrentA: 0.02, ratedPowerW: 0.1 }),
      pins: [
        { id: 'VCC', name: '5V Supply', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'TRIG', name: 'Trigger Input', shortLabel: 'TRG', domain: 'digital', direction: 'input', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'ECHO', name: 'Echo Pulse Output', shortLabel: 'ECH', domain: 'digital', direction: 'output', pinOffsetCols: 1, pinOffsetRows: 0 },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: 2, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'hcsr04',
      physicalPreviewId: 'hcsr04',
      glbPath: '/models/sensor_hcsr04.glb',
      manifestAssetId: 'sensor_hcsr04',
      logicModelId: 'Hcsr04Model',
      assetContract: {
        glbPath: '/models/sensor_hcsr04.glb',
        scale: 1.0,
        bodyNodes: ['HCSR04_PCB', 'HCSR04_Transducers', 'HCSR04_Acoustic_Mesh', 'HCSR04_Header'],
        leadNodes: ['HCSR04_Leads'],
        spicePrefix: 'U',
        spiceModel: 'HCSR04',
        spicePinOrder: ['VCC', 'TRIG', 'ECHO', 'GND'],
        packageName: 'HCSR04-4Pin',
      },
      keywords: ['ultrasonic', 'hcsr04', 'distance', 'sonar', 'sensor', 'iot', 'فاصله سنج', 'اولتراسونیک', 'التراسونیک', 'سنسور'],
      specs: { Range: '2–400 cm', Frequency: '40 kHz', Supply: '5V DC', Pins: 'VCC/TRIG/ECHO/GND' },
    },
    {
      id: 'sensor-pir-hcsr501',
      partNumber: 'PIR HC-SR501',
      nameEn: 'HC-SR501 PIR Infrared Motion Detector',
      nameFa: 'سنسور تشخیص حرکت PIR مدل HC-SR501',
      descriptionEn:
        'Passive infrared motion detector with faceted Fresnel dome lens, driving 3.3V HIGH on OUT whenever motion is detected.',
      descriptionFa:
        'سنسور تشخیص حرکت مادون‌قرمز با لنز گنبدی فرنل که هنگام تشخیص حرکت، پایه OUT را ۳٫۳ ولت (HIGH) می‌کند.',
      category: 'sensors',
      catalogGroup: 'iot',
      packageName: 'PIR-3Pin',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'PIR',
      defaultValue: 'Motion 3–7m',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '4.5–20V supply • 3.3V TTL digital OUT HIGH on motion • 120° Fresnel dome.',
      datasheetSummaryFa: 'تغذیه ۵ تا ۲۰ ولت • خروجی دیجیتال ۳٫۳ ولت هنگام حرکت • لنز ۱۲۰ درجه.',
      defaultParams15: p15({ nominalValue: 5.0, maxVoltageV: 20.0, maxCurrentA: 0.065, ratedPowerW: 0.3 }),
      pins: [
        { id: 'VCC', name: 'Supply (5-20V)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'OUT', name: 'Motion Digital Out (3.3V)', shortLabel: 'OUT', domain: 'digital', direction: 'output', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: 1, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'pir-hcsr501',
      physicalPreviewId: 'pir-hcsr501',
      glbPath: '/models/sensor_pir_hcsr501.glb',
      manifestAssetId: 'sensor_pir_hcsr501',
      logicModelId: 'PirHcsr501Model',
      assetContract: {
        glbPath: '/models/sensor_pir_hcsr501.glb',
        scale: 1.0,
        bodyNodes: ['PIR_PCB', 'PIR_Fresnel_Dome', 'PIR_Header'],
        leadNodes: ['PIR_Leads'],
        spicePrefix: 'U',
        spiceModel: 'PIR_HCSR501',
        spicePinOrder: ['VCC', 'OUT', 'GND'],
        packageName: 'PIR-3Pin',
      },
      keywords: ['pir', 'motion', 'infrared', 'hcsr501', 'alarm', 'sensor', 'iot', 'حرکت', 'تشخیص حرکت', 'سنسور'],
      specs: { Detection: '3–7 m (120°)', Output: '3.3V HIGH', Supply: '5–20V DC', Pins: 'VCC/OUT/GND' },
    },

    // ==================== 3. DISPLAYS (2) ====================
    {
      id: 'lcd-16x4-green',
      partNumber: 'LCD 16×4 GREEN',
      nameEn: '16×4 Backlit Green Character LCD (HD44780)',
      nameFa: 'نمایشگر کاراکتری ۱۶×۴ سبز (LCD1604)',
      descriptionEn:
        'Classic 4-row × 16-column yellow-green LED backlit HD44780 character LCD with live 3D CanvasTexture text screen & 16-pin header.',
      descriptionFa:
        'نمایشگر کلاسیک ۴ خط در ۱۶ کاراکتر با نور پس‌زمینه سبز و متن زنده سه‌بعدی برای نمایش اطلاعات آردوینو، ESP32 و سنسورها.',
      category: 'displays',
      catalogGroup: 'iot',
      packageName: 'LCD-1604 (87×60mm)',
      placementMode: 'bench-component',
      designatorPrefix: 'LCD',
      defaultValue: '16×4 Green HD44780',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '5V HD44780 controller • 4×16 dot-matrix chars • Yellow-Green LED backlight • 16-pin.',
      datasheetSummaryFa: 'کنترلر HD44780 ۵ ولت • ۴ خط ۱۶ کاراکتری • نور پس‌زمینه سبز LED.',
      defaultParams15: p15({ nominalValue: 5.0, maxVoltageV: 5.5, maxCurrentA: 0.12, ratedPowerW: 0.6 }),
      pins: lcdPins,
      schematicSymbolId: 'lcd-16x4',
      physicalPreviewId: 'lcd-16x4',
      glbPath: '/models/lcd_16x4_green.glb',
      manifestAssetId: 'lcd_16x4_green',
      logicModelId: 'Lcd16x4Model',
      assetContract: {
        glbPath: '/models/lcd_16x4_green.glb',
        scale: 1.0,
        bodyNodes: ['LCD_PCB', 'LCD_Bezel', 'LED_Backlight', 'Screen_Display', 'LCD_Header'],
        leadNodes: ['LCD_Leads'],
        spicePrefix: 'U',
        spiceModel: 'LCD_16X4',
        spicePinOrder: lcdPins.map((p) => p.id),
        packageName: 'LCD-1604',
      },
      keywords: ['lcd', '16x4', '1604', 'display', 'screen', 'hd44780', 'green', 'iot', 'نمایشگر', 'ال سی دی', 'سبز'],
      specs: { Resolution: '16 chars × 4 lines', Controller: 'HD44780', Backlight: 'Green LED', Pins: '16-Pin' },
    },
    {
      id: 'oled-096-i2c',
      partNumber: 'OLED 0.96" I2C',
      nameEn: '0.96" Clean Glass I2C OLED Display (SSD1306)',
      nameFa: 'نمایشگر شیشه‌ای OLED 0.96 اینچ (I2C)',
      descriptionEn:
        'Ultra-crisp frameless black-glass 0.96" SSD1306 I2C OLED with 4-pin breadboard header (GND/VCC/SCL/SDA) & live vector telemetry display.',
      descriptionFa:
        'نمایشگر شیشه‌ای بسیار باکیفیت OLED 0.96 اینچ با ۴ پایه بردبردی I2C برای نمایش زنده دما، رطوبت و نمودار.',
      category: 'displays',
      catalogGroup: 'iot',
      packageName: 'OLED-0.96 (4-Pin)',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'OLED',
      defaultValue: '0.96" I2C 0x3C',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3–5V supply • I2C 0x3C (4-Pin) • High-contrast cyan/amber vector glass OLED.',
      datasheetSummaryFa: 'تغذیه ۳٫۳ تا ۵ ولت • رابط ۴ پایه I2C آدرس 0x3C • صفحه شیشه‌ای کنتراست بالا.',
      defaultParams15: p15({ nominalValue: 3.3, maxVoltageV: 5.5, maxCurrentA: 0.025, ratedPowerW: 0.1 }),
      pins: [
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'VCC', name: 'Supply (3.3-5V)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'SCL', name: 'I2C Clock', shortLabel: 'SCL', domain: 'digital', direction: 'input', pinOffsetCols: 1, pinOffsetRows: 0 },
        { id: 'SDA', name: 'I2C Data', shortLabel: 'SDA', domain: 'digital', direction: 'bidirectional', pinOffsetCols: 2, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'oled-096',
      physicalPreviewId: 'oled-096',
      glbPath: '/models/oled_096_i2c.glb',
      manifestAssetId: 'oled_096_i2c',
      logicModelId: 'Oled096Model',
      assetContract: {
        glbPath: '/models/oled_096_i2c.glb',
        scale: 1.0,
        bodyNodes: ['OLED_PCB', 'OLED_Glass_Frame', 'Screen_Display', 'OLED_Header'],
        leadNodes: ['OLED_Leads'],
        spicePrefix: 'U',
        spiceModel: 'OLED_096_I2C',
        spicePinOrder: ['GND', 'VCC', 'SCL', 'SDA'],
        packageName: 'OLED-0.96',
      },
      keywords: ['oled', 'ssd1306', 'i2c', 'display', 'screen', 'iot', 'نمایشگر', 'اولد', 'صفحه'],
      specs: { Interface: 'I2C (0x3C)', Supply: '3.3–5V', Panel: '0.96" OLED', Pins: 'GND/VCC/SCL/SDA' },
    },

    // ==================== 4. ACTUATORS & RELAYS (3) ====================
    {
      id: 'actuator-servo-sg90',
      partNumber: 'SERVO SG90',
      nameEn: 'SG90 9g Micro Servo Motor (0–180°)',
      nameFa: 'سروو موتور میکرو SG90 (زاویه ۰ تا ۱۸۰ درجه)',
      descriptionEn:
        'Translucent-blue 9g positional micro servo with live rotating 3D Servo_Horn driven by 50Hz PWM pulses (0.5–2.5ms).',
      descriptionFa:
        'سروو موتور ۹ گرمی با بازوی چرخان زنده سه‌بعدی (Servo_Horn) قابل کنترل با سیگنال PWM بین ۰ تا ۱۸۰ درجه.',
      category: 'actuators',
      catalogGroup: 'iot',
      packageName: 'SG90-3Pin',
      placementMode: 'bench-component',
      designatorPrefix: 'SRV',
      defaultValue: '90° (50Hz PWM)',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '4.8–6V supply • 50Hz PWM (0–180°) • Live rotating 3D Servo_Horn • 1.8 kg·cm torque.',
      datasheetSummaryFa: 'تغذیه ۵ ولت • کنترل PWM فرکانس ۵۰Hz • چرخش زنده بازو از ۰ تا ۱۸۰ درجه.',
      defaultParams15: p15({ nominalValue: 90, maxVoltageV: 6.0, maxCurrentA: 0.55, ratedPowerW: 2.5 }),
      pins: [
        { id: 'GND', name: 'Ground (Brown)', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative' },
        { id: 'VCC', name: '5V Supply (Red)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive' },
        { id: 'PWM', name: 'PWM Control (Orange)', shortLabel: 'PWM', domain: 'digital', direction: 'input' },
      ],
      schematicSymbolId: 'servo-sg90',
      physicalPreviewId: 'servo-sg90',
      glbPath: '/models/actuator_servo_sg90.glb',
      manifestAssetId: 'actuator_servo_sg90',
      logicModelId: 'ServoSg90Model',
      assetContract: {
        glbPath: '/models/actuator_servo_sg90.glb',
        scale: 1.0,
        bodyNodes: ['Servo_Body', 'Servo_Horn', 'Servo_Cable', 'Servo_Header'],
        leadNodes: ['Servo_Leads'],
        spicePrefix: 'M',
        spiceModel: 'SERVO_SG90',
        spicePinOrder: ['GND', 'VCC', 'PWM'],
        packageName: 'SG90-3Pin',
      },
      keywords: ['servo', 'sg90', 'motor', 'pwm', 'actuator', 'iot', 'سروو', 'موتور', 'عملگر'],
      specs: { Angle: '0°–180°', Control: '50Hz PWM', Supply: '4.8–6.0V', Torque: '1.8 kg·cm' },
    },
    {
      id: 'module-relay-1ch',
      partNumber: 'RELAY 1CH 5V',
      nameEn: '1-Channel 5V Opto-Isolated Relay Module',
      nameFa: 'ماژول رله ۱ کاناله ۵ ولت اپتوکوپلردار',
      descriptionEn:
        'Songle 5V 10A/250VAC SPDT relay module with NO/COM/NC screw terminals, optocoupler, live MNA contact switching & PWR/Relay LEDs.',
      descriptionFa:
        'ماژول رله ۵ ولت ۱۰ آمپر با ترمینال‌های NO/COM/NC، کلیدزنی زنده در MNA و چراغ‌های وضعیت تغذیه و تحریک.',
      category: 'actuators',
      catalogGroup: 'iot',
      packageName: 'RELAY-1CH',
      placementMode: 'bench-component',
      designatorPrefix: 'K',
      defaultValue: '5V 10A SPDT',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '5V coil (70mA) • Active-HIGH trigger IN • SPDT contacts COM↔NO/NC (50mΩ on / 1GΩ off).',
      datasheetSummaryFa: 'بوبین ۵ ولت • تحریک دیجیتال IN • کنتاکت‌های SPDT (COM/NO/NC) با تحمل ۱۰ آمپر.',
      defaultParams15: p15({ nominalValue: 5.0, maxVoltageV: 250.0, maxCurrentA: 10.0, ratedPowerW: 0.45 }),
      pins: [
        { id: 'VCC', name: '5V Coil Supply', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive' },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative' },
        { id: 'IN', name: 'Control Trigger', shortLabel: 'IN', domain: 'digital', direction: 'input' },
        { id: 'NO', name: 'Normally Open', shortLabel: 'NO', domain: 'analog', direction: 'passive' },
        { id: 'COM', name: 'Common Contact', shortLabel: 'COM', domain: 'analog', direction: 'passive' },
        { id: 'NC', name: 'Normally Closed', shortLabel: 'NC', domain: 'analog', direction: 'passive' },
      ],
      schematicSymbolId: 'relay-1ch',
      physicalPreviewId: 'relay-1ch',
      glbPath: '/models/module_relay_1ch.glb',
      manifestAssetId: 'module_relay_1ch',
      logicModelId: 'Relay1ChModel',
      assetContract: {
        glbPath: '/models/module_relay_1ch.glb',
        scale: 1.0,
        bodyNodes: ['Relay_PCB', 'Relay_Songle_Cube', 'Relay_Terminal_Opto', 'Relay_Header', 'LED_Power', 'LED_Relay'],
        leadNodes: ['Relay_Leads'],
        spicePrefix: 'K',
        spiceModel: 'RELAY_1CH_5V',
        spicePinOrder: ['VCC', 'GND', 'IN', 'NO', 'COM', 'NC'],
        packageName: 'RELAY-1CH',
      },
      keywords: ['relay', 'songle', 'switch', 'actuator', 'pump', 'iot', 'رله', 'عملگر', 'کلید'],
      specs: { Coil: '5V DC (70mA)', Contacts: '10A 250VAC', Terminals: 'NO/COM/NC', Trigger: 'Digital IN' },
    },
    {
      id: 'actuator-buzzer-5v',
      partNumber: 'BUZZER 5V (KY-012)',
      nameEn: '5V Active Piezo Buzzer Module',
      nameFa: 'ماژول بازر (بیزر) فعال ۵ ولت',
      descriptionEn:
        'Self-oscillating 2.4 kHz active acoustic buzzer module with transistor driver, active green LED & 3-pin breadboard header.',
      descriptionFa:
        'ماژول بازر پیزو فعال ۵ ولت با فرکانس ۲٫۴ کیلوهرتز، LED فعال و ۳ پایه بردبردی برای آلارم و هشدار صوتی.',
      category: 'actuators',
      catalogGroup: 'iot',
      packageName: 'BUZZER-3Pin',
      placementMode: 'multi-pin-rigid',
      designatorPrefix: 'BZ',
      defaultValue: '2.4 kHz 85dB',
      valueEditable: false,
      datasheetKind: 'real',
      datasheetSummaryEn: '3.3–5V supply (25mA) • Internal 2.4 kHz tone • Active LED & acoustic trigger.',
      datasheetSummaryFa: 'تغذیه ۳٫۳ تا ۵ ولت • بوق ۲٫۴ کیلوهرتز • چراغ وضعیت و خروجی صوتی.',
      defaultParams15: p15({ nominalValue: 2400, maxVoltageV: 5.5, maxCurrentA: 0.035, ratedPowerW: 0.18 }),
      pins: [
        { id: 'VCC', name: 'Supply (3.3-5V)', shortLabel: 'VCC', domain: 'analog', direction: 'power', polarity: 'positive', pinOffsetCols: -1, pinOffsetRows: 0 },
        { id: 'IO', name: 'Trigger I/O', shortLabel: 'I/O', domain: 'digital', direction: 'input', pinOffsetCols: 0, pinOffsetRows: 0 },
        { id: 'GND', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', polarity: 'negative', pinOffsetCols: 1, pinOffsetRows: 0 },
      ],
      schematicSymbolId: 'buzzer-5v',
      physicalPreviewId: 'buzzer-5v',
      glbPath: '/models/actuator_buzzer_5v.glb',
      manifestAssetId: 'actuator_buzzer_5v',
      logicModelId: 'Buzzer5VModel',
      assetContract: {
        glbPath: '/models/actuator_buzzer_5v.glb',
        scale: 1.0,
        bodyNodes: ['Buzzer_Body', 'Buzzer_Header', 'LED_Active'],
        leadNodes: ['Buzzer_Leads'],
        spicePrefix: 'LS',
        spiceModel: 'BUZZER_5V',
        spicePinOrder: ['VCC', 'IO', 'GND'],
        packageName: 'BUZZER-3Pin',
      },
      keywords: ['buzzer', 'piezo', 'alarm', 'sound', 'actuator', 'iot', 'بازر', 'بیزر', 'آلارم', 'عملگر'],
      specs: { Frequency: '2.4 kHz', SPL: '85 dB', Supply: '3.3–5V DC', Pins: 'VCC/IO/GND' },
    },
  ];
}
