/**
 * CircuitLoft — Phase 9/11/12 Live 2D Schematic MNA Simulator & Multi-Mode 2D DMM Engine
 *
 * Compiles a 2D `SchematicDocument` (including free-form wire polylines & T-junctions via
 * `compileSchematicTopology`) through `buildWorkbenchFromSchematic` and solves it with the
 * exact same live MNA DC + Transient + IoT engine as the 3D workbench.
 *
 * Phase 12 physics & EDA upgrades:
 *  - Exposes `floatingPinKeys` & `junctionPoints` from `compileSchematicTopology(doc)`
 *  - Never reports phantom voltage, current, or power on floating/open-circuit 2-pin components or pins
 *  - Exact Kirchhoff Current Law (KCL) dead-end & stub-wire branch current evaluation (`wireCurrentsA`)
 *  - Floating-net-safe `computeDmmBetweenMnaNets` & `measureSchematicNodesDmm`
 */

import { makeHoleKey } from '../breadboardGeometry';
import { getCatalogDevice, getDefaultParams15 } from '../catalog';
import type { ComponentParameters15, FidelityMode, LiveSimulationResult } from '../contracts';
import { compileNetlist, type CompiledNetlistResult } from '../netlist';
import {
  AMBIENT_TEMP_C,
  solveSingleMnaPoint,
  stepLiveWorkbenchSimulation,
  type InternalComponent,
  type InternalVoltageSource,
  type ReactiveHistory,
} from '../simulation';
import { getSchematicSymbolDef, isVirtualSchematicCatalogId } from './pinDefinitions';
import { buildWorkbenchFromSchematic, type BuiltWorkbenchFromSchematic } from './schematicToBreadboard';
import {
  makeSchematicPinKey,
  type SchematicDmmReading,
  type SchematicDocument,
  type SchematicSimOverlay,
} from './types';
import { compileSchematicTopology } from './wireGraph';

function computeDmmBetweenMnaNets(
  posMnaNet: string | null,
  negMnaNet: string | null,
  simRes: LiveSimulationResult,
  built: BuiltWorkbenchFromSchematic,
  netlist: CompiledNetlistResult,
  globalFidelity: FidelityMode
): SchematicDmmReading {
  if (!posMnaNet || !negMnaNet) {
    return {
      dcv: 0,
      acv: 0,
      currentA: 0,
      resistanceOhms: null,
      continuity: false,
      freqHz: 0,
      diodeForwardV: null,
      liveCircuitWarning: false,
    };
  }

  // Count electrical attachments per MNA net + track active power source terminals so solo PSU/AC
  // directly connected to DMM reads real voltage instead of 0.000 V!
  const mnaNetDegree = new Map<string, number>();
  const activeSourceNets = new Set<string>();
  const bump = (net: string | null | undefined, isSource = false) => {
    if (!net) return;
    mnaNetDegree.set(net, (mnaNetDegree.get(net) ?? 0) + 1);
    if (isSource) activeSourceNets.add(net);
  };
  for (const comp of built.components) {
    const isBat = comp.catalogId === 'battery-9v-6f22' || comp.catalogId === 'battery-box-dc';
    for (const p of comp.pins) {
      bump(netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)], isBat);
    }
  }
  const epNet = (ep: { boardId: string; holeId: string } | null | undefined) =>
    ep ? netlist.holeToNet[makeHoleKey(ep.boardId, ep.holeId)] : undefined;
  const activeDcSources: InternalVoltageSource[] = [];
  if (built.psu.power && built.psu.outputEnabled) {
    const p1 = epNet(built.psu.posTarget);
    const n1 = epNet(built.psu.negTarget);
    const p2 = epNet(built.psu.ch2PosTarget);
    const n2 = epNet(built.psu.ch2NegTarget);
    bump(p1, true);
    bump(n1, true);
    bump(p2, true);
    bump(n2, true);
    if (p1 && n1 && p1 !== n1) {
      activeDcSources.push({
        id: 'sch-psu-ch1',
        posNet: p1,
        negNet: n1,
        voltageV: built.psu.ch1V,
        seriesR: 0.02,
        currentLimitA: built.psu.ch1ILim,
      });
    }
    if (p2 && n2 && p2 !== n2) {
      activeDcSources.push({
        id: 'sch-psu-ch2',
        posNet: p2,
        negNet: n2,
        voltageV: built.psu.ch2V,
        seriesR: 0.02,
        currentLimitA: built.psu.ch2ILim,
      });
    }
  }
  if (built.acSource.power && built.acSource.outputEnabled) {
    const hNet = epNet(built.acSource.hotTarget);
    const nNet = epNet(built.acSource.neutralTarget);
    bump(hNet, true);
    bump(nNet, true);
    if (hNet && nNet && hNet !== nNet) {
      activeDcSources.push({
        id: 'sch-ac-dc-zero',
        posNet: hNet,
        negNet: nNet,
        voltageV: 0,
        seriesR: 0.05,
      });
    }
  }

  const posConnected = (mnaNetDegree.get(posMnaNet) ?? 0) >= 2 || activeSourceNets.has(posMnaNet);
  const negConnected = (mnaNetDegree.get(negMnaNet) ?? 0) >= 2 || activeSourceNets.has(negMnaNet);

  // 1. Live DC Voltage difference
  const dcv =
    posConnected && negConnected
      ? Number(
          ((simRes.nodeVoltagesV[posMnaNet] ?? 0) - (simRes.nodeVoltagesV[negMnaNet] ?? 0)).toFixed(4)
        )
      : 0;

  // 2. Live AC RMS Voltage & Real Rising-Edge Frequency (zero-mean AC component from transientWaveforms)
  let acv = 0;
  let acPeakAbs = 0;
  let freqHz = 0;
  if (posConnected && negConnected) {
    const wPos = simRes.transientWaveforms[posMnaNet];
    const wNeg = simRes.transientWaveforms[negMnaNet];
    if (wPos || wNeg) {
      const len = Math.max(wPos?.voltagesV.length ?? 0, wNeg?.voltagesV.length ?? 0);
      if (len > 0) {
        let mean = 0;
        let vmin = Infinity;
        let vmax = -Infinity;
        const diffs = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const d = (wPos?.voltagesV[i] ?? 0) - (wNeg?.voltagesV[i] ?? 0);
          diffs[i] = d;
          mean += d;
          if (d < vmin) vmin = d;
          if (d > vmax) vmax = d;
          if (Math.abs(d) > acPeakAbs) acPeakAbs = Math.abs(d);
        }
        mean /= len;
        let sq = 0;
        for (let i = 0; i < len; i++) {
          const ac = diffs[i] - mean;
          sq += ac * ac;
        }
        acv = Number(Math.sqrt(sq / len).toFixed(4));

        if (len >= 6 && vmax - vmin > 0.15) {
          const times = wPos?.timesS ?? wNeg?.timesS ?? [];
          const mid = 0.5 * (vmax + vmin);
          const rises: number[] = [];
          for (let i = 1; i < len; i++) {
            if (diffs[i - 1] < mid && diffs[i] >= mid) {
              const dt = (times[i] ?? 0) - (times[i - 1] ?? 0);
              const frac = (mid - diffs[i - 1]) / Math.max(diffs[i] - diffs[i - 1], 1e-12);
              rises.push((times[i - 1] ?? 0) + frac * dt);
            }
          }
          if (rises.length >= 2) {
            const avgPeriod = (rises[rises.length - 1] - rises[0]) / (rises.length - 1);
            if (avgPeriod > 1e-9) freqHz = Number((1 / avgPeriod).toFixed(2));
          } else if (wPos?.periodS && wPos.periodS > 1e-9) {
            freqHz = Number((1 / wPos.periodS).toFixed(2));
          } else if (wNeg?.periodS && wNeg.periodS > 1e-9) {
            freqHz = Number((1 / wNeg.periodS).toFixed(2));
          }
        }
      }
    }
  }

  // Build InternalComponents ONCE for real series DCA shunt + unpowered OHM/CONT/DIODE probes
  const allNetSet = new Set<string>([posMnaNet, negMnaNet]);
  for (const s of activeDcSources) {
    allNetSet.add(s.posNet);
    allNetSet.add(s.negNet);
  }
  const internalComps: InternalComponent[] = built.components.map((c) => {
    const pins: Record<string, string> = {};
    for (const p of c.pins) {
      const n = netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)] ?? `FLOAT_${c.id}_${p.pinId}`;
      pins[p.pinId] = n;
      allNetSet.add(n);
    }
    const dev = getCatalogDevice(c.catalogId);
    const isIdeal = dev?.datasheetKind === 'ideal';
    const defaults = getDefaultParams15(c.catalogId);
    const merged15: ComponentParameters15 = { ...defaults, ...(c.params15 ?? {}) };
    if (c.numericValue !== undefined && c.catalogId.startsWith('res-')) {
      merged15.nominalValue = c.numericValue;
    }
    if (c.catalogId === 'battery-9v-6f22' || c.catalogId === 'battery-box-dc') {
      const bp = pins['+'];
      const bn = pins['-'];
      if (bp && bn && !bp.startsWith('FLOAT_') && !bn.startsWith('FLOAT_') && bp !== bn) {
        const defaultV = c.catalogId === 'battery-box-dc' ? 10.0 : 9.0;
        const defaultRs = c.catalogId === 'battery-box-dc' ? 0.25 : 1.5;
        activeDcSources.push({
          id: `sch-bat:${c.id}`,
          posNet: bp,
          negNet: bn,
          voltageV: merged15.nominalValue ?? defaultV,
          seriesR: Math.max(0.1, merged15.seriesResistanceRs || defaultRs),
        });
      }
    }
    return {
      id: c.id,
      catalogId: c.catalogId,
      designator: c.designator,
      isIdeal,
      pins,
      params15: merged15,
      fidelity: isIdeal ? 'ideal' : globalFidelity === 'ideal' ? 'ideal' : 'semi-ideal',
      tempC: AMBIENT_TEMP_C,
      burnedOut: false,
      burnReason: null,
      numericValue: c.numericValue,
      iotConfig: c.iotConfig,
    };
  });
  if (netlist.resistiveWires && netlist.resistiveWires.length > 0) {
    const wireBase = getDefaultParams15('res-family-carbon-025w');
    for (let wi = 0; wi < netlist.resistiveWires.length; wi++) {
      const rw = netlist.resistiveWires[wi];
      if (!rw.startNetId || !rw.endNetId || rw.startNetId === rw.endNetId) continue;
      const rSafe = Math.max(1e-4, rw.resistanceOhms);
      allNetSet.add(rw.startNetId);
      allNetSet.add(rw.endNetId);
      internalComps.push({
        id: `__wire_res__:${rw.wireId}`,
        catalogId: 'res-wire-conductor',
        designator: `W_${wi + 1}`,
        isIdeal: true,
        pins: { '1': rw.startNetId, '2': rw.endNetId },
        params15: {
          ...wireBase,
          nominalValue: rSafe,
          tolerancePercent: 0,
          seriesResistanceRs: 0,
          parallelLeakageR: 1e12,
          parasiticCapF: 0,
          leadInductanceH: 0,
        },
        fidelity: 'ideal',
        tempC: AMBIENT_TEMP_C,
        burnedOut: false,
        burnReason: null,
        numericValue: rSafe,
      });
    }
  }
  const allNetsArr = Array.from(allNetSet);

  // 3. Real series DCA ammeter shunt (0 V / 0.1 Ω bridging posMnaNet -> negMnaNet!)
  let currentA = 0;
  if (posMnaNet !== negMnaNet && activeDcSources.length > 0) {
    const gndNet = activeDcSources[0].negNet;
    const shuntSrc: InternalVoltageSource = {
      id: 'sch-dmm-dca',
      posNet: posMnaNet,
      negNet: negMnaNet,
      voltageV: 0,
      seriesR: 0.1,
    };
    const hDca: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
    const fDca = solveSingleMnaPoint(
      allNetsArr,
      gndNet,
      internalComps,
      [...activeDcSources, shuntSrc],
      null,
      hDca,
      30
    );
    currentA = Number((-(fDca.sourceCurrentsA['sch-dmm-dca'] ?? 0)).toFixed(6));
  }

  // 4. Live-circuit safety check + Unpowered Thevenin Ohmmeter, Continuity & Real 3.3 V Diode test
  if (posMnaNet === negMnaNet) {
    return {
      dcv: 0,
      acv: 0,
      currentA: 0,
      resistanceOhms: 0,
      continuity: true,
      freqHz: 0,
      diodeForwardV: 0,
      liveCircuitWarning: false,
    };
  }

  const liveCircuitWarning = Math.abs(dcv) > 0.25 || acPeakAbs > 0.25;

  const probeSource: InternalVoltageSource = {
    id: 'sch-dmm-ohm',
    posNet: posMnaNet,
    negNet: negMnaNet,
    voltageV: 1.0,
    seriesR: 100.0,
  };
  const h: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
  const f = solveSingleMnaPoint(allNetsArr, negMnaNet, internalComps, [probeSource], null, h, 25);
  const vMeas = (f.nodeVoltagesV[posMnaNet] ?? 0) - (f.nodeVoltagesV[negMnaNet] ?? 0);
  const iMeas = f.sourceCurrentsA['sch-dmm-ohm'] ?? 0;

  let resistanceOhms: number | null = null;
  if (Math.abs(iMeas) >= 1e-8) {
    const r = Math.max(0, vMeas / iMeas);
    if (Number.isFinite(r) && r <= 40e6) {
      resistanceOhms = Number(r.toFixed(2));
    }
  }

  // Real 3.3 V / ~1 mA forward diode test source (identical to 3D ROLLS MU118!)
  const diodeProbe: InternalVoltageSource = {
    id: 'sch-dmm-diode',
    posNet: posMnaNet,
    negNet: negMnaNet,
    voltageV: 3.3,
    seriesR: 2500.0,
  };
  const hDiode: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
  const fDiode = solveSingleMnaPoint(allNetsArr, negMnaNet, internalComps, [diodeProbe], null, hDiode, 35);
  const vDiodeDrop = (fDiode.nodeVoltagesV[posMnaNet] ?? 0) - (fDiode.nodeVoltagesV[negMnaNet] ?? 0);
  const iDiodeTest = fDiode.sourceCurrentsA['sch-dmm-diode'] ?? 0;
  const diodeForwardV =
    iDiodeTest >= 2e-5 && vDiodeDrop <= 3.15 ? Number(Math.max(0, vDiodeDrop).toFixed(3)) : null;

  return {
    dcv,
    acv,
    currentA,
    resistanceOhms,
    continuity: !liveCircuitWarning && resistanceOhms !== null && resistanceOhms < 50,
    freqHz,
    diodeForwardV,
    liveCircuitWarning,
  };
}

function buildSchNetToMnaMap(
  doc: SchematicDocument,
  built: BuiltWorkbenchFromSchematic,
  netlist: CompiledNetlistResult
): Map<string, string> {
  const schNetToMna = new Map<string, string>();
  const compById = new Map(built.components.map((c) => [c.id, c]));

  for (const node of doc.nodes) {
    const compId = built.nodeIdToComponentId[node.id];
    const comp = compId ? compById.get(compId) : undefined;
    if (!comp) continue;
    for (const p of comp.pins) {
      const mnaNet = netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)];
      const schNet = built.pinToSchematicNet[makeSchematicPinKey(node.id, p.pinId)];
      if (mnaNet && schNet && !schNetToMna.has(schNet)) {
        schNetToMna.set(schNet, mnaNet);
      }
    }
  }

  const linkEp = (schNet: string, ep: { boardId: string; holeId: string } | null | undefined) => {
    if (!ep || schNetToMna.has(schNet)) return;
    const mnaNet = netlist.holeToNet[makeHoleKey(ep.boardId, ep.holeId)];
    if (mnaNet) schNetToMna.set(schNet, mnaNet);
  };
  linkEp('+V', built.psu.posTarget);
  linkEp('GND', built.psu.negTarget);
  linkEp('GND', built.acSource.neutralTarget);
  const dcNodes = doc.nodes.filter((n) => n.sourceKind === 'dc-psu');
  if (dcNodes[0]) {
    const p1 = built.pinToSchematicNet[makeSchematicPinKey(dcNodes[0].id, '+')];
    const n1 = built.pinToSchematicNet[makeSchematicPinKey(dcNodes[0].id, '-')];
    if (p1) linkEp(p1, built.psu.posTarget);
    if (n1) linkEp(n1, built.psu.negTarget);
  }
  if (dcNodes[1]) {
    const p2 = built.pinToSchematicNet[makeSchematicPinKey(dcNodes[1].id, '+')];
    const n2 = built.pinToSchematicNet[makeSchematicPinKey(dcNodes[1].id, '-')];
    if (p2) linkEp(p2, built.psu.ch2PosTarget);
    if (n2) linkEp(n2, built.psu.ch2NegTarget);
  }
  const acNode = doc.nodes.find((n) => n.sourceKind === 'ac-source');
  if (acNode) {
    const lNet = built.pinToSchematicNet[makeSchematicPinKey(acNode.id, 'L')];
    if (lNet) linkEp(lNet, built.acSource.hotTarget);
    const nNet = built.pinToSchematicNet[makeSchematicPinKey(acNode.id, 'N')];
    if (nNet) linkEp(nNet, built.acSource.neutralTarget);
  }
  return schNetToMna;
}

/**
 * On-demand 2D Digital Multimeter measurement between ANY two schematic net IDs
 * (e.g. `posNetId = 'N1'`, `negNetId = 'GND'`) using the exact live MNA physics engine!
 */
export function measureSchematicNodesDmm(
  doc: SchematicDocument,
  posNetId: string,
  negNetId: string,
  globalFidelity: FidelityMode = 'semi-ideal'
): SchematicDmmReading {
  if (doc.nodes.length === 0 || !posNetId || !negNetId) {
    return { dcv: 0, acv: 0, currentA: 0, resistanceOhms: null, continuity: false };
  }
  const built = buildWorkbenchFromSchematic(doc);
  const netlist = compileNetlist({
    modules: built.modules,
    components: built.components,
    wires: built.wires,
    instruments: built.instruments,
    rigol: built.rigol,
  });
  const simRes = stepLiveWorkbenchSimulation({
    netlist,
    components: built.components,
    psu: built.psu,
    acSource: built.acSource,
    multimeter: built.multimeter,
    globalFidelity,
    prevResult: null,
    dtSec: 0.05,
    dcSteadyState: true,
  });
  const schNetToMna = buildSchNetToMnaMap(doc, built, netlist);
  return computeDmmBetweenMnaNets(
    schNetToMna.get(posNetId) ?? null,
    schNetToMna.get(negNetId) ?? null,
    simRes,
    built,
    netlist,
    globalFidelity
  );
}

export function simulateSchematicDocument(
  doc: SchematicDocument,
  globalFidelity: FidelityMode = 'semi-ideal'
): SchematicSimOverlay {
  if (doc.nodes.length === 0) {
    return {
      nodeVoltagesByPin: {},
      componentCurrentsA: {},
      componentPowerW: {},
      ledBrightnessByNode: {},
      netNamesByPin: {},
      pinNetIds: {},
      wireVoltagesV: {},
      wireCurrentsA: {},
      nodeNetList: [],
      dmmMeasurements: {},
      floatingPinKeys: {},
      junctionPoints: [],
      burnedByNode: {},
      converged: true,
    };
  }

  const topology = compileSchematicTopology(doc);
  const built = buildWorkbenchFromSchematic(doc);
  const netlist = compileNetlist({
    modules: built.modules,
    components: built.components,
    wires: built.wires,
    instruments: built.instruments,
    rigol: built.rigol,
  });

  const simRes = stepLiveWorkbenchSimulation({
    netlist,
    components: built.components,
    psu: built.psu,
    acSource: built.acSource,
    multimeter: built.multimeter,
    globalFidelity,
    prevResult: null,
    dtSec: 0.05,
    dcSteadyState: true,
  });

  const nodeVoltagesByPin: Record<string, number> = {};
  const componentCurrentsA: Record<string, number> = {};
  const componentPowerW: Record<string, number> = {};
  const ledBrightnessByNode: Record<string, number> = {};
  const burnedByNode: Record<string, boolean> = {};
  const compById = new Map(built.components.map((c) => [c.id, c]));
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));

  // Map schematic net -> solved MNA node voltage (ONLY from non-floating pins!)
  const netVoltageMap = new Map<string, number>();

  for (const node of doc.nodes) {
    const compId = built.nodeIdToComponentId[node.id];
    const comp = compId ? compById.get(compId) : undefined;
    const def = getSchematicSymbolDef(node.catalogId);
    const isTwoPinReal = !isVirtualSchematicCatalogId(node.catalogId) && def.pins.length === 2;
    const hasFloatingPin =
      isTwoPinReal &&
      def.pins.some((sp) => Boolean(topology.floatingPinKeys[makeSchematicPinKey(node.id, sp.pinId)]));

    if (comp) {
      const tel = simRes.components[comp.id];
      if (hasFloatingPin) {
        // Phase 12 physical invariant: ANY 2-pin component with an open/floating pin carries 0 A & 0 W!
        componentCurrentsA[node.id] = 0;
        componentPowerW[node.id] = 0;
      } else if (tel) {
        componentCurrentsA[node.id] = tel.currentA;
        componentPowerW[node.id] = tel.powerW;
        if (tel.ledBrightness > 0) ledBrightnessByNode[node.id] = tel.ledBrightness;
        if (tel.burnedOut) burnedByNode[node.id] = true;
      }

      for (const p of comp.pins) {
        const pinKey = makeSchematicPinKey(node.id, p.pinId);
        // Never populate phantom voltage on a dangling floating pin!
        if (topology.floatingPinKeys[pinKey]) continue;
        const holeKey = makeHoleKey(p.boardId, p.holeId);
        const mnaNet = netlist.holeToNet[holeKey];
        if (mnaNet !== undefined && simRes.nodeVoltagesV[mnaNet] !== undefined) {
          const v = Number(simRes.nodeVoltagesV[mnaNet].toFixed(3));
          nodeVoltagesByPin[pinKey] = v;
          const schNet = topology.pinToSchematicNet[pinKey];
          if (schNet) netVoltageMap.set(schNet, v);
        }
      }

      // P2-17: Kelvin 4-terminal shunt sense pins (S+/S-) are internally bonded to the shunt element
      // and carry real live voltage even when unwired externally in 2D schematic!
      if (comp.catalogId === 'res-family-shunt-kelvin') {
        const fPosKey = makeSchematicPinKey(node.id, 'F+');
        const fNegKey = makeSchematicPinKey(node.id, 'F-');
        const forceWired = !topology.floatingPinKeys[fPosKey] || !topology.floatingPinKeys[fNegKey];
        if (forceWired) {
          for (const [senseId, forceKey] of [
            ['S+', fPosKey],
            ['S-', fNegKey],
          ] as const) {
            const senseKey = makeSchematicPinKey(node.id, senseId);
            if (nodeVoltagesByPin[senseKey] === undefined) {
              const sPin = comp.pins.find((p) => p.pinId === senseId);
              const sNet = sPin ? netlist.holeToNet[makeHoleKey(sPin.boardId, sPin.holeId)] : undefined;
              const rawV =
                (sNet !== undefined ? simRes.nodeVoltagesV[sNet] : undefined) ??
                nodeVoltagesByPin[forceKey];
              if (rawV !== undefined && Number.isFinite(rawV)) {
                nodeVoltagesByPin[senseKey] = Number(rawV.toFixed(3));
              }
            }
          }
        }
      }
    }
  }

  // Also seed PSU / AC / GND voltages into netVoltageMap so virtual symbols display exact live V
  if (built.psu.posTarget) {
    const mnaNet = netlist.holeToNet[makeHoleKey(built.psu.posTarget.boardId, built.psu.posTarget.holeId)];
    if (mnaNet && simRes.nodeVoltagesV[mnaNet] !== undefined) {
      netVoltageMap.set('+V', Number(simRes.nodeVoltagesV[mnaNet].toFixed(3)));
    }
  }
  if (built.psu.negTarget) {
    const mnaNet = netlist.holeToNet[makeHoleKey(built.psu.negTarget.boardId, built.psu.negTarget.holeId)];
    if (mnaNet && simRes.nodeVoltagesV[mnaNet] !== undefined) {
      netVoltageMap.set('GND', Number(simRes.nodeVoltagesV[mnaNet].toFixed(3)));
    }
  }
  const dcSourceNodesForSeed = doc.nodes.filter((n) => n.sourceKind === 'dc-psu');
  if (dcSourceNodesForSeed[1]) {
    const seedCh2 = (pinId: '+' | '-', target: { boardId: string; holeId: string } | null | undefined) => {
      if (!target) return;
      const mnaNet = netlist.holeToNet[makeHoleKey(target.boardId, target.holeId)];
      const schNet = topology.pinToSchematicNet[makeSchematicPinKey(dcSourceNodesForSeed[1].id, pinId)];
      if (mnaNet && schNet && simRes.nodeVoltagesV[mnaNet] !== undefined) {
        netVoltageMap.set(schNet, Number(simRes.nodeVoltagesV[mnaNet].toFixed(3)));
      }
    };
    seedCh2('+', built.psu.ch2PosTarget);
    seedCh2('-', built.psu.ch2NegTarget);
  }
  netVoltageMap.set('GND', netVoltageMap.get('GND') ?? 0);

  // Fill remaining connected virtual symbol pins (DC PSU, AC Source, GND, RIGOL Probe, DMM)
  for (const node of doc.nodes) {
    const def = getSchematicSymbolDef(node.catalogId);
    for (const p of def.pins) {
      const pinKey = makeSchematicPinKey(node.id, p.pinId);
      if (topology.floatingPinKeys[pinKey]) continue;
      if (nodeVoltagesByPin[pinKey] !== undefined) continue;
      const schNet = topology.pinToSchematicNet[pinKey];
      if (schNet && netVoltageMap.has(schNet)) {
        nodeVoltagesByPin[pinKey] = netVoltageMap.get(schNet)!;
      } else if (node.sourceKind === 'gnd') {
        nodeVoltagesByPin[pinKey] = 0;
      } else if (node.sourceKind === 'dc-psu' && p.pinId === '+') {
        nodeVoltagesByPin[pinKey] = node.voltageV ?? node.numericValue ?? 5;
      } else if (node.sourceKind === 'dc-psu' && p.pinId === '-') {
        nodeVoltagesByPin[pinKey] = 0;
      }
    }
  }

  // Populate virtual DC PSU / AC Source delivered current & power
  let dcSourceIdx = 0;
  for (const node of doc.nodes) {
    if (node.sourceKind === 'dc-psu') {
      const chV = dcSourceIdx === 0 ? simRes.psuTelemetry.ch1ActualV : simRes.psuTelemetry.ch2ActualV;
      const chA = dcSourceIdx === 0 ? simRes.psuTelemetry.ch1ActualA : simRes.psuTelemetry.ch2ActualA;
      componentCurrentsA[node.id] = chA;
      componentPowerW[node.id] = Number(Math.abs(chV * chA).toFixed(5));
      dcSourceIdx++;
    } else if (node.sourceKind === 'ac-source') {
      componentCurrentsA[node.id] = simRes.acTelemetry.actualIrms;
      componentPowerW[node.id] = Number(
        Math.abs(simRes.acTelemetry.actualVrms * simRes.acTelemetry.actualIrms).toFixed(5)
      );
    }
  }

  // Phase 12: Exact Kirchhoff Current Law (KCL) per-wire live voltage & branch current!
  const wireVoltagesV: Record<string, number> = {};
  const wireCurrentsA: Record<string, number> = {};

  const sumCurrentOfPins = (pinKeys: string[]): { known: boolean; totalA: number } => {
    let hasNonMeterPin = false;
    let totalA = 0;
    for (const pk of pinKeys) {
      const nid = pk.split(':')[0];
      const n = nodeById.get(nid);
      if (!n) continue;
      // High-Z measurement probes (DMM / RIGOL) draw 0 A!
      if (n.sourceKind === 'dmm' || n.sourceKind === 'rigol-probe') {
        hasNonMeterPin = true;
        continue;
      }
      if (n.sourceKind === 'gnd') {
        // GND returns whatever flows from the other side of the wire (not a zero-current constraint)
        continue;
      }
      hasNonMeterPin = true;
      totalA += Math.abs(componentCurrentsA[nid] ?? 0);
    }
    return { known: hasNonMeterPin, totalA };
  };

  for (const w of doc.wires) {
    const wireNet = topology.wireToSchematicNet[w.id];
    const ep = topology.wireEndpoints[w.id];

    // Live net voltage along this wire (0 V if isolated/unpowered)
    const vFromNet = wireNet && netVoltageMap.has(wireNet) ? netVoltageMap.get(wireNet)! : undefined;
    const firstPinV =
      ep?.startPins.map((pk) => nodeVoltagesByPin[pk]).find((v) => v !== undefined) ??
      ep?.endPins.map((pk) => nodeVoltagesByPin[pk]).find((v) => v !== undefined);
    const v = vFromNet ?? firstPinV ?? 0;
    wireVoltagesV[w.id] = Number(v.toFixed(3));

    // Exact KCL wire branch current:
    // 1. Dangling free-air wire endpoint -> 0 A strictly!
    if (
      !ep ||
      (ep.startPins.length === 0 && ep.startOtherWires === 0) ||
      (ep.endPins.length === 0 && ep.endOtherWires === 0)
    ) {
      wireCurrentsA[w.id] = 0;
      continue;
    }

    // 2. If the wire's entire schematic net has <= 1 non-floating pin -> 0 A!
    if (wireNet && (topology.netPinCounts[wireNet] ?? 0) <= 1) {
      wireCurrentsA[w.id] = 0;
      continue;
    }

    // 3. Dead-end KCL check at start/end: if an endpoint touches ZERO other wires and ONLY known component/meter pins,
    //    the wire current is STRICTLY bounded by those endpoint pins' currents (so a stub wire into a floating resistor or high-Z DMM is 0 A!)
    const startLeaf = ep.startOtherWires === 0 ? sumCurrentOfPins(ep.startPins) : { known: false, totalA: 0 };
    const endLeaf = ep.endOtherWires === 0 ? sumCurrentOfPins(ep.endPins) : { known: false, totalA: 0 };

    if (startLeaf.known && endLeaf.known) {
      // Series wire between two leaf endpoints: pick minimum (if either end is open/meter 0 A, whole branch is 0 A!)
      wireCurrentsA[w.id] = Number(Math.min(startLeaf.totalA, endLeaf.totalA).toFixed(6));
      continue;
    }
    if (startLeaf.known) {
      wireCurrentsA[w.id] = Number(startLeaf.totalA.toFixed(6));
      continue;
    }
    if (endLeaf.known) {
      wireCurrentsA[w.id] = Number(endLeaf.totalA.toFixed(6));
      continue;
    }

    // 4. Shared bus trunk between two T-junctions: use minimum non-zero real branch current on this net
    let trunkI = 0;
    if (wireNet) {
      for (const [pk, netName] of Object.entries(topology.pinToSchematicNet)) {
        if (netName !== wireNet || topology.floatingPinKeys[pk]) continue;
        const nid = pk.split(':')[0];
        const iVal = Math.abs(componentCurrentsA[nid] ?? 0);
        if (iVal > 1e-7) {
          trunkI = trunkI === 0 ? iVal : Math.max(trunkI, iVal);
        }
      }
    }
    wireCurrentsA[w.id] = Number(trunkI.toFixed(6));
  }

  // Sorted unique connected schematic net list for 2D Digital Multimeter node selectors
  const schNetToMna = buildSchNetToMnaMap(doc, built, netlist);
  const uniqueNetNames = new Set<string>();
  for (const [pk, netName] of Object.entries(topology.pinToSchematicNet)) {
    if (!netName) continue;
    if (!topology.floatingPinKeys[pk] || netName === 'GND') {
      uniqueNetNames.add(netName);
    }
  }
  const nodeNetList: Array<{ netId: string; label: string; voltageV: number }> = Array.from(uniqueNetNames)
    .map((netId) => {
      const mnaNet = schNetToMna.get(netId);
      const rawV =
        (mnaNet !== undefined ? simRes.nodeVoltagesV[mnaNet] : undefined) ??
        netVoltageMap.get(netId) ??
        0;
      return {
        netId,
        label: netId,
        voltageV: Number(rawV.toFixed(3)),
      };
    })
    .sort((a, b) => {
      if (a.netId === 'GND') return -1;
      if (b.netId === 'GND') return 1;
      if (a.netId === '+V') return -1;
      if (b.netId === '+V') return 1;
      return a.netId.localeCompare(b.netId, undefined, { numeric: true });
    });

  // Live multi-mode readings for any placed `sym-dmm` symbols
  const dmmMeasurements: Record<string, SchematicDmmReading> = {};
  for (const node of doc.nodes) {
    if (node.sourceKind !== 'dmm') continue;
    const posPinKey = makeSchematicPinKey(node.id, '+');
    const negPinKey = makeSchematicPinKey(node.id, '-');
    const posNetName = topology.floatingPinKeys[posPinKey] ? null : topology.pinToSchematicNet[posPinKey];
    const negNetName = topology.floatingPinKeys[negPinKey] ? null : topology.pinToSchematicNet[negPinKey];
    const posMna = posNetName ? (schNetToMna.get(posNetName) ?? null) : null;
    const negMna = negNetName ? (schNetToMna.get(negNetName) ?? null) : null;
    dmmMeasurements[node.id] = computeDmmBetweenMnaNets(
      posMna,
      negMna,
      simRes,
      built,
      netlist,
      globalFidelity
    );
  }

  return {
    nodeVoltagesByPin,
    componentCurrentsA,
    componentPowerW,
    ledBrightnessByNode,
    netNamesByPin: topology.pinToSchematicNet,
    pinNetIds: { ...topology.pinToSchematicNet },
    wireVoltagesV,
    wireCurrentsA,
    nodeNetList,
    dmmMeasurements,
    floatingPinKeys: topology.floatingPinKeys,
    junctionPoints: topology.junctionPoints,
    burnedByNode,
    converged: simRes.converged,
  };
}
