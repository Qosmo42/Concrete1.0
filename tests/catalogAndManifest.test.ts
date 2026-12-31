import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEVICE_CATALOG,
  getAllCatalogGlbPaths,
  getCatalogDevice,
  getLibraryCatalogDevices,
  searchCatalog,
} from '../src/core/catalog';
import type { AssetManifest } from '../src/core/contracts';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

describe('catalog & asset-manifest.json alignment', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;

  it('references ONLY real non-empty Blender GLBs that exist in public/models/ and asset-manifest.json', () => {
    const manifestByFilename = new Map(
      Object.values(manifest.assets).map((entry) => [entry.filename, entry])
    );

    const glbPaths = getAllCatalogGlbPaths();
    // Phase 48 + Phase 51 + Phase 52 + Phase 53 + Phase 54 RF Antennas + Phase 55 Telecom Instruments:
    // 134 real optimized Blender GLBs across all catalog devices
    expect(glbPaths).toHaveLength(134);
    expect(glbPaths).toContain('/models/rigol_dg1022z.glb');
    expect(glbPaths).toContain('/models/rigol_dsa815_lite.glb');
    expect(glbPaths).toContain('/models/rf_field_meter.glb');
    expect(glbPaths).toContain('/models/opto_dip4_pc817.glb');
    expect(glbPaths).toContain('/models/ic_dip18_lm3914.glb');
    expect(glbPaths).toContain('/models/led_bargraph_10seg.glb');
    expect(glbPaths).toContain('/models/relay_pcb_spdt_5p.glb');
    expect(glbPaths).toContain('/models/solar_cell_mini.glb');
    expect(glbPaths).toContain('/models/peltier_tec1_12706.glb');
    expect(glbPaths).toContain('/models/antenna_helical_433.glb');
    expect(glbPaths).toContain('/models/antenna_whip_telescopic.glb');
    expect(glbPaths).toContain('/models/antenna_rubber_duck_sma.glb');
    expect(glbPaths).toContain('/models/antenna_ferrite_loopstick.glb');
    expect(glbPaths).toContain('/models/antenna_dipole_mini.glb');
    expect(glbPaths).toContain('/models/antenna_patch_24g.glb');
    expect(glbPaths).toContain('/models/cool_pad_to220.glb');
    expect(glbPaths).toContain('/models/cool_pad_board.glb');
    expect(glbPaths).toContain('/models/fan_mini_2010_5v.glb');
    expect(glbPaths).toContain('/models/fan_mini_3010_5v.glb');
    expect(glbPaths).toContain('/models/battery_box_dc.glb');
    expect(glbPaths).toContain('/models/diode_zener_glass.glb');
    expect(glbPaths).toContain('/models/motor_dc_tt_gearbox.glb');
    expect(glbPaths).toContain('/models/motor_stepper_28byj48.glb');
    expect(glbPaths).toContain('/models/motor_bldc_fan_12v.glb');
    expect(glbPaths).toContain('/models/resistor_sip9_array.glb');
    expect(glbPaths).toContain('/models/ic_dip20.glb');
    expect(glbPaths).toContain('/models/crystal_hc49s.glb');
    expect(glbPaths).toContain('/models/power_to220_scr.glb');
    expect(glbPaths).toContain('/models/power_to220_triac.glb');
    expect(glbPaths).toContain('/models/power_to220_igbt.glb');
    expect(glbPaths).toContain('/models/resistor_rf_50ohm.glb');
    expect(glbPaths).toContain('/models/diode_varactor_sod.glb');
    expect(glbPaths).toContain('/models/cap_trimmer_rf.glb');
    expect(glbPaths).toContain('/models/pot_trimpot_3296.glb');
    expect(DEVICE_CATALOG).toHaveLength(231);
    expect(getLibraryCatalogDevices()).toHaveLength(186);

    for (const zenerId of ['diode-1n4733a', 'diode-zener-3v3', 'diode-zener-5v1', 'diode-zener-12v']) {
      const zDev = getCatalogDevice(zenerId)!;
      expect(zDev, `Missing Zener device ${zenerId}`).toBeDefined();
      expect(zDev.glbPath).toBe('/models/diode_zener_glass.glb');
      expect(zDev.assetContract.glbPath).toBe('/models/diode_zener_glass.glb');
      expect(zDev.assetContract.bodyNodes).toEqual(['Diode_Body', 'Diode_Internal_Core']);
      expect(zDev.assetContract.leadNodes).toEqual(['Diode_Lead_Anode', 'Diode_Lead_Cathode']);
    }
    for (const rectId of ['diode-1n4007', 'diode-1n5408', 'diode-1n5819', 'diode-1n5822']) {
      const rDev = getCatalogDevice(rectId)!;
      expect(rDev, `Missing rectifier device ${rectId}`).toBeDefined();
      expect(rDev.glbPath).toBe('/models/diode_do41.glb');
    }

    for (const glbPath of glbPaths) {
      expect(glbPath.startsWith('/models/')).toBe(true);
      const filename = path.basename(glbPath);
      const absFile = path.join(MODELS_DIR, filename);
      expect(fs.existsSync(absFile)).toBe(true);
      expect(fs.statSync(absFile).size).toBeGreaterThan(1024);

      const entry = manifestByFilename.get(filename);
      expect(entry, `Missing manifest entry for ${filename}`).toBeDefined();
    }
  });

  it('matches bodyNodes and leadNodes of every catalog device against asset-manifest.json', () => {
    const manifestByFilename = new Map(
      Object.values(manifest.assets).map((entry) => [entry.filename, entry])
    );

    const seenIds = new Set<string>();
    for (const device of DEVICE_CATALOG) {
      expect(seenIds.has(device.id)).toBe(false);
      seenIds.add(device.id);
      expect(device.nameFa.length).toBeGreaterThan(0);
      expect(device.nameEn.length).toBeGreaterThan(0);

      // Procedural 3D scene objects (obj-cube..obj-wall) have no external GLB
      if (device.placementMode === 'scene-object' || !device.glbPath) continue;

      const filename = path.basename(device.glbPath);
      const entry = manifestByFilename.get(filename)!;
      expect(entry).toBeDefined();

      for (const bn of device.assetContract.bodyNodes) {
        expect(entry.bodyNodeNames, `${device.id} bodyNode ${bn}`).toContain(bn);
      }
      for (const ln of device.assetContract.leadNodes) {
        expect(entry.leadNodeNames, `${device.id} leadNode ${ln}`).toContain(ln);
      }
    }
  });

  it('exposes exact E-B-C pinout for TO-92 BJTs and exact G-D-S pinout for TO-220 MOSFETs', () => {
    for (const bjtId of ['bjt-2n2222a', 'bjt-bc547b', 'bjt-2n3904', 'bjt-2n3906']) {
      const dev = getCatalogDevice(bjtId)!;
      expect(dev).toBeDefined();
      expect(dev.pins.map((p) => p.id)).toEqual(['E', 'B', 'C']);
      expect(dev.assetContract.spicePinOrder).toEqual(['C', 'B', 'E']);
    }

    for (const fetId of ['mosfet-irfz44n', 'mosfet-irf540n']) {
      const dev = getCatalogDevice(fetId)!;
      expect(dev).toBeDefined();
      expect(dev.pins.map((p) => p.id)).toEqual(['G', 'D', 'S']);
      expect(dev.assetContract.spicePinOrder).toEqual(['D', 'G', 'S']);
    }
  });

  it('supports bilingual Persian & English Proteus-style keyword search + category filters', () => {
    expect(searchCatalog('ترانزیستور').length).toBe(28);
    expect(searchCatalog('ترانزیستور', 'all', { libraryOnly: true }).length).toBe(22);
    expect(searchCatalog('2N2222').map((d) => d.id)).toContain('bjt-2n2222a');
    expect(searchCatalog('IRF540').map((d) => d.id)).toContain('mosfet-irf540n');
    expect(searchCatalog('IRLZ44N').map((d) => d.id)).toContain('mosfet-irlz44n');
    expect(searchCatalog('LM741').map((d) => d.id)).toContain('ic-lm741');
    expect(searchCatalog('LM358').map((d) => d.id)).toContain('ic-lm358');
    expect(searchCatalog('INA128').map((d) => d.id)).toContain('ic-ina128');
    expect(searchCatalog('LM317').map((d) => d.id)).toContain('reg-lm317t');
    expect(searchCatalog('1N4007').map((d) => d.id)).toContain('diode-1n4007');
    expect(searchCatalog('MATRIX').map((d) => d.id)).toContain('inst-matrix-psu');
    expect(searchCatalog('APS-500X').map((d) => d.id)).toContain('inst-aps-500x');
    expect(searchCatalog('MU118').map((d) => d.id)).toContain('inst-rolls-mu118');
    const resistorHits = searchCatalog('مقاومت');
    expect(resistorHits.slice(0, 16).every((d) => d.category === 'resistors')).toBe(true);
    expect(searchCatalog('مقاومت', 'resistors')).toHaveLength(22);
    expect(searchCatalog('مقاومت', 'resistors', { libraryOnly: true })).toHaveLength(9);
    const bbHits = searchCatalog('بردبورد');
    expect(bbHits.slice(0, 3).every((d) => d.category === 'structure')).toBe(true);
    expect(searchCatalog('بردبورد', 'structure')).toHaveLength(3);
    expect(searchCatalog('RIGOL').map((d) => d.id)).toEqual([
      'inst-rigol-ds1054z',
      'inst-rigol-dg1022z',
      'inst-rigol-dsa815',
    ]);
    // Ideal parts remain resolvable internally for legacy projects, while strictly hidden from libraryOnly picker!
    const idealHits = searchCatalog('IDEAL');
    expect(idealHits.filter((d) => d.datasheetKind === 'ideal')).toHaveLength(8);
    expect(searchCatalog('IDEAL', 'all', { libraryOnly: true }).filter((d) => d.datasheetKind === 'ideal')).toHaveLength(0);
    expect(searchCatalog('RES-1K-IDEAL')[0].datasheetKind).toBe('ideal');
    expect(searchCatalog('RES-1K')[0].datasheetKind).toBe('real');
    // Arabic Yeh variant normalization ('ترانزيستور' -> 'ترانزیستور')
    expect(searchCatalog('ترانزيستور').length).toBe(28);
    // Category filtering (Phase 48 8x(7+1) + Phase 52 + Phase 53 Electronics + Phase 54 RF Antennas)
    expect(searchCatalog('', 'capacitors').every((d) => d.category === 'capacitors')).toBe(true);
    expect(searchCatalog('', 'capacitors', { libraryOnly: true })).toHaveLength(9);
    expect(searchCatalog('', 'inductors')).toHaveLength(13);
    expect(searchCatalog('', 'inductors', { libraryOnly: true })).toHaveLength(8);
    expect(searchCatalog('', 'diodes')).toHaveLength(22);
    expect(searchCatalog('', 'diodes', { libraryOnly: true })).toHaveLength(16);
    expect(searchCatalog('', 'transformers')).toHaveLength(9);
    expect(searchCatalog('', 'transformers', { libraryOnly: true })).toHaveLength(8);
    expect(searchCatalog('', 'ics')).toHaveLength(27);
    expect(searchCatalog('', 'ics', { libraryOnly: true })).toHaveLength(23);
    expect(searchCatalog('', 'logic')).toHaveLength(16);
    expect(searchCatalog('', 'electromechanical')).toHaveLength(29);
    expect(searchCatalog('', 'instruments')).toHaveLength(7);
    expect(searchCatalog('', 'mcu')).toHaveLength(2);
    expect(searchCatalog('', 'sensors')).toHaveLength(12);
    expect(searchCatalog('', 'displays')).toHaveLength(5);
    expect(searchCatalog('BCD4').map((d) => d.id)).toContain('display-7seg-bcd4');
    expect(searchCatalog('', 'actuators')).toHaveLength(12);
    expect(searchCatalog('', 'scene-objects')).toHaveLength(7);
    expect(searchCatalog('آنتن').map((d) => d.id)).toContain('ant-helical-433');
    expect(searchCatalog('آنتن').map((d) => d.id)).toContain('ant-patch-24g');

    // Bilingual FA/EN IoT searches
    expect(searchCatalog('آردوینو').map((d) => d.id)).toContain('arduino-uno-r3');
    expect(searchCatalog('ESP32').map((d) => d.id)).toContain('esp32-devkit-v1');
    expect(searchCatalog('DHT22').map((d) => d.id)).toContain('sensor-dht22');
    expect(searchCatalog('OLED').map((d) => d.id)).toContain('oled-096-i2c');
    expect(searchCatalog('سروو').map((d) => d.id)).toContain('actuator-servo-sg90');
    expect(searchCatalog('رله').map((d) => d.id)).toContain('module-relay-1ch');
    expect(searchCatalog('RFID').map((d) => d.id)).toContain('rfid-rc522');
    expect(searchCatalog('التراسونیک').map((d) => d.id)).toContain('sensor-hcsr04');
    expect(searchCatalog('بازر').map((d) => d.id)).toContain('actuator-buzzer-5v');
  });
});
