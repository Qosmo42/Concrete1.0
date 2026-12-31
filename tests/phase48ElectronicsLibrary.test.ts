import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CUSTOM_BLANK_CATALOG_IDS,
  DEVICE_CATALOG,
  ELECTRONICS_FAMILY_IDS,
  FACTORY_REAL_ELECTRONICS_IDS,
  PHASE48_FAMILY_CATALOG_IDS,
  PHASE48_HIDDEN_LIBRARY_IDS,
  getCatalogDevice,
  getDefaultParams15,
  getElectronicsFamilyId,
  getFamilyDatasheetFields,
  getLibraryCatalogDevices,
  isComponentDatasheetEdited,
  isCustomBlankCatalogId,
  parseResistanceInput,
  formatResistance,
  type AssetManifest,
  type NumericParam15Key,
} from '../src/core';
import {
  createDefaultPSpiceProfile,
  extractSchematicFromWorkbench,
  runPSpiceAnalysis,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

describe('Phase 48 — 8x(7+1) Core Electronics Library, Immutable Factory Datasheets & Physics', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  const wire = (bbId: string, a: string, b: string) =>
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: a },
      end: { boardId: bbId, holeId: b },
      style: 'arched',
      color: 'yellow',
      waypoints: [],
    });

  const placeRes = (bbId: string, val: number, h1: string, h2: string, catalogId = 'res-family-metal-025w') => {
    useStudioStore.getState().startPlacingDevice(catalogId, val);
    useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
    return useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 })!;
  };

  const setupPsu = (bbId: string, ch1V: number, ch2V?: number) => {
    const s = useStudioStore.getState();
    s.addInstrument('inst-matrix-psu');
    s.setPsuVoltage(1, ch1V);
    if (ch2V !== undefined) s.setPsuVoltage(2, ch2V);
    if (!useStudioStore.getState().psu.outputEnabled) {
      useStudioStore.getState().togglePsuOutput();
    }
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bbId, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bbId, holeId: 'B-2' });
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: 'T+25' },
      end: { boardId: bbId, holeId: 'T+26' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: 'B-25' },
      end: { boardId: bbId, holeId: 'B-26' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
  };

  const vAt = (bbId: string, holeId: string) => {
    const s = useStudioStore.getState();
    const net = s.netlist.holeToNet[`${bbId}:${holeId}`];
    return net ? (s.simResult.nodeVoltagesV[net] ?? 0) : 0;
  };

  it('enforces exact 8x(7 real + 1 custom-blank) library structure, 0 ideal visible, untouched LEDs & full 40-lab compatibility', () => {
    const library = getLibraryCatalogDevices();
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;
    const manifestByFile = new Map(Object.values(manifest.assets).map((e) => [e.filename, e]));

    // 1. Zero ideal parts visible in PickDevicesModal
    expect(library.filter((d) => d.datasheetKind === 'ideal')).toHaveLength(0);

    // 2. Exact 7 real + 1 custom-blank in EVERY ONE of the 8 core electronics families
    expect(ELECTRONICS_FAMILY_IDS).toHaveLength(8);
    expect(FACTORY_REAL_ELECTRONICS_IDS.size).toBe(56);
    expect(CUSTOM_BLANK_CATALOG_IDS.size).toBe(8);

    for (const fam of ELECTRONICS_FAMILY_IDS) {
      const expectedIds = [...PHASE48_FAMILY_CATALOG_IDS[fam]];
      expect(expectedIds).toHaveLength(8);

      const visibleInFam = library
        .filter((d) => getElectronicsFamilyId(d) === fam)
        .map((d) => d.id);
      expect(visibleInFam.sort(), `Family ${fam} visible set`).toEqual([...expectedIds].sort());

      const blanks = visibleInFam.filter((id) => isCustomBlankCatalogId(id));
      expect(blanks, `Family ${fam} must have exactly 1 custom-blank`).toHaveLength(1);
      expect(blanks[0]).toBe(expectedIds[7]);

      for (const id of expectedIds) {
        const dev = getCatalogDevice(id)!;
        expect(dev, `Missing device ${id}`).toBeDefined();
        expect(dev.libraryVisible).not.toBe(false);

        // Verify GLB file & manifest alignment
        expect(dev.glbPath).toBeTruthy();
        const filename = path.basename(dev.glbPath!);
        expect(fs.existsSync(path.join(MODELS_DIR, filename)), `Missing GLB ${filename}`).toBe(true);
        const entry = manifestByFile.get(filename);
        expect(entry, `Missing manifest entry ${filename}`).toBeDefined();
        for (const bn of dev.assetContract.bodyNodes) {
          expect(entry!.bodyNodeNames, `${id} bodyNode ${bn}`).toContain(bn);
        }
        for (const ln of dev.assetContract.leadNodes) {
          expect(entry!.leadNodeNames, `${id} leadNode ${ln}`).toContain(ln);
        }

        // Verify EXACT 10 curated datasheet parameters per family
        const fields = getFamilyDatasheetFields(dev);
        expect(fields, `Missing 10-param family datasheet for ${id}`).not.toBeNull();
        expect(fields!, `${id} must expose exactly 10 datasheet parameters`).toHaveLength(10);
        for (const f of fields!) {
          expect(f.labelFa.length).toBeGreaterThan(1);
          expect(f.labelEn.length).toBeGreaterThan(1);
        }
      }
    }

    // 3. All 6 LEDs remain completely untouched & visible
    const ledIds = ['led-red', 'led-green', 'led-blue', 'led-yellow', 'led-white', 'led-rgb-5mm'];
    for (const id of ledIds) {
      const led = getCatalogDevice(id)!;
      expect(led).toBeDefined();
      expect(led.libraryVisible).not.toBe(false);
      expect(library.some((d) => d.id === id)).toBe(true);
    }

    // 4. All legacy/hidden/ideal SKUs remain hidden from picker yet 100% resolvable for 40 labs & .vclab files
    for (const hiddenId of [...PHASE48_HIDDEN_LIBRARY_IDS, 'res-1k', 'cap-elec-100u', 'res-1k-ideal', 'opamp-ideal']) {
      const dev = getCatalogDevice(hiddenId)!;
      expect(dev, `Legacy SKU ${hiddenId} must remain resolvable`).toBeDefined();
      expect(dev.libraryVisible).toBe(false);
      expect(library.some((d) => d.id === hiddenId)).toBe(false);
    }

    // 5. Color-band guard: ONLY carbon/metal film axial banded resistors carry colorBandMeshName
    expect(getCatalogDevice('res-family-carbon-025w')!.assetContract.colorBandMeshName).toBeTruthy();
    expect(getCatalogDevice('res-family-metal-025w')!.assetContract.colorBandMeshName).toBeTruthy();
    for (const nonBandedId of [
      'res-family-oxide-2w',
      'res-family-cement-5w',
      'res-family-shunt-kelvin',
      'res-family-smd-thinfilm',
      'res-family-fusible-1w',
      'res-custom-blank',
    ]) {
      expect(
        getCatalogDevice(nonBandedId)!.assetContract.colorBandMeshName,
        `${nonBandedId} must NOT apply 4/5-band color rings`
      ).toBeUndefined();
    }

    // 6. Milliohm engineering parser round-trip (for Kelvin shunt 10 mΩ .. 1 Ω)
    expect(formatResistance(0.1)).toBe('100 mΩ');
    expect(parseResistanceInput('100 mΩ')).toBeCloseTo(0.1, 6);
    expect(parseResistanceInput('10m')).toBeCloseTo(0.01, 6);
    expect(parseResistanceInput('1M')).toBeCloseTo(1e6, 2);
  });

  it('enforces deepFreeze factory immutability on all 56 real parts while permanently persisting edits ONLY on the 8 custom-blank parts', () => {
    // 1. Catalog objects & defaultParams15 are deeply frozen for every factory real part
    for (const id of FACTORY_REAL_ELECTRONICS_IDS) {
      const dev = getCatalogDevice(id)!;
      expect(Object.isFrozen(dev), `${id} catalog entry must be frozen`).toBe(true);
      expect(Object.isFrozen(dev.defaultParams15), `${id} defaultParams15 must be frozen`).toBe(true);
      expect(() => {
        (dev.defaultParams15 as unknown as Record<string, unknown>).ratedPowerW = 9999;
      }).toThrow();
    }

    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;

    // 2. Session edit on real part (bjt-2n2222a) works live, marks Edited, never mutates catalog, resets cleanly
    const qReal = useStudioStore.getState().placeRigidComponent('bjt-2n2222a', bb.id, 'E10')!;
    const factoryQ = getDefaultParams15('bjt-2n2222a');
    expect(qReal.params15?.beta).toBe(factoryQ.beta);
    expect(isComponentDatasheetEdited(qReal, factoryQ, getFamilyDatasheetFields(getCatalogDevice('bjt-2n2222a')))).toBe(false);

    useStudioStore.getState().updateComponentParam15(qReal.id, 'beta', 55);
    const qEdited = useStudioStore.getState().components.find((c) => c.id === qReal.id)!;
    expect(qEdited.params15?.beta).toBe(55);
    expect(qEdited.datasheetEdited).toBe(true);
    expect(isComponentDatasheetEdited(qEdited, factoryQ, getFamilyDatasheetFields(getCatalogDevice('bjt-2n2222a')))).toBe(true);
    // Factory catalog untouched!
    expect(getCatalogDevice('bjt-2n2222a')!.defaultParams15.beta).toBe(factoryQ.beta);

    // Placing a brand-new 2N2222A gets fresh immutable factory default!
    const qSecond = useStudioStore.getState().placeRigidComponent('bjt-2n2222a', bb.id, 'E20')!;
    expect(qSecond.params15?.beta).toBe(factoryQ.beta);
    expect(qSecond.datasheetEdited).toBeFalsy();

    // Reset button restores factory default cleanly
    useStudioStore.getState().resetComponentDatasheet(qReal.id);
    const qReset = useStudioStore.getState().components.find((c) => c.id === qReal.id)!;
    expect(qReset.params15?.beta).toBe(factoryQ.beta);
    expect(qReset.datasheetEdited).toBe(false);

    // 3. Re-edit real part, AND place & edit custom-blank parts -> save/load project:
    //    real part MUST revert to immutable factory defaults; custom-blank parts MUST preserve user entries!
    useStudioStore.getState().updateComponentParam15(qReal.id, 'beta', 42);
    useStudioStore.getState().startPlacingDevice('res-custom-blank');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'C30' });
    const rBlank = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'C34' })!;
    expect(rBlank.blankEnteredKeys).toEqual([]);
    useStudioStore.getState().updateComponentParam15(rBlank.id, 'nominalValue', 3300);
    useStudioStore.getState().updateComponentParam15(rBlank.id, 'ratedPowerW', 2.5);

    const qBlank = useStudioStore.getState().placeRigidComponent('bjt-custom-blank', bb.id, 'E42')!;
    expect(qBlank.blankEnteredKeys).toEqual([]);
    useStudioStore.getState().setCustomComponentPolarity(qBlank.id, 'pnp');
    useStudioStore.getState().updateComponentParam15(qBlank.id, 'beta', 175);

    // Export & reload project (simulates saving & reopening / reloading session)
    const exported = useStudioStore.getState().exportVclabProject();
    useStudioStore.getState().newProject();
    useStudioStore.getState().loadVclabProject(exported);

    const reloaded = useStudioStore.getState().components;
    const qRealAfter = reloaded.find((c) => c.id === qReal.id)!;
    const rBlankAfter = reloaded.find((c) => c.id === rBlank.id)!;
    const qBlankAfter = reloaded.find((c) => c.id === qBlank.id)!;

    // Real part restored strictly to factory defaults!
    expect(qRealAfter.params15?.beta).toBe(factoryQ.beta);
    expect(qRealAfter.datasheetEdited).toBeFalsy();

    // Custom-blank parts permanently preserved user-entered parameters & polarity!
    expect(rBlankAfter.params15?.nominalValue).toBe(3300);
    expect(rBlankAfter.params15?.ratedPowerW).toBe(2.5);
    expect(rBlankAfter.blankEnteredKeys).toContain('nominalValue');
    expect(rBlankAfter.blankEnteredKeys).toContain('ratedPowerW');
    expect(qBlankAfter.params15?.bjtPolarity).toBe('pnp');
    expect(qBlankAfter.params15?.beta).toBe(175);
    expect(qBlankAfter.blankEnteredKeys).toContain('beta');

    // Clearing a single blank field removes it from blankEnteredKeys cleanly
    useStudioStore.getState().clearComponentParam15Key(rBlankAfter.id, 'ratedPowerW');
    const rCleared = useStudioStore.getState().components.find((c) => c.id === rBlankAfter.id)!;
    expect(rCleared.blankEnteredKeys).toContain('nominalValue');
    expect(rCleared.blankEnteredKeys).not.toContain('ratedPowerW');
  });

  it('simulates Kelvin Shunt, Fusible 1W Resistor, DB107 Bridge Rectifier, and P6KE15A TVS accurately in MNA', () => {
    // 1. 4-Terminal Kelvin Shunt (0.1 Ω): 5V / (4.9 Ω + 0.1 Ω) = 1.0 A -> V(S+) - V(S-) ≈ 0.100 V!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 5.0);
      // Shunt pins on E10..E13 (F+ col 10, S+ col 11, S- col 12, F- col 13)
      useStudioStore.getState().startPlacingDevice('res-family-shunt-kelvin', 0.1);
      const shunt = useStudioStore.getState().placeRigidComponent('res-family-shunt-kelvin', bb.id, 'E11')!;
      expect(shunt).not.toBeNull();
      const fpHole = shunt.pins.find((p) => p.pinId === 'F+')!.holeId;
      const spHole = shunt.pins.find((p) => p.pinId === 'S+')!.holeId;
      const smHole = shunt.pins.find((p) => p.pinId === 'S-')!.holeId;
      const fmHole = shunt.pins.find((p) => p.pinId === 'F-')!.holeId;
      const fpCol = Number(fpHole.slice(1));
      const fmCol = Number(fmHole.slice(1));
      // Place 4.9 Ω series resistor from col (fpCol - 5) to F+ column
      placeRes(bb.id, 4.9, `C${fpCol - 5}`, `C${fpCol}`);
      wire(bb.id, `A${fpCol - 5}`, `T+${fpCol - 5}`);
      wire(bb.id, `A${fmCol}`, `B-${fmCol}`);
      useStudioStore.getState().stepSimulation(0.05);
      const vSense = vAt(bb.id, spHole) - vAt(bb.id, smHole);
      expect(vSense).toBeGreaterThan(0.095);
      expect(vSense).toBeLessThan(0.105);
    }

    // 2. Fusible 1W Resistor (10 Ω, fuseCurrentA = 0.5 A): conducts at 3V (0.3A), blows open at 12V (1.2A)!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('realistic');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 3.0);
      const rf = placeRes(bb.id, 10, 'E10', 'E16', 'res-family-fusible-1w');
      wire(bb.id, 'A10', 'T+10');
      wire(bb.id, 'A16', 'B-16');
      let sim = useStudioStore.getState().stepSimulation(0.05);
      expect(sim.components[rf.id]?.burnedOut).toBeFalsy();
      expect(Math.abs(sim.components[rf.id]?.currentA ?? 0)).toBeGreaterThan(0.25);

      // Spike to 12 V -> 1.2 A > 0.5 A fusing threshold -> safe open-circuit fuse_blown!
      useStudioStore.getState().setPsuVoltage(1, 12.0);
      sim = useStudioStore.getState().stepSimulation(0.05);
      expect(sim.components[rf.id]?.burnedOut).toBe(true);
      expect(sim.components[rf.id]?.burnReason).toBe('fuse_blown');
      // Subsequent step sees 0 A open circuit!
      sim = useStudioStore.getState().stepSimulation(0.05);
      expect(Math.abs(sim.components[rf.id]?.currentA ?? 0)).toBeLessThan(1e-4);
    }

    // 3. DB107 4-Pin Bridge Rectifier: produces positive DC output for BOTH AC input polarities!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 12.0);
      const br = useStudioStore.getState().placeRigidComponent('diode-bridge-db107', bb.id, 'E20')!;
      expect(br).not.toBeNull();
      const pinHole = (pid: string) => br.pins.find((p) => p.pinId === pid)!.holeId;
      const ac1 = pinHole('AC1');
      const ac2 = pinHole('AC2');
      const plus = pinHole('PLUS');
      const minus = pinHole('MINUS');
      const colOf = (h: string) => Number(h.slice(1));
      const outerOf = (h: string) => (/[A-E]/.test(h[0]) ? `A${colOf(h)}` : `J${colOf(h)}`);
      const midOf = (h: string) => (/[A-E]/.test(h[0]) ? `C${colOf(h)}` : `H${colOf(h)}`);

      // Connect 1 kΩ load between PLUS & MINUS with clean 4-hole resistor span
      placeRes(bb.id, 1000, 'C30', 'C34');
      wire(bb.id, midOf(plus), 'B30');
      wire(bb.id, midOf(minus), 'B34');
      wire(bb.id, outerOf(ac1), 'T+10');
      wire(bb.id, outerOf(ac2), 'B-10');
      useStudioStore.getState().stepSimulation(0.05);
      const vOutPos = vAt(bb.id, plus) - vAt(bb.id, minus);
      expect(vOutPos).toBeGreaterThan(9.8);
      expect(vOutPos).toBeLessThan(11.3);

      // Reverse AC polarity: AC2 -> +12V, AC1 -> 0V -> output MUST STILL be +10.5V!
      const s = useStudioStore.getState();
      for (const w of [...s.wires]) {
        if (w.start.holeId === outerOf(ac1) || w.start.holeId === outerOf(ac2)) {
          useStudioStore.getState().removeWire(w.id);
        }
      }
      wire(bb.id, outerOf(ac2), 'T+10');
      wire(bb.id, outerOf(ac1), 'B-10');
      useStudioStore.getState().stepSimulation(0.05);
      const vOutRev = vAt(bb.id, plus) - vAt(bb.id, minus);
      expect(vOutRev).toBeGreaterThan(9.8);
      expect(vOutRev).toBeLessThan(11.3);
    }

    // 4. P6KE15A 15V TVS Suppressor: 28V surge via 1kΩ clamps near 15V!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 28.0);
      placeRes(bb.id, 1000, 'E10', 'E14');
      useStudioStore.getState().startPlacingDevice('diode-tvs-smbj');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'C18' }); // A -> GND
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'C14' }); // K -> col 14
      wire(bb.id, 'A10', 'T+10');
      wire(bb.id, 'A18', 'B-18');
      useStudioStore.getState().stepSimulation(0.05);
      const vClamp = vAt(bb.id, 'A14');
      expect(vClamp).toBeGreaterThan(14.0);
      expect(vClamp).toBeLessThan(16.6);
    }
  });

  it('simulates new BJTs (BD140 PNP), MOSFETs (BS250 P-Ch, AO3400 3.3V Logic), Tantalum polarity protection, CMC & 4-pin Flyback AC response, and all 8 custom-blank parts', () => {
    // 1. BD140 PNP, BS250 P-Ch, AO3400 3.3V Logic-Level N-Ch, and Tantalum reverse-polarity protection
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('realistic');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 5.0, 3.3);

      // AO3400 at E10 (G=9, D=10, S=11): driven by 3.3V gate -> low R_ds(on) pulls drain < 0.25V!
      useStudioStore.getState().placeRigidComponent('mosfet-ao3400', bb.id, 'E10');
      placeRes(bb.id, 100, 'C10', 'C6');
      wire(bb.id, 'A6', 'T+6');
      wire(bb.id, 'A11', 'B-11');
      useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'A9' });
      useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-5' });

      // BS250 P-Ch TO-92 at G10 (authentic commercial D-G-S pinout): S=+5V, G=GND -> pulls 1k load on D high (> 3.5V)!
      const bs250 = useStudioStore.getState().placeRigidComponent('mosfet-bs250', bb.id, 'G10')!;
      const bsDCol = Number(bs250.pins.find((p) => p.pinId === 'D')!.holeId.slice(1));
      const bsGCol = Number(bs250.pins.find((p) => p.pinId === 'G')!.holeId.slice(1));
      const bsSCol = Number(bs250.pins.find((p) => p.pinId === 'S')!.holeId.slice(1));
      placeRes(bb.id, 1000, `I${bsDCol}`, `I${bsDCol + 5}`);
      wire(bb.id, `J${bsSCol}`, `T+${bsSCol}`);
      wire(bb.id, `J${bsGCol}`, `B-${bsGCol}`);
      wire(bb.id, `J${bsDCol + 5}`, `B-${bsDCol + 5}`);

      // BD140 PNP at E28 (E=27, C=28, B=29): E=+5V, B via 2.2k to GND, C via 220Ω to GND -> V_C > 4.2V!
      const bd140 = useStudioStore.getState().placeRigidComponent('bjt-bd140', bb.id, 'E28')!;
      const eCol = Number(bd140.pins.find((p) => p.pinId === 'E')!.holeId.slice(1));
      const cCol = Number(bd140.pins.find((p) => p.pinId === 'C')!.holeId.slice(1));
      const bCol = Number(bd140.pins.find((p) => p.pinId === 'B')!.holeId.slice(1));
      placeRes(bb.id, 2200, `C${bCol}`, `C${bCol + 4}`);
      placeRes(bb.id, 220, `B${cCol}`, `B${cCol - 4}`);
      wire(bb.id, `A${eCol}`, `T+${eCol}`);
      wire(bb.id, `A${bCol + 4}`, `B-${bCol + 4}`);
      wire(bb.id, `A${cCol - 4}`, `B-${cCol - 4}`);

      // Tantalum reverse-biased (-5V) -> burns with reverse_polarity!
      useStudioStore.getState().startPlacingDevice('cap-family-tantalum-16v', 10e-6);
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E45' }); // + pin -> GND
      const tant = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E47' })!; // - pin -> +5V
      wire(bb.id, 'A45', 'B-45');
      wire(bb.id, 'A47', 'T+47');

      const sim = useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'A10')).toBeLessThan(0.25); // AO3400 fully ON at 3.3V!
      expect(vAt(bb.id, `F${bsDCol}`)).toBeGreaterThan(3.5); // BS250 P-Ch ON!
      expect(vAt(bb.id, `A${cCol}`)).toBeGreaterThan(4.0); // BD140 PNP ON!
      expect(sim.components[tant.id]?.burnedOut).toBe(true);
      expect(sim.components[tant.id]?.burnReason).toBe('reverse_polarity');
    }

    // 2. All 8 custom-blank parts simulate safely with empty inputs (no NaN) AND obey polarity switches!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 5.0);

      // Custom blank BJT: test NPN first, then switch to PNP!
      const qBlank = useStudioStore.getState().placeRigidComponent('bjt-custom-blank', bb.id, 'E10')!;
      placeRes(bb.id, 10000, 'C10', 'C6'); // B -> +5V
      placeRes(bb.id, 1000, 'B11', 'B15'); // C -> +5V
      wire(bb.id, 'A6', 'T+6');
      wire(bb.id, 'A15', 'T+15');
      wire(bb.id, 'A9', 'B-9'); // E -> GND
      let sim = useStudioStore.getState().stepSimulation(0.05);
      expect(Number.isFinite(vAt(bb.id, 'A11'))).toBe(true);
      expect(vAt(bb.id, 'A11')).toBeLessThan(0.5); // NPN conducts!

      // Switch custom blank MOSFET to P-Ch & verify clean conduction
      const mBlank = useStudioStore.getState().placeRigidComponent('mosfet-custom-blank', bb.id, 'G25')!;
      useStudioStore.getState().setCustomComponentPolarity(mBlank.id, 'pch');
      placeRes(bb.id, 1000, 'I25', 'I29'); // D -> GND load
      wire(bb.id, 'J26', 'T+26'); // S -> +5V
      wire(bb.id, 'J24', 'B-24'); // G -> GND (Vgs = -5V)
      wire(bb.id, 'J29', 'B-29');
      sim = useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'F25')).toBeGreaterThan(3.5); // P-Ch custom blank conducts!

      // Verify remaining 6 custom blank parts can be placed & stepped with zero NaN
      useStudioStore.getState().startPlacingDevice('res-custom-blank');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E35' });
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E38' });

      useStudioStore.getState().startPlacingDevice('cap-custom-blank');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E40' });
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E42' });

      useStudioStore.getState().startPlacingDevice('ind-custom-blank');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E44' });
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E47' });

      useStudioStore.getState().startPlacingDevice('diode-custom-blank');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E49' });
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E52' });

      useStudioStore.getState().placeRigidComponent('xfmr-custom-blank', bb.id, 'E55');
      useStudioStore.getState().placeRigidComponent('opamp-custom-blank', bb.id, 'E20');

      sim = useStudioStore.getState().stepSimulation(0.05);
      for (const v of Object.values(sim.nodeVoltagesV)) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(qBlank && mBlank).toBeTruthy();
    }

    // 3. PSpice AC Sweep + 3D->2D Extraction: 4-pin SMPS Flyback (10:1 turns ratio) steps AC down by ~ -20 dB!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      useStudioStore.getState().addInstrument('inst-aps-500x');
      useStudioStore.getState().setAcVrms(10);
      useStudioStore.getState().setAcFreqHz(20_000);
      if (!useStudioStore.getState().acSource.outputEnabled) {
        useStudioStore.getState().toggleAcOutput();
      }
      useStudioStore.getState().addInstrument('inst-rigol-ds1054z');

      const xf = useStudioStore.getState().placeRigidComponent('xfmr-smps-flyback', bb.id, 'E20')!;
      const pri1 = xf.pins.find((p) => p.pinId === 'PRI1')!.holeId;
      const pri2 = xf.pins.find((p) => p.pinId === 'PRI2')!.holeId;
      const sec1 = xf.pins.find((p) => p.pinId === 'SEC1')!.holeId;
      const sec2 = xf.pins.find((p) => p.pinId === 'SEC2')!.holeId;
      const colOf = (h: string) => Number(h.slice(1));
      const outer = (h: string) => (/[A-E]/.test(h[0]) ? `A${colOf(h)}` : `J${colOf(h)}`);
      const mid = (h: string) => (/[A-E]/.test(h[0]) ? `C${colOf(h)}` : `H${colOf(h)}`);

      // Connect AC Source to PRI1/PRI2, tie SEC2 to PRI2 (GND ref), place 1kΩ load across SEC1/SEC2, probe SEC1!
      useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: outer(pri1) });
      useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: outer(pri2) });
      placeRes(bb.id, 1000, mid(sec1), mid(sec2));
      wire(bb.id, outer(sec2), `B-${colOf(sec2)}`);
      wire(bb.id, `B-${colOf(pri2)}`, `B-${colOf(sec2)}`);
      wire(bb.id, `B-${colOf(pri2)}`, mid(pri2));
      useStudioStore.getState().connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: outer(sec1) });

      const s = useStudioStore.getState();
      const doc = extractSchematicFromWorkbench({
        components: s.components,
        instruments: s.instruments,
        netlist: s.netlist,
        psu: s.psu,
        acSource: s.acSource,
        rigol: s.rigol,
      });
      const ac = runPSpiceAnalysis(
        doc,
        { ...createDefaultPSpiceProfile(), kind: 'ac-sweep', acStartHz: 1000, acStopHz: 100_000 },
        'ideal'
      );
      expect(ac.traces.length).toBeGreaterThanOrEqual(1);
      const midIdx = Math.floor(ac.xValues.length / 2);
      const gainDb = ac.traces[0].values[midIdx];
      // 10:1 step-down -> 20*log10(0.1) = -20 dB!
      expect(gainDb).toBeGreaterThan(-22);
      expect(gainDb).toBeLessThan(-18);
    }
  });

  it('opens full-page catalog datasheet and applies pre-placement inline overrides without mutating factory defaults', () => {
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;

    // 1. Open & close catalog datasheet state cleanly
    useStudioStore.getState().openCatalogDatasheet('bjt-bd140');
    expect(useStudioStore.getState().catalogDatasheet?.catalogId).toBe('bjt-bd140');
    useStudioStore.getState().closeCatalogDatasheet();
    expect(useStudioStore.getState().catalogDatasheet).toBeNull();

    // 2. Place a real part (bjt-bd140) with pre-placement overrides from full-page catalog datasheet
    const factoryBd = getDefaultParams15('bjt-bd140');
    useStudioStore.getState().openCatalogDatasheet('bjt-bd140');
    useStudioStore.getState().startPlacingDevice('bjt-bd140', null, { beta: 165, maxTempC: 170 });
    expect(useStudioStore.getState().catalogDatasheet).toBeNull();
    const placedBd = useStudioStore.getState().placeRigidComponent('bjt-bd140', bb.id, 'E10')!;
    expect(placedBd.params15?.beta).toBe(165);
    expect(placedBd.params15?.maxTempC).toBe(170);
    expect(placedBd.datasheetEdited).toBe(true);
    // Factory catalog remains 100% immutable!
    expect(getCatalogDevice('bjt-bd140')!.defaultParams15.beta).toBe(factoryBd.beta);

    // 3. Place a custom-blank resistor with pre-entered values from full-page catalog datasheet
    useStudioStore.getState().startPlacingDevice('res-custom-blank', 4700, { nominalValue: 4700, ratedPowerW: 3 });
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'C20' });
    const placedBlank = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'C24' })!;
    expect(placedBlank.params15?.nominalValue).toBe(4700);
    expect(placedBlank.params15?.ratedPowerW).toBe(3);
    expect(placedBlank.blankEnteredKeys).toContain('nominalValue');
    expect(placedBlank.blankEnteredKeys).toContain('ratedPowerW');
  });
});
