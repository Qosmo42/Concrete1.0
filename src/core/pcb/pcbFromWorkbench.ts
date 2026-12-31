/**
 * CircuitLoft — Phase 34 Workbench-to-PCB Converter, Smart Signal-Flow Auto-Placer & Built-In Sample Circuits
 *
 * - Converts live breadboard/schematic circuits (`PlacedComponent[]` + `CompiledNetlistResult` + `PsuState` + `AcSourceState`)
 *   into a complete, auto-placed, 2-layer auto-routed `PcbBoardDocument`.
 * - Synthesizes virtual 2-pin power headers (`J_PWR` / `J_AC`) for connected PSU/AC sources.
 * - Auto-places footprints left-to-right by signal flow (Power → Inputs/Timers → Core ICs/Logic → Outputs/Displays)
 *   with generous 2-layer routing alleys, 4× M3 mounting holes, and strictly ZERO courtyard overlaps!
 * - Provides 3 realistic 1-click built-in sample PCB boards ('led-driver', 'zener-regulator', 'ne555-blinker').
 */

import { getCatalogDevice } from '../catalog';
import { makeHoleKey } from '../breadboardGeometry';
import type { AcSourceState, PlacedComponent, PsuState } from '../types';
import {
  createPcbFootprintFromComponent,
  createPowerHeaderFootprint,
  isPcbEligibleComponent,
} from './footprints';
import { finalizePcbDocument } from './pcbAutorouter';
import { autoPlacePcbFootprints, optimizePcbLayout } from './pcbOptimizer';
import {
  makeDefaultMountingHoles,
  PCB_BOARD_THICKNESS_MM,
  PCB_MIN_HEIGHT_MM,
  PCB_MIN_WIDTH_MM,
  type NetlistResult,
  type PcbBoardDocument,
  type PcbFootprint,
  type PcbSampleId,
} from './types';

export { autoPlacePcbFootprints, optimizePcbLayout };

// ==================== WORKBENCH -> PCB DOCUMENT CONVERTER ====================

function detectGndNetId(
  footprints: readonly PcbFootprint[],
  psuNegNet: string | null,
  acNeutralNet: string | null
): string | null {
  if (psuNegNet) return psuNegNet;
  if (acNeutralNet) return acNeutralNet;

  // Score candidate GND nets from pins labeled GND / VSS / COM / '-' on batteries, regulators, DIP ICs
  const scores = new Map<string, number>();
  for (const fp of footprints) {
    const cid = fp.catalogId.toLowerCase();
    for (const p of fp.pads) {
      if (!p.netId) continue;
      const pid = p.pinId.toUpperCase();
      const pname = p.pinName.toUpperCase();
      let pts = 0;
      if (
        pid === 'GND' ||
        pname === 'GND' ||
        pid === 'VSS' ||
        pname === 'VSS' ||
        pid === 'GND1' ||
        pid === 'GND2' ||
        pid === 'GND3' ||
        pid === 'GND4'
      ) {
        pts = 10;
      } else if (cid.startsWith('battery-') && pid === '-') {
        pts = 15;
      } else if (cid.startsWith('reg-lm') && pid === 'GND') {
        pts = 14;
      } else if (pid === 'COM1' || pid === 'COM2' || p.netId.toUpperCase() === 'GND') {
        pts = 6;
      }
      if (pts > 0) {
        scores.set(p.netId, (scores.get(p.netId) ?? 0) + pts);
      }
    }
  }

  let bestNet: string | null = null;
  let bestScore = 0;
  for (const [netId, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestNet = netId;
    }
  }
  return bestNet;
}

/**
 * Convert the user's live workbench circuit (`components`, `netlist`, optional `psu` & `acSource`)
 * into a fully auto-placed, 2-layer auto-routed, DRC-verified `PcbBoardDocument`.
 */
export function buildPcbFromWorkbench(input: {
  components: PlacedComponent[];
  netlist: NetlistResult;
  psu?: PsuState;
  acSource?: AcSourceState;
}): PcbBoardDocument {
  const { components, netlist, psu, acSource } = input;
  const footprints: PcbFootprint[] = [];

  // Map canonical component pinNets for fast exact net resolution
  const canonicalPinNets = new Map<string, Record<string, string>>();
  for (const c of netlist.canonical.components) {
    canonicalPinNets.set(c.instanceId, c.pinNets);
  }

  // Pass 1: Collect raw pin->net maps for every PCB-eligible component + PSU/AC feeds
  const eligibleComps: Array<{ comp: PlacedComponent; rawPinToNet: Map<string, string | null> }> = [];
  const netPinCount = new Map<string, number>();
  const bumpNet = (netId: string | null): void => {
    if (!netId) return;
    netPinCount.set(netId, (netPinCount.get(netId) ?? 0) + 1);
  };

  for (const comp of components) {
    if (!isPcbEligibleComponent(comp.catalogId)) continue;
    const rawPinToNet = new Map<string, string | null>();
    const canonNets = canonicalPinNets.get(comp.id);
    if (canonNets) {
      for (const [pinId, netId] of Object.entries(canonNets)) {
        rawPinToNet.set(pinId, netId || null);
      }
    }
    // Also fallback directly to comp.pins + netlist.holeToNet
    for (const pin of comp.pins) {
      if (!rawPinToNet.get(pin.pinId)) {
        const hk = makeHoleKey(pin.boardId, pin.holeId);
        const net = netlist.holeToNet[hk] ?? null;
        if (net) rawPinToNet.set(pin.pinId, net);
      }
    }
    for (const netId of rawPinToNet.values()) bumpNet(netId);
    eligibleComps.push({ comp, rawPinToNet });
  }

  const rawPosNet =
    psu?.posTarget
      ? (netlist.holeToNet[makeHoleKey(psu.posTarget.boardId, psu.posTarget.holeId)] ?? null)
      : null;
  const rawNegNet =
    psu?.negTarget
      ? (netlist.holeToNet[makeHoleKey(psu.negTarget.boardId, psu.negTarget.holeId)] ?? null)
      : null;
  const rawPos2Net =
    psu?.ch2PosTarget
      ? (netlist.holeToNet[makeHoleKey(psu.ch2PosTarget.boardId, psu.ch2PosTarget.holeId)] ?? null)
      : null;
  const rawNeg2Net =
    psu?.ch2NegTarget
      ? (netlist.holeToNet[makeHoleKey(psu.ch2NegTarget.boardId, psu.ch2NegTarget.holeId)] ?? null)
      : null;
  const rawHotNet =
    acSource?.hotTarget
      ? (netlist.holeToNet[makeHoleKey(acSource.hotTarget.boardId, acSource.hotTarget.holeId)] ?? null)
      : null;
  const rawNeutralNet =
    acSource?.neutralTarget
      ? (netlist.holeToNet[makeHoleKey(acSource.neutralTarget.boardId, acSource.neutralTarget.holeId)] ?? null)
      : null;

  bumpNet(rawPosNet);
  bumpNet(rawNegNet);
  bumpNet(rawPos2Net);
  bumpNet(rawNeg2Net);
  bumpNet(rawHotNet);
  bumpNet(rawNeutralNet);

  // Strip degree-1 singleton nets (floating unconnected pins) so fallbacks like A4/SDA never mask wired nets
  const connectedNetOrNull = (netId: string | null): string | null =>
    netId && (netPinCount.get(netId) ?? 0) >= 2 ? netId : null;

  // Phase 37: Unify authentic internal PCB board ties (e.g. Arduino Uno GND1/GND2/GND_DIG, A4/SDA, A5/SCL, 5V/IOREF; ESP32 GND_T/GND_B)
  // so every connected peripheral shares the true common rail on the bare MCU PCB with zero dropped nets.
  const ufParent = new Map<string, string>();
  const ufFind = (x: string): string => {
    let r = x;
    while (ufParent.has(r) && ufParent.get(r) !== r) {
      r = ufParent.get(r)!;
    }
    let cur = x;
    while (cur !== r) {
      const next = ufParent.get(cur) ?? r;
      ufParent.set(cur, r);
      cur = next;
    }
    return r;
  };
  const ufUnionGroup = (nets: Array<string | null>): void => {
    const valid = nets.filter((n): n is string => Boolean(n));
    if (valid.length < 2) return;
    const root = ufFind(valid[0]);
    for (let i = 1; i < valid.length; i++) {
      const other = ufFind(valid[i]);
      if (other !== root) ufParent.set(other, root);
    }
  };

  for (const { comp, rawPinToNet } of eligibleComps) {
    const cNet = (pinId: string): string | null => connectedNetOrNull(rawPinToNet.get(pinId) ?? null);
    if (comp.catalogId === 'arduino-uno-r3') {
      ufUnionGroup([cNet('GND1'), cNet('GND2'), cNet('GND_DIG')]);
      ufUnionGroup([cNet('A4'), cNet('SDA')]);
      ufUnionGroup([cNet('A5'), cNet('SCL')]);
      ufUnionGroup([cNet('5V'), cNet('IOREF')]);
    } else if (comp.catalogId === 'esp32-devkit-v1') {
      ufUnionGroup([cNet('GND_T'), cNet('GND_B')]);
    } else if (comp.catalogId === 'ic-l293d') {
      ufUnionGroup([cNet('GND1'), cNet('GND2'), cNet('GND3'), cNet('GND4')]);
    }
  }

  const resolveNet = (netId: string | null): string | null => {
    const clean = connectedNetOrNull(netId);
    return clean ? ufFind(clean) : null;
  };

  // Helper to synthesize real discrete off-the-shelf supporting PCB parts (2N2222A, 1N4148, 1 kΩ, LD1117V33)
  const makeSynthDiscreteFootprint = (
    id: string,
    catalogId: string,
    designator: string,
    pinNets: Record<string, string | null>,
    overrides?: { value?: string; partNumber?: string }
  ): PcbFootprint | null => {
    const dev = getCatalogDevice(catalogId);
    if (!dev) return null;
    const synthComp: PlacedComponent = {
      id,
      catalogId,
      designator,
      value: overrides?.value ?? dev.defaultValue,
      rotationDeg: 0,
      pins: [],
    };
    const fp = createPcbFootprintFromComponent(
      synthComp,
      new Map<string, string | null>(Object.entries(pinNets))
    );
    if (!fp) return null;
    if (overrides?.partNumber) fp.partNumber = overrides.partNumber;
    if (overrides?.value) fp.value = overrides.value;
    return fp;
  };

  // Pass 2: Materialize PCB footprints using unified connected nets + real discrete driver expansions
  let ldoCount = 0;
  for (const { comp, rawPinToNet } of eligibleComps) {
    const pinToNet = new Map<string, string | null>();
    for (const [pinId, netId] of rawPinToNet.entries()) {
      pinToNet.set(pinId, resolveNet(netId));
    }

    // Phase 39: Decompose breadboard 1-Ch Relay Module -> real 5-pin SRD-05VDC-SL-C + real discrete driver (2N2222A + 1N4148 + 1kΩ)
    if (comp.catalogId === 'module-relay-1ch') {
      const netVcc = pinToNet.get('VCC') ?? null;
      const netGnd = pinToNet.get('GND') ?? null;
      const netIn = pinToNet.get('IN') ?? null;
      if (netIn && netIn !== netGnd && netIn !== netVcc) {
        const coilLowNet = `${comp.id}_COIL_DRV`;
        const baseNet = `${comp.id}_BASE`;
        const relayPinMap = new Map(pinToNet);
        relayPinMap.set('COIL1', netVcc);
        relayPinMap.set('COIL2', coilLowNet);
        const relayFp = createPcbFootprintFromComponent(comp, relayPinMap);
        if (relayFp) footprints.push(relayFp);

        const rFp = makeSynthDiscreteFootprint(
          `${comp.id}_drv_r`,
          'res-1k',
          `R_${comp.designator}`,
          { '1': netIn, '2': baseNet },
          { value: '1 kΩ' }
        );
        const qFp = makeSynthDiscreteFootprint(
          `${comp.id}_drv_q`,
          'bjt-2n2222a',
          `Q_${comp.designator}`,
          { E: netGnd, B: baseNet, C: coilLowNet },
          { value: '2N2222A' }
        );
        const dFp = makeSynthDiscreteFootprint(
          `${comp.id}_drv_d`,
          'diode-1n4148',
          `D_${comp.designator}`,
          { A: coilLowNet, K: netVcc },
          { value: '1N4148' }
        );
        if (rFp) footprints.push(rFp);
        if (qFp) footprints.push(qFp);
        if (dFp) footprints.push(dFp);
        continue;
      }
      const relayPinMap = new Map(pinToNet);
      relayPinMap.set('COIL1', netVcc);
      relayPinMap.set('COIL2', netGnd);
      const relayFp = createPcbFootprintFromComponent(comp, relayPinMap);
      if (relayFp) footprints.push(relayFp);
      continue;
    }

    // Phase 39: Decompose breadboard 3-pin KY-012 Buzzer Module -> real 2-pin TMB12A05 + real 2N2222A/1kΩ driver when 3 distinct nets wired
    if (comp.catalogId === 'actuator-buzzer-5v') {
      const netVcc = pinToNet.get('VCC') ?? null;
      const netIo = pinToNet.get('IO') ?? null;
      const netGnd = pinToNet.get('GND') ?? null;
      if (netVcc && netIo && netGnd && netIo !== netVcc && netIo !== netGnd) {
        const bzLowNet = `${comp.id}_BZ_DRV`;
        const bzBaseNet = `${comp.id}_BZ_BASE`;
        const bzPinMap = new Map(pinToNet);
        bzPinMap.set('+', netVcc);
        bzPinMap.set('-', bzLowNet);
        const bzFp = createPcbFootprintFromComponent(comp, bzPinMap);
        if (bzFp) footprints.push(bzFp);

        const rFp = makeSynthDiscreteFootprint(
          `${comp.id}_drv_r`,
          'res-1k',
          `R_${comp.designator}`,
          { '1': netIo, '2': bzBaseNet },
          { value: '1 kΩ' }
        );
        const qFp = makeSynthDiscreteFootprint(
          `${comp.id}_drv_q`,
          'bjt-2n2222a',
          `Q_${comp.designator}`,
          { E: netGnd, B: bzBaseNet, C: bzLowNet },
          { value: '2N2222A' }
        );
        if (rFp) footprints.push(rFp);
        if (qFp) footprints.push(qFp);
        continue;
      }
      const bzPinMap = new Map(pinToNet);
      bzPinMap.set('+', netIo ?? netVcc);
      bzPinMap.set('-', netGnd);
      const bzFp = createPcbFootprintFromComponent(comp, bzPinMap);
      if (bzFp) footprints.push(bzFp);
      continue;
    }

    // Phase 39: Bare 38-pin SMD ESP-WROOM-32 + real 3.3V LDO regulator (LD1117V33) when 5V VIN rail is wired
    if (comp.catalogId === 'esp32-devkit-v1') {
      const netVin = pinToNet.get('VIN') ?? null;
      const net3V3 = pinToNet.get('3V3') ?? null;
      const netGnd = pinToNet.get('GND_T') ?? pinToNet.get('GND_B') ?? null;
      if (netVin && netVin !== net3V3) {
        const rail3V3 = net3V3 ?? `${comp.id}_3V3_LDO`;
        const espPinMap = new Map(pinToNet);
        espPinMap.set('3V3', rail3V3);
        const espFp = createPcbFootprintFromComponent(comp, espPinMap);
        if (espFp) footprints.push(espFp);

        ldoCount++;
        const ldoDesignator = ldoCount === 1 ? 'U_3V3' : `U_3V3_${ldoCount}`;
        const ldoFp = makeSynthDiscreteFootprint(
          `${comp.id}_ldo_3v3`,
          'reg-lm7805',
          ldoDesignator,
          { IN: netVin, GND: netGnd, OUT: rail3V3 },
          { partNumber: 'LD1117V33', value: '3.3V LDO' }
        );
        if (ldoFp) footprints.push(ldoFp);
        continue;
      }
    }

    const fp = createPcbFootprintFromComponent(comp, pinToNet);
    if (fp) footprints.push(fp);
  }

  // Synthesize virtual 2-pin KF301-2P power terminal J_PWR if MATRIX PSU CH1 or CH2 leads are connected
  let psuNegNet: string | null = null;
  if (psu && (psu.posTarget || psu.negTarget)) {
    const posNet = resolveNet(rawPosNet);
    const negNet = resolveNet(rawNegNet);
    if (posNet || negNet) {
      psuNegNet = negNet;
      footprints.unshift(
        createPowerHeaderFootprint({
          id: 'fp_j_pwr_ch1',
          designator: 'J_PWR',
          value: `+${psu.ch1V.toFixed(1)}V DC`,
          partNumber: 'KF301-2P',
          posPinName: '+V',
          negPinName: 'GND',
          posNetId: posNet,
          negNetId: negNet,
        })
      );
    }
  }

  if (psu && (psu.ch2PosTarget || psu.ch2NegTarget)) {
    const pos2Net = resolveNet(rawPos2Net);
    const neg2Net = resolveNet(rawNeg2Net);
    if (pos2Net || neg2Net) {
      if (!psuNegNet) psuNegNet = neg2Net;
      footprints.unshift(
        createPowerHeaderFootprint({
          id: 'fp_j_pwr_ch2',
          designator: 'J_PWR2',
          value: `+${psu.ch2V.toFixed(1)}V DC`,
          partNumber: 'KF301-2P',
          posPinName: '+V2',
          negPinName: 'GND',
          posNetId: pos2Net,
          negNetId: neg2Net,
        })
      );
    }
  }

  // Synthesize virtual 2-pin KF301-2P AC terminal J_AC if AC Source leads are connected
  let acNeutralNet: string | null = null;
  if (acSource && (acSource.hotTarget || acSource.neutralTarget)) {
    const hotNet = resolveNet(rawHotNet);
    const neutralNet = resolveNet(rawNeutralNet);
    if (hotNet || neutralNet) {
      acNeutralNet = neutralNet;
      footprints.unshift(
        createPowerHeaderFootprint({
          id: 'fp_j_ac',
          designator: 'J_AC',
          value:
            acSource.vrms > 0
              ? `${acSource.vrms >= 10 ? acSource.vrms.toFixed(0) : Number(acSource.vrms.toFixed(2))}V AC`
              : 'AC IN',
          partNumber: 'KF301-2P',
          posPinName: 'AC_L',
          negPinName: 'AC_N',
          posNetId: hotNet,
          negNetId: neutralNet,
          isAc: true,
        })
      );
    }
  }

  const gndNetId = detectGndNetId(footprints, psuNegNet, acNeutralNet);

  const baseDoc: PcbBoardDocument = {
    widthMm: PCB_MIN_WIDTH_MM,
    heightMm: PCB_MIN_HEIGHT_MM,
    thicknessMm: PCB_BOARD_THICKNESS_MM,
    soldermask: 'green',
    showGndPour: true,
    gndNetId,
    mountingHolesMm: makeDefaultMountingHoles(PCB_MIN_WIDTH_MM, PCB_MIN_HEIGHT_MM),
    footprints,
    traces: [],
    vias: [],
    ratsnest: [],
    drcViolations: [],
    routedNetCount: 0,
    totalRoutableNets: 0,
    assemblySteps: [],
  };

  if (footprints.length === 0) {
    return finalizePcbDocument(baseDoc);
  }

  return optimizePcbLayout(baseDoc);
}

// ==================== 3 BUILT-IN SAMPLE PCB CIRCUITS ====================

function makeSampleFootprint(
  id: string,
  catalogId: string,
  designator: string,
  pinNets: Record<string, string | null>,
  valueOverride?: string
): PcbFootprint {
  const dev = getCatalogDevice(catalogId);
  if (!dev) {
    throw new Error(`Unknown sample catalogId: ${catalogId}`);
  }
  const fakeComp: PlacedComponent = {
    id,
    catalogId,
    designator,
    value: valueOverride ?? dev.defaultValue,
    rotationDeg: 0,
    pins: [],
  };
  const map = new Map<string, string | null>(Object.entries(pinNets));
  const fp = createPcbFootprintFromComponent(fakeComp, map);
  if (!fp) {
    throw new Error(`CatalogId ${catalogId} is not PCB-eligible`);
  }
  return fp;
}

/**
 * Build one of 3 iconic, realistic, 100%-routed, 0-DRC-error sample PCB circuits
 * using real CircuitLoft catalog components & verified Blender GLBs.
 */
export function buildSamplePcbCircuit(sampleId: PcbSampleId): PcbBoardDocument {
  let footprints: PcbFootprint[] = [];
  let soldermask: PcbBoardDocument['soldermask'] = 'green';
  const gndNetId = 'GND';

  if (sampleId === 'led-driver') {
    soldermask = 'green';
    footprints = [
      createPowerHeaderFootprint({
        id: 'smp_j_pwr',
        designator: 'J_PWR',
        value: '+5V DC',
        partNumber: 'KF301-2P',
        posPinName: '+5V',
        negPinName: 'GND',
        posNetId: 'VCC_5V',
        negNetId: 'GND',
      }),
      makeSampleFootprint('smp_c1', 'cap-cer-100n', 'C1', { '1': 'VCC_5V', '2': 'GND' }, '100 nF'),
      makeSampleFootprint(
        'smp_sw1',
        'sw-tactile',
        'SW1',
        { '1A': 'VCC_5V', '1B': 'VCC_5V', '2A': 'SW_OUT', '2B': 'SW_OUT' },
        'Tactile'
      ),
      makeSampleFootprint('smp_r1', 'res-330', 'R1', { '1': 'SW_OUT', '2': 'LED_A' }, '330 Ω'),
      makeSampleFootprint('smp_d1', 'led-red', 'D1', { '1': 'LED_A', '2': 'GND' }, 'Red 5mm'),
    ];
  } else if (sampleId === 'zener-regulator') {
    soldermask = 'blue';
    footprints = [
      createPowerHeaderFootprint({
        id: 'smp_j_pwr',
        designator: 'J_PWR',
        value: '+12V IN',
        partNumber: 'KF301-2P',
        posPinName: '+12V',
        negPinName: 'GND',
        posNetId: 'VIN_12V',
        negNetId: 'GND',
      }),
      makeSampleFootprint('smp_r1', 'res-220', 'R1', { '1': 'VIN_12V', '2': 'VREG_5V1' }, '220 Ω'),
      // Uses upgraded /models/diode_zener_glass.glb (reverse-biased: K -> VREG_5V1, A -> GND)
      makeSampleFootprint(
        'smp_dz1',
        'diode-zener-5v1',
        'DZ1',
        { A: 'GND', K: 'VREG_5V1' },
        '5.1V Zener'
      ),
      makeSampleFootprint('smp_c1', 'cap-elec-100u', 'C1', { '1': 'VREG_5V1', '2': 'GND' }, '100 µF'),
      makeSampleFootprint('smp_c2', 'cap-cer-100n', 'C2', { '1': 'VREG_5V1', '2': 'GND' }, '100 nF'),
      makeSampleFootprint('smp_r2', 'res-1k', 'R2', { '1': 'VREG_5V1', '2': 'GND' }, '1 kΩ'),
      makeSampleFootprint('smp_r3', 'res-330', 'R3', { '1': 'VREG_5V1', '2': 'LED_A' }, '330 Ω'),
      makeSampleFootprint('smp_d1', 'led-green', 'D1', { '1': 'LED_A', '2': 'GND' }, 'Green 5mm'),
    ];
  } else {
    // 'ne555-blinker' — iconic astable NE555 flasher spanning all 5 IPC height tiers
    soldermask = 'teal';
    footprints = [
      createPowerHeaderFootprint({
        id: 'smp_j_pwr',
        designator: 'J_PWR',
        value: '+5V DC',
        partNumber: 'KF301-2P',
        posPinName: '+5V',
        negPinName: 'GND',
        posNetId: 'VCC_5V',
        negNetId: 'GND',
      }),
      makeSampleFootprint('smp_r1', 'res-10k', 'R1', { '1': 'VCC_5V', '2': 'DIS' }, '10 kΩ'),
      makeSampleFootprint('smp_r2', 'res-10k', 'R2', { '1': 'DIS', '2': 'TIMING' }, '10 kΩ'),
      makeSampleFootprint('smp_c1', 'cap-elec-10u', 'C1', { '1': 'TIMING', '2': 'GND' }, '10 µF'),
      makeSampleFootprint('smp_c2', 'cap-cer-10n', 'C2', { '1': 'CTRL', '2': 'GND' }, '10 nF'),
      makeSampleFootprint(
        'smp_u1',
        'ic-ne555',
        'U1',
        {
          '1': 'GND',
          '2': 'TIMING',
          '3': 'OUT',
          '4': 'VCC_5V',
          '5': 'CTRL',
          '6': 'TIMING',
          '7': 'DIS',
          '8': 'VCC_5V',
        },
        'NE555P'
      ),
      makeSampleFootprint('smp_r3', 'res-330', 'R3', { '1': 'OUT', '2': 'LED_A' }, '330 Ω'),
      makeSampleFootprint('smp_d1', 'led-red', 'D1', { '1': 'LED_A', '2': 'GND' }, 'Red 5mm'),
    ];
  }

  const baseDoc: PcbBoardDocument = {
    widthMm: PCB_MIN_WIDTH_MM,
    heightMm: PCB_MIN_HEIGHT_MM,
    thicknessMm: PCB_BOARD_THICKNESS_MM,
    soldermask,
    showGndPour: true,
    gndNetId,
    mountingHolesMm: makeDefaultMountingHoles(PCB_MIN_WIDTH_MM, PCB_MIN_HEIGHT_MM),
    footprints,
    traces: [],
    vias: [],
    ratsnest: [],
    drcViolations: [],
    routedNetCount: 0,
    totalRoutableNets: 0,
    assemblySteps: [],
  };

  return optimizePcbLayout(baseDoc);
}
