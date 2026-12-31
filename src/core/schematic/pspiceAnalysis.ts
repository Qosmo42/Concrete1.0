/**
 * CircuitLoft — Phase 10 PSpice Pro Multi-Domain Circuit Analysis Engine
 *
 * Strictly stays inside the lazy `schematic-studio` chunk (`src/core/schematic/**`).
 * Supports all 4 standard engineering SPICE analysis domains on any 2D `SchematicDocument`:
 *  1. `bias`      — Full DC Operating Point (Node Voltages + Component V / I / W Table)
 *  2. `dc-sweep`  — Nonlinear DC Transfer / I–V Characteristic Sweep (Diode knee, Zener, LED, BJT, MOSFET)
 *  3. `transient` — Backward-Euler Time-Domain Transient (RC/RL step charging, AC sine/rectifiers, NE555, MCU PWM)
 *  4. `ac-sweep`  — Exact Complex Small-Signal Nodal Admittance Bode Solver (G + jωC + 1/jωL)V = I
 *                   linearized around the DC operating point, with Magnitude (dB), Phase (°), and -3 dB cutoff detection!
 */

import { makeHoleKey } from '../breadboardGeometry';
import {
  DUAL_OPAMP_CATALOG_IDS,
  getCatalogDevice,
  getDefaultParams15,
  isAntennaCatalogId,
  isOpAmpCatalogId,
  QUAD_OPAMP_CATALOG_IDS,
} from '../catalog';
import { computeAntennaComplexImpedance } from '../simulation/phase53Physics';
import { evaluateBlackBoxICs } from '../blackbox/blackboxEngine';
import { isBlackBoxCatalogId } from '../blackbox/blackboxRegistry';
import type { ComponentParameters15, FidelityMode } from '../contracts';
import { compileNetlist, type CompiledNetlistResult } from '../netlist';
import { isDigitalLogicCatalogId } from '../phase14Catalog';
import { COOLING_FAN_SPECS, isCoolingFanCatalogId } from '../thermalCoolingPhysics';
import {
  AMBIENT_TEMP_C,
  computeCrystalBvdParams,
  computeLdrResistanceOhms,
  computeNtcResistanceOhms,
  computeRigolWaveformMeasurements,
  computeTrimmerCapF,
  computeVaractorCapF,
  effectivePassiveValue,
  evalDiodeExact,
  evalMosfetCurrent,
  evaluateDigitalLogicICs,
  evaluateWorkbenchIotModules,
  sampleAcWaveform,
  solveSingleMnaPoint,
  type InternalComponent,
  type InternalVoltageSource,
  type IotMnaPinDrive,
  type IotMnaRelayContact,
  type MnaSolveFrameOutput,
  type ReactiveHistory,
} from '../simulation';
import { getSchematicSymbolDef } from './pinDefinitions';
import { buildWorkbenchFromSchematic, type BuiltWorkbenchFromSchematic } from './schematicToBreadboard';
import {
  makeSchematicPinKey,
  PSPICE_PROBE_COLORS,
  type PSpiceAnalysisResult,
  type PSpiceBiasRow,
  type PSpiceProfileConfig,
  type PSpiceTrace,
  type SchematicDocument,
  type SchematicProbeKind,
  type SchematicScope2DChannelData,
  type SchematicScope2DConfig,
  type SchematicScope2DResult,
  type SchematicSymbolNode,
} from './types';
import { compileSchematicTopology } from './wireGraph';

const G_MIN_AC = 1e-10;
const VT_25C = 0.02585;

// ==================== COMPLEX LINEAR SOLVER (GAUSSIAN ELIMINATION + PARTIAL PIVOTING) ====================

function solveComplexLinearSystem(
  reAIn: Float64Array,
  imAIn: Float64Array,
  reBIn: Float64Array,
  imBIn: Float64Array,
  n: number
): { re: Float64Array; im: Float64Array } | null {
  if (n === 0) return { re: new Float64Array(0), im: new Float64Array(0) };

  const reA = new Float64Array(reAIn);
  const imA = new Float64Array(imAIn);
  const reB = new Float64Array(reBIn);
  const imB = new Float64Array(imBIn);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxMag2 = reA[col * n + col] * reA[col * n + col] + imA[col * n + col] * imA[col * n + col];
    for (let row = col + 1; row < n; row++) {
      const r = reA[row * n + col];
      const i = imA[row * n + col];
      const mag2 = r * r + i * i;
      if (mag2 > maxMag2) {
        maxMag2 = mag2;
        pivotRow = row;
      }
    }

    if (maxMag2 < 1e-30) continue;

    if (pivotRow !== col) {
      for (let k = col; k < n; k++) {
        const idx1 = col * n + k;
        const idx2 = pivotRow * n + k;
        const tr = reA[idx1];
        const ti = imA[idx1];
        reA[idx1] = reA[idx2];
        imA[idx1] = imA[idx2];
        reA[idx2] = tr;
        imA[idx2] = ti;
      }
      const tbr = reB[col];
      const tbi = imB[col];
      reB[col] = reB[pivotRow];
      imB[col] = imB[pivotRow];
      reB[pivotRow] = tbr;
      imB[pivotRow] = tbi;
    }

    const pRe = reA[col * n + col];
    const pIm = imA[col * n + col];
    const pDen = pRe * pRe + pIm * pIm;
    if (pDen < 1e-30) continue;

    for (let row = col + 1; row < n; row++) {
      const eRe = reA[row * n + col];
      const eIm = imA[row * n + col];
      if (eRe === 0 && eIm === 0) continue;
      // factor = elem / pivot
      const fRe = (eRe * pRe + eIm * pIm) / pDen;
      const fIm = (eIm * pRe - eRe * pIm) / pDen;

      reA[row * n + col] = 0;
      imA[row * n + col] = 0;
      for (let k = col + 1; k < n; k++) {
        const aRe = reA[col * n + k];
        const aIm = imA[col * n + k];
        reA[row * n + k] -= fRe * aRe - fIm * aIm;
        imA[row * n + k] -= fRe * aIm + fIm * aRe;
      }
      const bRe = reB[col];
      const bIm = imB[col];
      reB[row] -= fRe * bRe - fIm * bIm;
      imB[row] -= fRe * bIm + fIm * bRe;
    }
  }

  const xRe = new Float64Array(n);
  const xIm = new Float64Array(n);

  for (let row = n - 1; row >= 0; row--) {
    let sumRe = reB[row];
    let sumIm = imB[row];
    for (let k = row + 1; k < n; k++) {
      const aRe = reA[row * n + k];
      const aIm = imA[row * n + k];
      sumRe -= aRe * xRe[k] - aIm * xIm[k];
      sumIm -= aRe * xIm[k] + aIm * xRe[k];
    }
    const dRe = reA[row * n + row];
    const dIm = imA[row * n + row];
    const dDen = dRe * dRe + dIm * dIm;
    if (dDen > 1e-30) {
      const vr = (sumRe * dRe + sumIm * dIm) / dDen;
      const vi = (sumIm * dRe - sumRe * dIm) / dDen;
      xRe[row] = Number.isFinite(vr) ? vr : 0;
      xIm[row] = Number.isFinite(vi) ? vi : 0;
    }
  }

  return { re: xRe, im: xIm };
}

// ==================== CIRCUIT PREPARATION & PROBE TARGET RESOLUTION ====================

interface ResolvedProbeTarget {
  id: string;
  probeId?: string;
  kind: SchematicProbeKind;
  label: string;
  color: string;
  /** For voltage probes: MNA net ID */
  mnaNet?: string;
  /** For differential voltage probes (`voltage-diff`): reference MNA net ID */
  refMnaNet?: string;
  /** For current/power probes: PlacedComponent.id or source ID ('psu-ch1'|'psu-ch2'|'ac-main') */
  compId?: string;
  sourceId?: string;
  nodeId?: string;
}

interface PreparedPSpiceCircuit {
  built: BuiltWorkbenchFromSchematic;
  netlist: CompiledNetlistResult;
  allNets: string[];
  groundNet: string;
  internalComps: InternalComponent[];
  compPinNets: Record<string, Record<string, string>>;
  dcSources: InternalVoltageSource[];
  dcSourceNodeMap: Map<string, string>; // SchematicSymbolNode.id -> sourceId ('psu-ch1'|'psu-ch2')
  acSourceNode: SchematicSymbolNode | null;
  acHotNet: string | null;
  acNeutNet: string | null;
  psuCh1Pos: string | null;
  psuCh1Neg: string | null;
  schNetToMnaNet: Map<string, string>;
  mnaNetToSchNet: Map<string, string>;
  nodePinToMnaNet: (nodeId: string, pinId?: string) => string | null;
}

function preparePSpiceCircuit(
  doc: SchematicDocument,
  globalFidelity: FidelityMode
): PreparedPSpiceCircuit {
  const built = buildWorkbenchFromSchematic(doc);
  const netlist = compileNetlist({
    modules: built.modules,
    components: built.components,
    wires: built.wires,
    instruments: built.instruments,
    rigol: built.rigol,
  });

  const allNetSet = new Set<string>();
  const netForEp = (ep: { boardId: string; holeId: string } | null | undefined): string | null => {
    if (!ep) return null;
    const n = netlist.holeToNet[makeHoleKey(ep.boardId, ep.holeId)] ?? null;
    if (n) allNetSet.add(n);
    return n;
  };

  const psuCh1Pos = built.psu.power && built.psu.outputEnabled ? netForEp(built.psu.posTarget) : null;
  const psuCh1Neg = built.psu.power && built.psu.outputEnabled ? netForEp(built.psu.negTarget) : null;
  const psuCh2Pos = built.psu.power && built.psu.outputEnabled ? netForEp(built.psu.ch2PosTarget) : null;
  const psuCh2Neg = built.psu.power && built.psu.outputEnabled ? netForEp(built.psu.ch2NegTarget) : null;
  const acHotNet = built.acSource.power && built.acSource.outputEnabled ? netForEp(built.acSource.hotTarget) : null;
  const acNeutNet = built.acSource.power && built.acSource.outputEnabled ? netForEp(built.acSource.neutralTarget) : null;

  // Classic SPICE nominal simulation uses exact nominal R/C/L values (no random Monte Carlo spread)
  // while preserving realistic semiconductor Vf, ESR, Op-Amp rail saturation & dominant-pole rolloff!
  const effectiveFid: FidelityMode = globalFidelity === 'ideal' ? 'ideal' : 'semi-ideal';

  const internalComps: InternalComponent[] = built.components.map((c) => {
    const pinNets: Record<string, string> = {};
    for (const p of c.pins) {
      const mnaNet = netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)] ?? `FLOAT_${c.id}_${p.pinId}`;
      pinNets[p.pinId] = mnaNet;
      allNetSet.add(mnaNet);
    }
    const dev = getCatalogDevice(c.catalogId);
    const isIdeal = dev?.datasheetKind === 'ideal';
    const defaults = getDefaultParams15(c.catalogId);
    const merged15: ComponentParameters15 = {
      ...defaults,
      ...(c.params15 ?? {}),
    };
    if (!c.datasheetEdited && c.numericValue !== undefined && c.catalogId.startsWith('res-')) {
      merged15.nominalValue = c.numericValue;
    }
    return {
      id: c.id,
      catalogId: c.catalogId,
      designator: c.designator,
      isIdeal,
      pins: pinNets,
      params15: merged15,
      fidelity: isIdeal ? 'ideal' : effectiveFid,
      tempC: AMBIENT_TEMP_C,
      burnedOut: false,
      burnReason: null,
      numericValue: c.datasheetEdited ? merged15.nominalValue : c.numericValue,
      iotConfig: c.iotConfig,
    };
  });

  // Include physical wire resistances R = rho * L / A in 2D PSpice DC / AC / Transient / Scope!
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

  const compPinNets: Record<string, Record<string, string>> = {};
  for (const ic of internalComps) compPinNets[ic.id] = ic.pins;

  // Build bidirectional schematic net <-> MNA net lookup
  const schNetToMnaNet = new Map<string, string>();
  const mnaNetToSchNet = new Map<string, string>();
  const linkNet = (schNet: string | undefined, mnaNet: string | null | undefined) => {
    if (!schNet || !mnaNet || mnaNet.startsWith('FLOAT_')) return;
    if (!schNetToMnaNet.has(schNet)) schNetToMnaNet.set(schNet, mnaNet);
    if (!mnaNetToSchNet.has(mnaNet)) mnaNetToSchNet.set(mnaNet, schNet);
  };

  const compById = new Map(built.components.map((c) => [c.id, c]));
  for (const node of doc.nodes) {
    const cid = built.nodeIdToComponentId[node.id];
    const comp = cid ? compById.get(cid) : undefined;
    if (comp) {
      for (const p of comp.pins) {
        const mnaNet = netlist.holeToNet[makeHoleKey(p.boardId, p.holeId)];
        const schNet = built.pinToSchematicNet[makeSchematicPinKey(node.id, p.pinId)];
        linkNet(schNet, mnaNet);
      }
    }
  }

  const dcSourceNodes = doc.nodes.filter((n) => n.sourceKind === 'dc-psu');
  const dcSourceNodeMap = new Map<string, string>();
  if (dcSourceNodes[0]) {
    dcSourceNodeMap.set(dcSourceNodes[0].id, 'psu-ch1');
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(dcSourceNodes[0].id, '+')], psuCh1Pos);
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(dcSourceNodes[0].id, '-')], psuCh1Neg);
  }
  if (dcSourceNodes[1]) {
    dcSourceNodeMap.set(dcSourceNodes[1].id, 'psu-ch2');
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(dcSourceNodes[1].id, '+')], psuCh2Pos);
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(dcSourceNodes[1].id, '-')], psuCh2Neg);
  }

  const acSourceNode = doc.nodes.find((n) => n.sourceKind === 'ac-source') ?? null;
  if (acSourceNode) {
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(acSourceNode.id, 'L')], acHotNet);
    linkNet(built.pinToSchematicNet[makeSchematicPinKey(acSourceNode.id, 'N')], acNeutNet);
  }

  // Collect DC batteries (9V 6F22 & Enclosed Adjustable Battery Box) so they act as real DC voltage sources + fallback ground in 2D PSpice & 2D RIGOL!
  const batteryComps = internalComps.filter(
    (c) => !c.burnedOut && (c.catalogId === 'battery-9v-6f22' || c.catalogId === 'battery-box-dc')
  );
  let batteryPreferredGround: string | null = null;
  for (const bat of batteryComps) {
    const pNet = bat.pins['+'];
    const nNet = bat.pins['-'];
    if (pNet && nNet && !pNet.startsWith('FLOAT_') && !nNet.startsWith('FLOAT_') && pNet !== nNet) {
      if (!batteryPreferredGround) batteryPreferredGround = nNet;
    }
  }

  // Pick canonical ground net
  let groundNet =
    schNetToMnaNet.get('GND') ??
    psuCh1Neg ??
    acNeutNet ??
    psuCh2Neg ??
    batteryPreferredGround ??
    Array.from(allNetSet)[0] ??
    'GND';
  allNetSet.add(groundNet);
  linkNet('GND', groundNet);
  mnaNetToSchNet.set(groundNet, 'GND');

  const dcSources: InternalVoltageSource[] = [];
  for (const bat of batteryComps) {
    const pNet = bat.pins['+'];
    const nNet = bat.pins['-'];
    if (pNet && nNet && !pNet.startsWith('FLOAT_') && !nNet.startsWith('FLOAT_') && pNet !== nNet) {
      const defaultV = bat.catalogId === 'battery-box-dc' ? 10.0 : 9.0;
      const defaultRs = bat.catalogId === 'battery-box-dc' ? 0.25 : 1.5;
      dcSources.push({
        id: `bat:${bat.id}`,
        posNet: pNet,
        negNet: nNet,
        voltageV: bat.params15.nominalValue ?? defaultV,
        seriesR: Math.max(0.1, bat.params15.seriesResistanceRs || defaultRs),
      });
    }
  }
  if (psuCh1Pos && psuCh1Neg && psuCh1Pos !== psuCh1Neg) {
    dcSources.push({
      id: 'psu-ch1',
      posNet: psuCh1Pos,
      negNet: psuCh1Neg,
      voltageV: built.psu.ch1V,
      seriesR: 0.02,
      currentLimitA: built.psu.ch1ILim,
    });
  }
  if (psuCh2Pos && psuCh2Neg && psuCh2Pos !== psuCh2Neg) {
    dcSources.push({
      id: 'psu-ch2',
      posNet: psuCh2Pos,
      negNet: psuCh2Neg,
      voltageV: built.psu.ch2V,
      seriesR: 0.02,
      currentLimitA: built.psu.ch2ILim,
    });
  }

  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const nodePinToMnaNet = (nodeId: string, pinId?: string): string | null => {
    const node = nodeById.get(nodeId);
    if (!node) return null;
    if (node.sourceKind === 'gnd') return groundNet;

    const def = getSchematicSymbolDef(node.catalogId);
    const chosenPin =
      pinId ??
      def.pins.find((p) => {
        const sn = built.pinToSchematicNet[makeSchematicPinKey(node.id, p.pinId)];
        return sn && sn !== 'GND';
      })?.pinId ??
      def.pins[0]?.pinId;
    if (!chosenPin) return null;

    const schNet = built.pinToSchematicNet[makeSchematicPinKey(node.id, chosenPin)];
    if (schNet && schNetToMnaNet.has(schNet)) {
      return schNetToMnaNet.get(schNet)!;
    }

    // Fallback directly via physical component pin
    const cid = built.nodeIdToComponentId[node.id];
    if (cid && compPinNets[cid]?.[chosenPin]) {
      return compPinNets[cid][chosenPin];
    }
    if (node.sourceKind === 'dc-psu') {
      const sid = dcSourceNodeMap.get(node.id);
      if (sid === 'psu-ch1') return chosenPin === '-' ? psuCh1Neg : psuCh1Pos;
      if (sid === 'psu-ch2') return chosenPin === '-' ? psuCh2Neg : psuCh2Pos;
    }
    if (node.sourceKind === 'ac-source') {
      return chosenPin === 'N' ? acNeutNet : acHotNet;
    }
    return null;
  };

  return {
    built,
    netlist,
    allNets: Array.from(allNetSet),
    groundNet,
    internalComps,
    compPinNets,
    dcSources,
    dcSourceNodeMap,
    acSourceNode,
    acHotNet,
    acNeutNet,
    psuCh1Pos,
    psuCh1Neg,
    schNetToMnaNet,
    mnaNetToSchNet,
    nodePinToMnaNet,
  };
}

function resolveAnalysisTargets(
  doc: SchematicDocument,
  prep: PreparedPSpiceCircuit,
  kind: PSpiceProfileConfig['kind']
): ResolvedProbeTarget[] {
  const userProbes = (doc.probes ?? []).filter((p) => p.attached !== false);
  const topology = userProbes.some((p) => Boolean(p.wireId)) ? compileSchematicTopology(doc) : null;
  if (userProbes.length > 0) {
    const resolved: ResolvedProbeTarget[] = [];
    userProbes.forEach((p, idx) => {
      const color = p.color || PSPICE_PROBE_COLORS[idx % PSPICE_PROBE_COLORS.length];
      if (p.kind === 'voltage' || p.kind === 'voltage-diff') {
        let mnaNet: string | null = null;
        if (p.netId && prep.schNetToMnaNet.has(p.netId)) {
          mnaNet = prep.schNetToMnaNet.get(p.netId)!;
        }
        if (!mnaNet && p.wireId && topology) {
          const wNet = topology.wireToSchematicNet[p.wireId];
          if (wNet && prep.schNetToMnaNet.has(wNet)) {
            mnaNet = prep.schNetToMnaNet.get(wNet)!;
          }
        }
        if (!mnaNet && p.wireId) {
          const w = doc.wires.find((wire) => wire.id === p.wireId);
          if (w) {
            mnaNet =
              (w.fromNodeId ? prep.nodePinToMnaNet(w.fromNodeId, w.fromPinId) : null) ??
              (w.toNodeId ? prep.nodePinToMnaNet(w.toNodeId, w.toPinId) : null);
          }
        }
        if (!mnaNet && p.nodeId) {
          mnaNet = prep.nodePinToMnaNet(p.nodeId, p.pinId);
        }
        let refMnaNet: string | undefined;
        if (p.kind === 'voltage-diff') {
          if (p.refNetId && prep.schNetToMnaNet.has(p.refNetId)) {
            refMnaNet = prep.schNetToMnaNet.get(p.refNetId);
          } else if (p.refNodeId) {
            refMnaNet = prep.nodePinToMnaNet(p.refNodeId, p.refPinId) ?? undefined;
          }
        }
        if (mnaNet) {
          resolved.push({
            id: `trace_${p.id}`,
            probeId: p.id,
            kind: p.kind,
            label: p.label,
            color,
            mnaNet,
            refMnaNet,
            nodeId: p.nodeId,
          });
        }
      } else {
        let compId = p.nodeId ? prep.built.nodeIdToComponentId[p.nodeId] : undefined;
        let sourceId = p.nodeId
          ? (prep.dcSourceNodeMap.get(p.nodeId) ??
            (prep.acSourceNode?.id === p.nodeId ? 'ac-main' : undefined))
          : undefined;

        // Wire-anchored current/power probe: resolve directly via explicit or geometric wire endpoint pins!
        if (!compId && !sourceId && p.wireId) {
          const w = doc.wires.find((wire) => wire.id === p.wireId);
          const ep = topology?.wireEndpoints[p.wireId];
          const candidateNodeIds: string[] = [];
          if (w?.fromNodeId) candidateNodeIds.push(w.fromNodeId);
          if (w?.toNodeId) candidateNodeIds.push(w.toNodeId);
          if (ep) {
            for (const pk of [...ep.startPins, ...ep.endPins]) {
              const nid = pk.split(':')[0];
              if (!candidateNodeIds.includes(nid)) candidateNodeIds.push(nid);
            }
          }
          for (const nid of candidateNodeIds) {
            if (prep.built.nodeIdToComponentId[nid]) {
              compId = prep.built.nodeIdToComponentId[nid];
              break;
            }
          }
          if (!compId) {
            for (const nid of candidateNodeIds) {
              const sid =
                prep.dcSourceNodeMap.get(nid) ??
                (prep.acSourceNode?.id === nid ? 'ac-main' : undefined);
              if (sid) {
                sourceId = sid;
                break;
              }
            }
          }
        }

        if (compId || sourceId) {
          resolved.push({
            id: `trace_${p.id}`,
            probeId: p.id,
            kind: p.kind,
            label: p.label,
            color,
            compId,
            sourceId,
            nodeId: p.nodeId,
          });
        }
      }
    });
    if (resolved.length > 0) return resolved;
  }

  // Intelligent auto-selection when 0 probes are placed so clicking "▶ PSpice" ALWAYS shows an informative plot!
  const targets: ResolvedProbeTarget[] = [];
  const seenNets = new Set<string>();
  const addVoltageNet = (mnaNet: string | null, customLabel?: string) => {
    if (!mnaNet || mnaNet === prep.groundNet || seenNets.has(mnaNet)) return;
    seenNets.add(mnaNet);
    const schName = prep.mnaNetToSchNet.get(mnaNet) ?? mnaNet;
    targets.push({
      id: `auto_v_${schName}`,
      kind: 'voltage',
      label: customLabel ?? `V(${schName})`,
      color: PSPICE_PROBE_COLORS[targets.length % PSPICE_PROBE_COLORS.length],
      mnaNet,
    });
  };

  // 1. RIGOL probe nodes have highest priority
  for (const node of doc.nodes) {
    if (node.sourceKind === 'rigol-probe') {
      const mnaNet = prep.nodePinToMnaNet(node.id, 'PROBE');
      if (mnaNet) {
        const schName = prep.mnaNetToSchNet.get(mnaNet) ?? node.designator;
        addVoltageNet(mnaNet, `V(${schName})`);
      }
    }
  }

  // 2. Active IC / transistor output nodes
  for (const node of doc.nodes) {
    if (targets.length >= 2) break;
    if (
      node.catalogId === 'ic-lm741' ||
      node.catalogId === 'ic-tl081' ||
      node.catalogId === 'opamp-ideal'
    ) {
      addVoltageNet(prep.nodePinToMnaNet(node.id, '6'));
    } else if (node.catalogId === 'ic-ne555') {
      addVoltageNet(prep.nodePinToMnaNet(node.id, '3'));
    } else if (node.catalogId.startsWith('bjt-')) {
      addVoltageNet(prep.nodePinToMnaNet(node.id, 'C'));
    } else if (node.catalogId.startsWith('mosfet-')) {
      addVoltageNet(prep.nodePinToMnaNet(node.id, 'D'));
    }
  }

  // 3. Intermediate non-supply signal nets (filter output, voltage divider midpoint, diode anode/cathode)
  const supplyNets = new Set<string>(
    [prep.psuCh1Pos, prep.acHotNet, prep.groundNet].filter((x): x is string => Boolean(x))
  );
  for (const [schNet, mnaNet] of prep.schNetToMnaNet.entries()) {
    if (targets.length >= (kind === 'ac-sweep' ? 1 : 2)) break;
    if (!supplyNets.has(mnaNet) && schNet !== 'GND' && schNet !== '+V') {
      addVoltageNet(mnaNet, `V(${schNet})`);
    }
  }

  // 4. For DC Sweep, also include primary nonlinear or load current trace if room
  if (kind === 'dc-sweep') {
    const primaryLoad =
      doc.nodes.find((n) => n.catalogId.startsWith('diode-') || n.catalogId.startsWith('led-')) ??
      doc.nodes.find((n) => n.catalogId.startsWith('bjt-') || n.catalogId.startsWith('mosfet-')) ??
      doc.nodes.find((n) => n.catalogId.startsWith('res-'));
    if (primaryLoad) {
      const compId = prep.built.nodeIdToComponentId[primaryLoad.id];
      if (compId) {
        targets.push({
          id: `auto_i_${primaryLoad.designator}`,
          kind: 'current',
          label: `I(${primaryLoad.designator})`,
          color: PSPICE_PROBE_COLORS[2],
          compId,
          nodeId: primaryLoad.id,
        });
      }
    }
  }

  // 5. Fallback to input/supply node if circuit has no intermediate nodes
  if (targets.length === 0) {
    addVoltageNet(prep.acHotNet ?? prep.psuCh1Pos);
    const firstComp = doc.nodes.find((n) => Boolean(prep.built.nodeIdToComponentId[n.id]));
    if (firstComp) {
      targets.push({
        id: `auto_i_${firstComp.designator}`,
        kind: 'current',
        label: `I(${firstComp.designator})`,
        color: PSPICE_PROBE_COLORS[2],
        compId: prep.built.nodeIdToComponentId[firstComp.id],
        nodeId: firstComp.id,
      });
    }
  }

  return targets;
}

// ==================== TRACE METRICS & CUTOFF DETECTION ====================

function computeTraceStats(values: number[]): {
  min: number;
  max: number;
  avg: number;
  rms: number;
  vpp: number;
} {
  if (values.length === 0) {
    return { min: 0, max: 0, avg: 0, rms: 0, vpp: 0 };
  }
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sq += v * v;
  }
  return {
    min,
    max,
    avg: sum / values.length,
    rms: Math.sqrt(sq / values.length),
    vpp: max - min,
  };
}

function detectMinus3dBCutoffHz(freqsHz: number[], magDb: number[]): number | null {
  if (freqsHz.length < 4 || freqsHz.length !== magDb.length) return null;
  let peakDb = -Infinity;
  let minDb = Infinity;
  for (let i = 0; i < magDb.length; i++) {
    if (magDb[i] > peakDb) peakDb = magDb[i];
    if (magDb[i] < minDb) minDb = magDb[i];
  }
  if (!Number.isFinite(peakDb) || peakDb - minDb < 3.0) return null;

  const targetDb = peakDb - 3.0103;
  // Prefer falling crossing (Low-Pass / Band-Pass upper cutoff), fallback to rising (High-Pass)
  for (let i = 1; i < magDb.length; i++) {
    const a = magDb[i - 1];
    const b = magDb[i];
    if ((a >= targetDb && b <= targetDb) || (a <= targetDb && b >= targetDb)) {
      const denom = b - a;
      const frac = Math.abs(denom) > 1e-12 ? (targetDb - a) / denom : 0.5;
      const logF0 = Math.log10(Math.max(freqsHz[i - 1], 1e-6));
      const logF1 = Math.log10(Math.max(freqsHz[i], 1e-6));
      const fc = Math.pow(10, logF0 + frac * (logF1 - logF0));
      if (Number.isFinite(fc) && fc > 0) return fc;
    }
  }
  return null;
}

function formatCutoffLabel(hz: number): string {
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(2)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

// ==================== DC OPERATING POINT SOLVER ====================

function solveDcOperatingPoint(
  doc: SchematicDocument,
  prep: PreparedPSpiceCircuit
): {
  frame: MnaSolveFrameOutput;
  relayContacts: IotMnaRelayContact[];
  iotPinDrives: IotMnaPinDrive[];
  digitalPinDrives: IotMnaPinDrive[];
  blackboxPinDrives: IotMnaPinDrive[];
  biasNodes: Array<{ netId: string; voltageV: number }>;
  biasComponents: PSpiceBiasRow[];
} {
  const dcHistory: ReactiveHistory = {
    capPrevV: new Map(),
    indPrevI: new Map(),
    timer555High: new Map(),
  };

  const externalSourceNets = new Set<string>(
    [
      prep.psuCh1Pos,
      prep.psuCh1Neg,
      prep.acHotNet,
      prep.acNeutNet,
      ...prep.dcSources.flatMap((s) => [s.posNet, s.negNet]),
    ].filter((n): n is string => Boolean(n))
  );

  const connectedNetSet = new Set<string>(externalSourceNets);
  for (const [netId, members] of Object.entries(prep.netlist.netMembers)) {
    if (members.wireIds.length > 0 || members.pinRefs.length > 1) connectedNetSet.add(netId);
  }
  const compPinNetsMap = new Map<string, Record<string, string>>();
  for (const ic of prep.internalComps) compPinNetsMap.set(ic.id, ic.pins);

  let iotEval = evaluateWorkbenchIotModules({
    components: prep.built.components,
    compPinNets: prep.compPinNets,
    nodeVoltagesV: {},
    simTimeS: 0.05,
    dtSec: 0.05,
    prevTelemetry: undefined,
    netMembers: prep.netlist.netMembers,
    externalSourceNets,
    advanceSketchClock: false,
  });

  let digitalPinDrives: IotMnaPinDrive[] = [];
  let blackboxPinDrives: IotMnaPinDrive[] = [];

  const pushDrives = (list: InternalVoltageSource[], prefix: string, drives: IotMnaPinDrive[]) => {
    for (const d of drives) {
      list.push({
        id: `${prefix}:${d.componentId}:${d.pinId}`,
        posNet: d.netId,
        negNet: prep.groundNet,
        voltageV: d.driveVoltageV,
        seriesR: Math.max(0.02, d.impedanceOhms),
      });
    }
  };

  const makeSources = (): InternalVoltageSource[] => {
    const list: InternalVoltageSource[] = prep.dcSources.map((s) => ({ ...s }));
    // Stamp active AC generator as 0 V / 0.05 Ω DC path so DC + AC series circuits preserve DC bias!
    if (prep.acHotNet && prep.acNeutNet && prep.acHotNet !== prep.acNeutNet) {
      list.push({
        id: 'ac-dc-zero',
        posNet: prep.acHotNet,
        negNet: prep.acNeutNet,
        voltageV: 0,
        seriesR: 0.05,
      });
    }
    pushDrives(list, 'iot', iotEval.pinDrives);
    pushDrives(list, 'dig', digitalPinDrives);
    pushDrives(list, 'bbx', blackboxPinDrives);
    return list;
  };

  let frame = solveSingleMnaPoint(
    prep.allNets,
    prep.groundNet,
    prep.internalComps,
    makeSources(),
    null,
    dcHistory,
    60,
    iotEval.relayContacts
  );

  // Settling pass for IoT, Digital Logic ICs (74HCxx), and Black-Box ICs
  const hasDigitalLogic = prep.internalComps.some((c) => !c.burnedOut && isDigitalLogicCatalogId(c.catalogId));
  const hasBlackBoxes = prep.internalComps.some((c) => !c.burnedOut && isBlackBoxCatalogId(c.catalogId));

  if (Object.keys(iotEval.telemetry).length > 0 || hasDigitalLogic || hasBlackBoxes) {
    if (Object.keys(iotEval.telemetry).length > 0) {
      iotEval = evaluateWorkbenchIotModules({
        components: prep.built.components,
        compPinNets: prep.compPinNets,
        nodeVoltagesV: frame.nodeVoltagesV,
        simTimeS: 0.05,
        dtSec: 0.05,
        prevTelemetry: iotEval.telemetry,
        netMembers: prep.netlist.netMembers,
        externalSourceNets,
        advanceSketchClock: false,
      });
    }
    if (hasDigitalLogic) {
      digitalPinDrives = evaluateDigitalLogicICs({
        components: prep.built.components,
        compPinNets: compPinNetsMap,
        nodeVoltagesV: frame.nodeVoltagesV,
        connectedNetSet,
        allowClockEdges: true,
      }).pinDrives;
    }
    if (hasBlackBoxes) {
      blackboxPinDrives = evaluateBlackBoxICs({
        components: prep.built.components,
        compPinNets: compPinNetsMap,
        nodeVoltagesV: frame.nodeVoltagesV,
        connectedNetSet,
        dtSec: 0.05,
        simTimeS: 0.05,
        allowClockEdges: true,
      }).pinDrives;
    }
    frame = solveSingleMnaPoint(
      prep.allNets,
      prep.groundNet,
      prep.internalComps,
      makeSources(),
      null,
      dcHistory,
      50,
      iotEval.relayContacts
    );
  }

  // Build sorted biasNodes table
  const biasNodes: Array<{ netId: string; voltageV: number }> = [];
  for (const [schNet, mnaNet] of prep.schNetToMnaNet.entries()) {
    const v = frame.nodeVoltagesV[mnaNet] ?? 0;
    biasNodes.push({ netId: schNet, voltageV: Number(v.toFixed(4)) });
  }
  biasNodes.sort((a, b) => {
    if (a.netId === 'GND') return -1;
    if (b.netId === 'GND') return 1;
    if (a.netId === '+V') return -1;
    if (b.netId === '+V') return 1;
    return a.netId.localeCompare(b.netId, undefined, { numeric: true });
  });

  // Build biasComponents table
  const biasComponents: PSpiceBiasRow[] = [];
  for (const node of doc.nodes) {
    if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe') continue;
    const cid = prep.built.nodeIdToComponentId[node.id];
    if (cid) {
      const m = frame.componentMetrics[cid] ?? {
        voltageV: 0,
        currentA: 0,
        powerW: 0,
        ledBrightness: 0,
      };
      let status: string | undefined;
      if (node.catalogId.startsWith('led-')) {
        status = m.ledBrightness > 0.03 ? `ON (${Math.round(m.ledBrightness * 100)}%)` : 'OFF';
      } else if (node.catalogId.startsWith('diode-')) {
        status = Math.abs(m.currentA) > 1e-4 ? 'Conducting' : 'Blocking';
      } else if (node.catalogId.startsWith('bjt-') || node.catalogId.startsWith('mosfet-')) {
        status = Math.abs(m.currentA) > 1e-4 ? 'Active' : 'Cutoff';
      }
      biasComponents.push({
        id: node.id,
        designator: node.designator,
        catalogId: node.catalogId,
        voltageV: Number(m.voltageV.toFixed(4)),
        currentA: Number(m.currentA.toFixed(6)),
        powerW: Number(m.powerW.toFixed(6)),
        status,
      });
    } else if (node.sourceKind === 'dc-psu') {
      const sid = prep.dcSourceNodeMap.get(node.id) ?? 'psu-ch1';
      const srcV = node.voltageV ?? node.numericValue ?? 5;
      const srcI = frame.sourceCurrentsA[sid] ?? 0;
      biasComponents.push({
        id: node.id,
        designator: node.designator,
        catalogId: node.catalogId,
        voltageV: Number(srcV.toFixed(4)),
        currentA: Number(srcI.toFixed(6)),
        powerW: Number(Math.abs(srcV * srcI).toFixed(6)),
        status: 'DC Source',
      });
    }
  }

  return {
    frame,
    relayContacts: iotEval.relayContacts,
    iotPinDrives: iotEval.pinDrives,
    digitalPinDrives,
    blackboxPinDrives,
    biasNodes,
    biasComponents,
  };
}

// ==================== SAMPLE EXTRACTION HELPER ====================

function readTargetValueFromFrame(
  target: ResolvedProbeTarget,
  frame: MnaSolveFrameOutput,
  sourceVoltageOverride?: Record<string, number>
): number {
  if (target.kind === 'voltage') {
    return target.mnaNet ? (frame.nodeVoltagesV[target.mnaNet] ?? 0) : 0;
  }
  if (target.kind === 'voltage-diff') {
    const vp = target.mnaNet ? (frame.nodeVoltagesV[target.mnaNet] ?? 0) : 0;
    const vn = target.refMnaNet ? (frame.nodeVoltagesV[target.refMnaNet] ?? 0) : 0;
    return vp - vn;
  }
  if (target.compId) {
    const m = frame.componentMetrics[target.compId];
    if (!m) return 0;
    return target.kind === 'power' ? m.powerW : m.currentA;
  }
  if (target.sourceId) {
    const i = frame.sourceCurrentsA[target.sourceId] ?? 0;
    if (target.kind === 'current') return i;
    const v = sourceVoltageOverride?.[target.sourceId] ?? 0;
    return Math.abs(v * i);
  }
  return 0;
}

// ==================== COMPLEX SMALL-SIGNAL AC BODE SOLVER ====================

function runAcSmallSignalSweep(
  prep: PreparedPSpiceCircuit,
  dcFrame: MnaSolveFrameOutput,
  relayContacts: IotMnaRelayContact[],
  targets: ResolvedProbeTarget[],
  profile: PSpiceProfileConfig
): { xValues: number[]; traces: PSpiceTrace[]; primaryCutoffHz: number | null } {
  const fStart = Math.max(0.1, profile.acStartHz || 10);
  const fStop = Math.max(fStart * 1.0001, profile.acStopHz || 1_000_000);
  const decades = Math.max(0.25, Math.log10(fStop / fStart));
  const rawPts =
    profile.acPtsPerDec && profile.acPtsPerDec > 0
      ? Math.round(decades * profile.acPtsPerDec) + 1
      : Math.round(profile.acPoints || 80);
  const numPts = Math.max(16, Math.min(400, rawPts));

  // Determine AC excitation source pair (prefers AC source, falls back to primary DC PSU!)
  let excPosNet: string | null = prep.acHotNet;
  let excNegNet: string | null = prep.acNeutNet;
  let excSourceId = 'ac-main';
  if (!excPosNet || !excNegNet || excPosNet === excNegNet) {
    if (prep.psuCh1Pos && prep.psuCh1Neg && prep.psuCh1Pos !== prep.psuCh1Neg) {
      excPosNet = prep.psuCh1Pos;
      excNegNet = prep.psuCh1Neg;
      excSourceId = 'psu-ch1';
    } else {
      const firstNonGnd = prep.allNets.find((n) => n !== prep.groundNet) ?? null;
      excPosNet = firstNonGnd;
      excNegNet = prep.groundNet;
      excSourceId = 'auto-ac';
    }
  }

  // Node index mapping (groundNet -> -1)
  const nodeIndex = new Map<string, number>();
  nodeIndex.set(prep.groundNet, -1);
  let nodeCount = 0;
  for (const net of prep.allNets) {
    if (!nodeIndex.has(net)) nodeIndex.set(net, nodeCount++);
  }

  const transformerAuxIndex = new Map<string, number>();
  const cmcAuxIndex = new Map<string, number>();
  let auxCount = 0;
  for (const comp of prep.internalComps) {
    if (!comp.burnedOut && comp.catalogId.startsWith('xfmr-')) {
      transformerAuxIndex.set(comp.id, nodeCount + auxCount);
      // 1 (or 2 if CT) secondary branch currents + 1 internal primary core node nPInt
      auxCount += comp.pins['CT'] ? 3 : 2;
    } else if (!comp.burnedOut && comp.catalogId === 'ind-family-common-mode') {
      cmcAuxIndex.set(comp.id, nodeCount + auxCount);
      auxCount += 2;
    }
  }

  // Compute total electrical degree per MNA net (matching mnaEngine.ts isPinWired check!)
  const netDegree = new Map<string, number>();
  const bumpNet = (net: string | null | undefined) => {
    if (!net || net.startsWith('FLOAT_')) return;
    netDegree.set(net, (netDegree.get(net) ?? 0) + 1);
  };
  for (const src of prep.dcSources) {
    bumpNet(src.posNet);
    bumpNet(src.negNet);
  }
  bumpNet(excPosNet);
  bumpNet(excNegNet);
  for (const rc of relayContacts) {
    bumpNet(rc.comNet);
    bumpNet(rc.noNet);
    bumpNet(rc.ncNet);
  }
  for (const comp of prep.internalComps) {
    if (comp.burnedOut) continue;
    for (const net of Object.values(comp.pins)) bumpNet(net);
  }
  const isPinWiredAc = (net: string | undefined): boolean =>
    Boolean(net && !net.startsWith('FLOAT_') && (netDegree.get(net) ?? 0) >= 2);

  const dim = nodeCount + auxCount;
  const idxOf = (net: string | null | undefined): number => {
    if (!net) return -1;
    const i = nodeIndex.get(net);
    return i === undefined ? -1 : i;
  };

  const xValues: number[] = [];
  const logRatio = Math.log10(fStop / fStart);
  for (let i = 0; i < numPts; i++) {
    xValues.push(fStart * Math.pow(10, (logRatio * i) / (numPts - 1)));
  }

  const traceMagsDb: number[][] = targets.map(() => []);
  const tracePhasesDeg: number[][] = targets.map(() => []);

  for (let fi = 0; fi < numPts; fi++) {
    const freqHz = xValues[fi];
    const omega = 2 * Math.PI * freqHz;

    const reA = new Float64Array(dim * dim);
    const imA = new Float64Array(dim * dim);
    const reB = new Float64Array(dim);
    const imB = new Float64Array(dim);

    const stampY = (n1: number, n2: number, gRe: number, gIm: number) => {
      if (n1 >= 0) {
        reA[n1 * dim + n1] += gRe;
        imA[n1 * dim + n1] += gIm;
      }
      if (n2 >= 0) {
        reA[n2 * dim + n2] += gRe;
        imA[n2 * dim + n2] += gIm;
      }
      if (n1 >= 0 && n2 >= 0) {
        reA[n1 * dim + n2] -= gRe;
        imA[n1 * dim + n2] -= gIm;
        reA[n2 * dim + n1] -= gRe;
        imA[n2 * dim + n1] -= gIm;
      }
    };

    const stampI = (nFrom: number, nTo: number, iRe: number, iIm: number) => {
      if (nFrom >= 0) {
        reB[nFrom] -= iRe;
        imB[nFrom] -= iIm;
      }
      if (nTo >= 0) {
        reB[nTo] += iRe;
        imB[nTo] += iIm;
      }
    };

    for (let i = 0; i < nodeCount; i++) {
      reA[i * dim + i] += G_MIN_AC;
    }

    // 1. Stamp small-signal 1.0 ∠ 0° V AC excitation
    if (excPosNet && excNegNet && excPosNet !== excNegNet) {
      const p = idxOf(excPosNet);
      const n = idxOf(excNegNet);
      const gExc = 1 / 0.02;
      stampY(p, n, gExc, 0);
      stampI(n, p, 1.0 * gExc, 0);
    }

    // 2. Other DC voltage sources become AC small-signal shorts (0 V AC)
    for (const src of prep.dcSources) {
      if (src.id === excSourceId) continue;
      stampY(idxOf(src.posNet), idxOf(src.negNet), 1 / Math.max(src.seriesR, 1e-4), 0);
    }

    // 3. Relay contacts
    for (const rc of relayContacts) {
      stampY(idxOf(rc.comNet), idxOf(rc.noNet), 1 / Math.max(0.01, rc.rComNo), 0);
      stampY(idxOf(rc.comNet), idxOf(rc.ncNet), 1 / Math.max(0.01, rc.rComNc), 0);
    }

    // 4. Stamp linearized components at DC Q-point
    for (const comp of prep.internalComps) {
      if (comp.burnedOut) continue;
      const fid = comp.fidelity;

      if (comp.catalogId === 'res-array-sip8-10k') {
        const rBase = comp.numericValue ?? comp.params15.nominalValue ?? 10_000;
        const rEff = Math.max(effectivePassiveValue(comp, rBase), 10);
        const pCom = comp.pins['COM'];
        const nCom = idxOf(pCom);
        // Never ground a floating or missing COM pin (-1)
        if (pCom && !pCom.startsWith('FLOAT_') && (pCom === prep.groundNet || nCom >= 0)) {
          for (let k = 1; k <= 8; k++) {
            const pNet = comp.pins[`R${k}`];
            if (!pNet || pNet.startsWith('FLOAT_')) continue;
            const nRk = idxOf(pNet);
            if (pNet !== prep.groundNet && nRk < 0) continue;
            stampY(nCom, nRk, 1 / rEff, 0);
          }
        }
      } else if (comp.catalogId === 'res-family-shunt-kelvin') {
        const rBase = comp.numericValue ?? comp.params15.nominalValue ?? 0.1;
        const rEff = Math.max(effectivePassiveValue(comp, rBase), 1e-4);
        const wl = fid === 'ideal' ? 0 : omega * Math.max(0, comp.params15.leadInductanceH || 0);
        const den = rEff * rEff + wl * wl;
        stampY(idxOf(comp.pins['F+']), idxOf(comp.pins['S+']), 1e4, 0);
        stampY(idxOf(comp.pins['S+']), idxOf(comp.pins['S-']), rEff / den, -wl / den);
        stampY(idxOf(comp.pins['S-']), idxOf(comp.pins['F-']), 1e4, 0);
      } else if (comp.catalogId.startsWith('res-')) {
        const rBase = comp.numericValue ?? comp.params15.nominalValue;
        const rEff = Math.max(
          effectivePassiveValue(comp, rBase) + (fid === 'ideal' ? 0 : comp.params15.seriesResistanceRs),
          1e-4
        );
        const wl = fid === 'ideal' ? 0 : omega * Math.max(0, comp.params15.leadInductanceH || 0);
        const den = rEff * rEff + wl * wl;
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), rEff / den, -wl / den);
      } else if (comp.catalogId.startsWith('fuse-')) {
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), 1 / 0.02, 0);
      } else if (comp.catalogId.startsWith('pot-')) {
        const rTot = effectivePassiveValue(comp, comp.numericValue ?? comp.params15.nominalValue);
        const w = Math.max(0.005, Math.min(0.995, comp.params15.wiperPosition ?? 0.5));
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['W']), 1 / Math.max(0.5, rTot * w), 0);
        stampY(idxOf(comp.pins['W']), idxOf(comp.pins['3']), 1 / Math.max(0.5, rTot * (1 - w)), 0);
      } else if (comp.catalogId === 'sensor-ldr-gl5528') {
        const rLdr = Math.max(10, computeLdrResistanceOhms(comp));
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), 1 / rLdr, 0);
      } else if (comp.catalogId === 'sensor-ntc-mf52') {
        const rNtc = Math.max(10, computeNtcResistanceOhms(comp));
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), 1 / rNtc, 0);
      } else if (comp.catalogId === 'sw-tactile' || comp.catalogId === 'sw-tactile-4p') {
        const rOn = fid === 'ideal' ? 0.01 : Math.max(0.02, comp.params15.seriesResistanceRs || 0.03);
        stampY(idxOf(comp.pins['1A']), idxOf(comp.pins['1B']), 50, 0);
        stampY(idxOf(comp.pins['2A']), idxOf(comp.pins['2B']), 50, 0);
        stampY(idxOf(comp.pins['1A']), idxOf(comp.pins['2A']), comp.params15.switchClosed ? 1 / rOn : 1e-10, 0);
      } else if (comp.catalogId === 'sw-slide-spdt') {
        const closedPos2 = Boolean(comp.params15.switchClosed);
        const gOn = 1 / 0.03;
        const gOff = 1e-10;
        stampY(idxOf(comp.pins['COM']), idxOf(comp.pins['2']), closedPos2 ? gOn : gOff, 0);
        stampY(idxOf(comp.pins['COM']), idxOf(comp.pins['1']), closedPos2 ? gOff : gOn, 0);
      } else if (comp.catalogId === 'sw-dip-4') {
        const cfg = comp.iotConfig;
        const dipStates: [boolean, boolean, boolean, boolean] = [
          Boolean(cfg?.dip1),
          Boolean(cfg?.dip2),
          Boolean(cfg?.dip3),
          Boolean(cfg?.dip4),
        ];
        const chPins: ReadonlyArray<[string, string]> = [
          ['1A', '1B'],
          ['2A', '2B'],
          ['3A', '3B'],
          ['4A', '4B'],
        ];
        for (let ch = 0; ch < 4; ch++) {
          stampY(idxOf(comp.pins[chPins[ch][0]]), idxOf(comp.pins[chPins[ch][1]]), dipStates[ch] ? 1 / 0.05 : 1e-10, 0);
        }
      } else if (comp.catalogId.startsWith('cap-')) {
        const capF =
          comp.catalogId === 'cap-trimmer-rf'
            ? computeTrimmerCapF(comp.params15)
            : effectivePassiveValue(comp, comp.numericValue ?? comp.params15.nominalValue);
        const esr = fid === 'ideal' ? 0 : Math.max(0, comp.params15.seriesResistanceRs);
        const esl = fid === 'ideal' ? 0 : Math.max(0, comp.params15.leadInductanceH || 0);
        // Z = ESR + j(ω·ESL - 1/(ωC)) => Y = Z* / |Z|²
        const xReact = omega * esl - 1 / Math.max(omega * Math.max(capF, 1e-15), 1e-15);
        const denom = Math.max(esr * esr + xReact * xReact, 1e-18);
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), esr / denom, -xReact / denom);
      } else if (comp.catalogId === 'xtal-16mhz') {
        // Exact Butterworth-Van Dyke (BVD) quartz crystal model: Y(ω) = jωC_0 + 1 / (R_m + j(ωL_m - 1/(ωC_m)))
        const bvd = computeCrystalBvdParams(comp.numericValue ?? comp.params15.nominalValue ?? 16_000_000, comp.params15);
        const xMot = omega * bvd.lmH - 1 / Math.max(omega * bvd.cmF, 1e-24);
        const denMot = Math.max(bvd.rmOhms * bvd.rmOhms + xMot * xMot, 1e-12);
        const gMot = bvd.rmOhms / denMot;
        const bMot = -xMot / denMot;
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), gMot + 1e-10, bMot + omega * bvd.c0F);
      } else if (comp.catalogId === 'ant-ferrite-loopstick') {
        // 3-Pin AM Ferrite Loopstick (240 µH tapped A-TAP-B): resonates across 530-1700 kHz with parallel cap!
        const indTotal = Math.max(1e-6, comp.params15.nominalValue || 240e-6);
        const rTot = Math.max(0.5, comp.params15.seriesResistanceRs || 3.5);
        const l1 = indTotal * 0.16;
        const l2 = indTotal * 0.56;
        const r1 = rTot * 0.35;
        const r2 = rTot * 0.65;
        const wl1 = omega * l1;
        const wl2 = omega * l2;
        const d1 = r1 * r1 + wl1 * wl1;
        const d2 = r2 * r2 + wl2 * wl2;
        stampY(idxOf(comp.pins['A']), idxOf(comp.pins['TAP']), r1 / d1, -wl1 / d1);
        stampY(idxOf(comp.pins['TAP']), idxOf(comp.pins['B']), r2 / d2, -wl2 / d2);
      } else if (isAntennaCatalogId(comp.catalogId)) {
        // Resonant RF Antenna series-RLC impedance Z(f) = R_rad + j * R_rad * Q * (f/f0 - f0/f)
        const p0Key = comp.catalogId === 'ant-dipole-mini' ? 'FEED_A' : 'SIG';
        const p1Key = comp.catalogId === 'ant-dipole-mini' ? 'FEED_B' : 'GND';
        const imp = computeAntennaComplexImpedance(comp.catalogId, freqHz, comp.params15);
        const denom = Math.max(imp.rOhms * imp.rOhms + imp.xOhms * imp.xOhms, 1e-9);
        stampY(idxOf(comp.pins[p0Key]), idxOf(comp.pins[p1Key]), imp.rOhms / denom, -imp.xOhms / denom);
      } else if (comp.catalogId === 'audio-speaker-8ohm') {
        const rDc = Math.max(2, comp.params15.seriesResistanceRs || 7.6);
        const lVc = Math.max(1e-6, comp.params15.leadInductanceH || 0.00025);
        const wl = omega * lVc;
        const denom = rDc * rDc + wl * wl;
        stampY(idxOf(comp.pins['+']), idxOf(comp.pins['-']), rDc / denom, -wl / denom);
      } else if (comp.catalogId === 'audio-piezo-disc') {
        const c0 = Math.max(1e-12, comp.params15.parasiticCapF || 25e-9);
        const esr = Math.max(20, comp.params15.seriesResistanceRs || 350);
        const xC = -1 / Math.max(omega * c0, 1e-15);
        const denom = esr * esr + xC * xC;
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), esr / denom + 1e-8, -xC / denom);
      } else if (comp.catalogId === 'conn-sma-rf') {
        stampY(idxOf(comp.pins['GND1']), idxOf(comp.pins['GND2']), 1 / 0.02, 0);
        stampY(idxOf(comp.pins['RF']), idxOf(comp.pins['GND1']), 1e-8, omega * (comp.params15.parasiticCapF || 0.15e-12));
      } else if (comp.catalogId === 'jfet-2n5457') {
        // Small-signal N-JFET transconductance g_m = (2 * I_DSS / |V_P|) * (1 - V_GS/V_P)
        const nD = idxOf(comp.pins['D']);
        const nS = idxOf(comp.pins['S']);
        const nG = idxOf(comp.pins['G']);
        const vGS = (dcFrame.nodeVoltagesV[comp.pins['G']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['S']] ?? 0);
        const vP = Math.min(-0.4, comp.params15.jfetVpV ?? -2.5);
        const iDss = Math.max(0.0003, comp.params15.jfetIdssA ?? 0.003);
        const ratio = Math.max(0, 1 - vGS / vP);
        const gm = (2 * iDss / Math.abs(vP)) * ratio;
        stampY(nG, nS, 1e-9, omega * 4e-12);
        stampY(nD, nS, Math.max(1e-6, iDss * ratio * ratio * 0.015), omega * 2e-12);
        if (gm > 1e-6) {
          if (nD >= 0 && nG >= 0) reA[nD * dim + nG] += gm;
          if (nD >= 0 && nS >= 0) reA[nD * dim + nS] -= gm;
          if (nS >= 0 && nG >= 0) reA[nS * dim + nG] -= gm;
          if (nS >= 0 && nS >= 0) reA[nS * dim + nS] += gm;
        }
      } else if (comp.catalogId === 'ind-family-common-mode') {
        const aux1 = cmcAuxIndex.get(comp.id);
        if (aux1 !== undefined) {
          const aux2 = aux1 + 1;
          const n1a = idxOf(comp.pins['L1_IN']);
          const n1b = idxOf(comp.pins['L1_OUT']);
          const n2a = idxOf(comp.pins['L2_IN']);
          const n2b = idxOf(comp.pins['L2_OUT']);
          const indH = Math.max(1e-9, effectivePassiveValue(comp, comp.numericValue ?? comp.params15.nominalValue));
          const rW = fid === 'ideal' ? 0.01 : Math.max(0.02, comp.params15.seriesResistanceRs || 0.35);
          const k = Math.max(0, Math.min(0.995, comp.params15.hfCouplingFactor || 0.98));
          const wl = omega * indH;
          const wm = wl * k;
          const setP = (row: number, col: number, v: number) => {
            if (col < 0) return;
            reA[row * dim + col] += v;
            reA[col * dim + row] += v;
          };
          setP(aux1, n1a, 1);
          setP(aux1, n1b, -1);
          setP(aux2, n2a, 1);
          setP(aux2, n2b, -1);
          reA[aux1 * dim + aux1] -= rW;
          imA[aux1 * dim + aux1] -= wl;
          imA[aux1 * dim + aux2] -= wm;
          imA[aux2 * dim + aux1] -= wm;
          reA[aux2 * dim + aux2] -= rW;
          imA[aux2 * dim + aux2] -= wl;
        }
      } else if (comp.catalogId.startsWith('ind-')) {
        const indH = effectivePassiveValue(comp, comp.numericValue ?? comp.params15.nominalValue);
        const rs = fid === 'ideal' ? 0.005 : Math.max(0.02, comp.params15.seriesResistanceRs);
        const wl = omega * Math.max(indH, 1e-12);
        const denom = rs * rs + wl * wl;
        stampY(idxOf(comp.pins['1']), idxOf(comp.pins['2']), rs / denom, -wl / denom);
      } else if (comp.catalogId === 'diode-varactor-bb139') {
        // BB139 Varactor: exact small-signal reverse-bias capacitance C_j(V_R) in series with R_s || diode conductance
        const pA = comp.pins['A'];
        const pK = comp.pins['K'];
        const vd = (dcFrame.nodeVoltagesV[pA] ?? 0) - (dcFrame.nodeVoltagesV[pK] ?? 0);
        const vRev = Math.max(0, -vd);
        const cVar = computeVaractorCapF(vRev, comp.params15);
        const rs = fid === 'ideal' ? 0.05 : Math.max(0.2, comp.params15.seriesResistanceRs || 0.65);
        const vf = comp.params15.forwardVoltageV ?? 0.72;
        const gDiode = evalDiodeExact(vd, vf, VT_25C * 1.65, 0.02, rs, comp.params15.breakdownVoltageV || 30).conductanceS;
        const xC = -1 / Math.max(omega * cVar, 1e-18);
        const denC = rs * rs + xC * xC;
        stampY(idxOf(pA), idxOf(pK), gDiode + rs / denC + 1e-9, -xC / denC);
      } else if (comp.catalogId === 'diode-tl431') {
        const nRef = idxOf(comp.pins['REF']);
        const nA = idxOf(comp.pins['A']);
        const nK = idxOf(comp.pins['K']);
        const vRefA = (dcFrame.nodeVoltagesV[comp.pins['REF']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['A']] ?? 0);
        const vTarget = comp.params15.vRefV ?? 2.495;
        const regulating = vRefA >= vTarget - 0.08;
        const rDyn = Math.max(0.1, comp.params15.seriesResistanceRs || 0.22);
        stampY(nRef, nA, 1e-7, 0);
        stampY(nK, nA, regulating ? 1 / rDyn : 1e-7, 0);
        if (regulating) {
          // Small-signal shunt regulator transconductance g_m: dI_KA / dV_REFA
          const gmTl = 1 / Math.max(0.15, rDyn);
          if (nK >= 0 && nRef >= 0) reA[nK * dim + nRef] += gmTl;
          if (nK >= 0 && nA >= 0) reA[nK * dim + nA] -= gmTl;
          if (nA >= 0 && nRef >= 0) reA[nA * dim + nRef] -= gmTl;
          if (nA >= 0 && nA >= 0) reA[nA * dim + nA] += gmTl;
        }
      } else if (comp.catalogId === 'igbt-irg4bc20u') {
        const nG = idxOf(comp.pins['G']);
        const nC = idxOf(comp.pins['C']);
        const nE = idxOf(comp.pins['E']);
        const vGE = (dcFrame.nodeVoltagesV[comp.pins['G']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['E']] ?? 0);
        const vCE = (dcFrame.nodeVoltagesV[comp.pins['C']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['E']] ?? 0);
        const vTh = comp.params15.vthV ?? 4.5;
        const rOn = Math.max(0.06, comp.params15.rdsOnOhms ?? comp.params15.seriesResistanceRs ?? 0.12);
        const cIes = fid === 'ideal' ? 0 : Math.max(0, comp.params15.parasiticCapF || 530e-12);
        stampY(nG, nE, 1e-9, omega * cIes);
        const uG = Math.max(-30, Math.min(30, (vGE - vTh) / 0.35));
        const sG = 1 / (1 + Math.exp(-uG));
        const gCe = Math.max(1e-8, (1 / rOn) * sG * (vCE > 1.0 ? 1 : 0.05));
        stampY(nC, nE, gCe, 0);
        // Small-signal gate-to-collector transconductance g_m = dI_CE / dV_GE
        const dSdvGE = (sG * (1 - sG)) / 0.35;
        const gmIgbt = vCE > 0.5 ? Math.max(0, (Math.max(0, vCE - 0.7) / rOn) * dSdvGE) : 0;
        if (gmIgbt > 1e-9) {
          if (nC >= 0 && nG >= 0) reA[nC * dim + nG] += gmIgbt;
          if (nC >= 0 && nE >= 0) reA[nC * dim + nE] -= gmIgbt;
          if (nE >= 0 && nG >= 0) reA[nE * dim + nG] -= gmIgbt;
          if (nE >= 0 && nE >= 0) reA[nE * dim + nE] += gmIgbt;
        }
      } else if (comp.catalogId === 'scr-bt151') {
        const nA = idxOf(comp.pins['A']);
        const nK = idxOf(comp.pins['K']);
        const nG = idxOf(comp.pins['G']);
        const vGK = (dcFrame.nodeVoltagesV[comp.pins['G']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['K']] ?? 0);
        const gGate = evalDiodeExact(vGK, 0.72, VT_25C * 1.8, 0.02, 20).conductanceS;
        stampY(nG, nK, gGate + 1e-8, 0);
        const mDc = dcFrame.componentMetrics[comp.id];
        const iHold = comp.params15.holdingCurrentA ?? 0.01;
        const conducting = Boolean(mDc && Math.abs(mDc.currentA) >= iHold * 0.5);
        const rOn = Math.max(0.05, comp.params15.seriesResistanceRs || 0.12);
        stampY(nA, nK, conducting ? 1 / rOn : 1e-7, 0);
      } else if (comp.catalogId === 'triac-bta16') {
        const nM1 = idxOf(comp.pins['MT1']);
        const nM2 = idxOf(comp.pins['MT2']);
        const nG = idxOf(comp.pins['G']);
        const vGM1 = (dcFrame.nodeVoltagesV[comp.pins['G']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['MT1']] ?? 0);
        const gGate = Math.max(
          evalDiodeExact(vGM1, 0.75, VT_25C * 1.8, 0.02, 20).conductanceS,
          evalDiodeExact(-vGM1, 0.75, VT_25C * 1.8, 0.02, 20).conductanceS
        );
        stampY(nG, nM1, gGate + 1e-8, 0);
        const mDc = dcFrame.componentMetrics[comp.id];
        const iHold = comp.params15.holdingCurrentA ?? 0.025;
        const conducting = Boolean(mDc && Math.abs(mDc.currentA) >= iHold * 0.5);
        const rOn = Math.max(0.04, comp.params15.seriesResistanceRs || 0.08);
        stampY(nM2, nM1, conducting ? 1 / rOn : 1e-7, 0);
      } else if (comp.catalogId === 'ic-l293d') {
        const nGnd = idxOf(comp.pins['GND1'] ?? comp.pins['GND2'] ?? comp.pins['GND3'] ?? comp.pins['GND4']);
        stampY(idxOf(comp.pins['VCC1']), nGnd, 1 / 350, 0);
        stampY(idxOf(comp.pins['VCC2']), nGnd, 1 / 5000, 0);
        const vGnd = comp.pins['GND1'] ? (dcFrame.nodeVoltagesV[comp.pins['GND1']] ?? 0) : 0;
        const vVcc1 = (comp.pins['VCC1'] ? (dcFrame.nodeVoltagesV[comp.pins['VCC1']] ?? 0) : 0) - vGnd;
        const vEn12 = (comp.pins['EN12'] ? (dcFrame.nodeVoltagesV[comp.pins['EN12']] ?? 0) : 0) - vGnd;
        const vEn34 = (comp.pins['EN34'] ? (dcFrame.nodeVoltagesV[comp.pins['EN34']] ?? 0) : 0) - vGnd;
        const rOut = Math.max(0.5, comp.params15.seriesResistanceRs || 2.0);
        for (const pIn of ['IN1', 'IN2', 'IN3', 'IN4', 'EN12', 'EN34']) {
          stampY(idxOf(comp.pins[pIn]), nGnd, 1e-6, 0);
        }
        stampY(idxOf(comp.pins['OUT1']), nGnd, vVcc1 >= 4.0 && vEn12 >= 2.0 ? 1 / rOut : 1e-6, 0);
        stampY(idxOf(comp.pins['OUT2']), nGnd, vVcc1 >= 4.0 && vEn12 >= 2.0 ? 1 / rOut : 1e-6, 0);
        stampY(idxOf(comp.pins['OUT3']), nGnd, vVcc1 >= 4.0 && vEn34 >= 2.0 ? 1 / rOut : 1e-6, 0);
        stampY(idxOf(comp.pins['OUT4']), nGnd, vVcc1 >= 4.0 && vEn34 >= 2.0 ? 1 / rOut : 1e-6, 0);
      } else if (comp.catalogId === 'motor-dc-fa130' || comp.catalogId === 'motor-dc-tt-gearbox') {
        const rArm = Math.max(0.5, comp.params15.seriesResistanceRs || (comp.catalogId === 'motor-dc-tt-gearbox' ? 12.0 : 4.2));
        const lArm = Math.max(1e-5, comp.params15.leadInductanceH || 2e-3);
        const wl = omega * lArm;
        const den = rArm * rArm + wl * wl;
        stampY(idxOf(comp.pins['+']), idxOf(comp.pins['-']), rArm / den, -wl / den);
      } else if (isCoolingFanCatalogId(comp.catalogId)) {
        const fanSpec = COOLING_FAN_SPECS[comp.catalogId];
        const vDc = (dcFrame.nodeVoltagesV[comp.pins['+']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['-']] ?? 0);
        const rEff = vDc >= fanSpec.startupVoltageV ? Math.max(15, comp.params15.seriesResistanceRs || fanSpec.runResistanceOhm) : 1200;
        const lEff = Math.max(1e-5, comp.params15.leadInductanceH || 4e-3);
        const wl = omega * lEff;
        const den = rEff * rEff + wl * wl;
        stampY(idxOf(comp.pins['+']), idxOf(comp.pins['-']), rEff / den, -wl / den);
      } else if (comp.catalogId === 'motor-stepper-28byj48') {
        const nCom = idxOf(comp.pins['COM']);
        const rCoil = Math.max(5, comp.params15.seriesResistanceRs || 50);
        const lCoil = Math.max(1e-4, comp.params15.leadInductanceH || 10e-3);
        const wl = omega * lCoil;
        const den = rCoil * rCoil + wl * wl;
        for (const pCoil of ['IN1', 'IN2', 'IN3', 'IN4']) {
          stampY(nCom, idxOf(comp.pins[pCoil]), rCoil / den, -wl / den);
        }
      } else if (comp.catalogId === 'ic-sa612') {
        const nInA = idxOf(comp.pins['IN_A']);
        const nInB = idxOf(comp.pins['IN_B']);
        const nGnd = idxOf(comp.pins['GND']);
        const nOutA = idxOf(comp.pins['OUT_A']);
        const nOutB = idxOf(comp.pins['OUT_B']);
        const vSup = (dcFrame.nodeVoltagesV[comp.pins['VCC']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['GND']] ?? 0);
        const rPort = Math.max(200, comp.params15.seriesResistanceRs || 1500);
        const gPort = 1 / rPort;
        stampY(nInA, nInB, gPort, 0);
        stampY(nOutA, nGnd, gPort, 0);
        stampY(nOutB, nGnd, gPort, 0);
        if (vSup >= 4.0) {
          const gConv = (comp.params15.opampGain ?? 5.0) * 0.5 * gPort;
          // Differential RF->IF small-signal conversion transconductance
          if (nOutA >= 0 && nInA >= 0) reA[nOutA * dim + nInA] -= gConv;
          if (nOutA >= 0 && nInB >= 0) reA[nOutA * dim + nInB] += gConv;
          if (nOutB >= 0 && nInA >= 0) reA[nOutB * dim + nInA] += gConv;
          if (nOutB >= 0 && nInB >= 0) reA[nOutB * dim + nInB] -= gConv;
        }
      } else if (comp.catalogId === 'diode-bridge-db107') {
        const vf = comp.params15.forwardVoltageV ?? 0.72;
        const rs = fid === 'ideal' ? 0.02 : Math.max(0.08, comp.params15.seriesResistanceRs || 0.14);
        const cj = fid === 'ideal' ? 0 : Math.max(0, comp.params15.parasiticCapF || 0);
        const pairs: ReadonlyArray<[string, string]> = [
          [comp.pins['AC1'], comp.pins['PLUS']],
          [comp.pins['AC2'], comp.pins['PLUS']],
          [comp.pins['MINUS'], comp.pins['AC1']],
          [comp.pins['MINUS'], comp.pins['AC2']],
        ];
        for (const [pA, pK] of pairs) {
          const vd = (dcFrame.nodeVoltagesV[pA] ?? 0) - (dcFrame.nodeVoltagesV[pK] ?? 0);
          const res = evalDiodeExact(vd, vf, VT_25C * 1.75, 0.05, rs);
          stampY(idxOf(pA), idxOf(pK), res.conductanceS + 1e-9, omega * cj);
        }
      } else if (comp.catalogId.startsWith('diode-') || comp.catalogId.startsWith('led-')) {
        const isLed = comp.catalogId.startsWith('led-');
        const pA = isLed ? comp.pins['1'] : comp.pins['A'];
        const pK = isLed ? comp.pins['2'] : comp.pins['K'];
        const vd = (dcFrame.nodeVoltagesV[pA] ?? 0) - (dcFrame.nodeVoltagesV[pK] ?? 0);
        const vBr = comp.params15.zenerVoltageV || comp.params15.breakdownVoltageV || undefined;
        const vf = comp.catalogId === 'diode-ideal' ? 0.01 : (comp.params15.forwardVoltageV ?? (isLed ? 2.0 : 0.7));
        const nId = isLed ? 2.0 : 1.75;
        const rs = fid === 'ideal' ? 0.02 : Math.max(0.05, comp.params15.seriesResistanceRs);
        const res = evalDiodeExact(vd, vf, VT_25C * nId, isLed ? 0.02 : 0.05, rs, vBr);
        const cj = fid === 'ideal' ? 0 : Math.max(0, comp.params15.parasiticCapF || 0);
        stampY(idxOf(pA), idxOf(pK), res.conductanceS + 1e-9, omega * cj);
      } else if (comp.catalogId.startsWith('bjt-')) {
        const isPnp =
          comp.params15.bjtPolarity === 'pnp' ||
          comp.catalogId === 'bjt-2n3906' ||
          comp.catalogId === 'bjt-bc557b' ||
          comp.catalogId === 'bjt-bd140';
        const sign = isPnp ? -1 : 1;
        const nC = idxOf(comp.pins['C']);
        const nB = idxOf(comp.pins['B']);
        const nE = idxOf(comp.pins['E']);
        const vbe = sign * ((dcFrame.nodeVoltagesV[comp.pins['B']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['E']] ?? 0));
        const vbc = sign * ((dcFrame.nodeVoltagesV[comp.pins['B']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['C']] ?? 0));
        const beta = Math.max(10, comp.params15.beta ?? 150);
        const vfBjt = comp.params15.forwardVoltageV ?? 0.7;
        const isDarlington = comp.catalogId === 'bjt-tip120' || vfBjt >= 1.1;
        const vtBe = isDarlington ? VT_25C * 2.0 : VT_25C;
        const vfBc = isDarlington ? 0.7 : vfBjt;
        const betaR = isDarlington ? 8 : Math.min(6, Math.max(1.5, beta * 0.025));
        const rBulk = fid === 'ideal' ? 0.05 : Math.max(0.2, comp.params15.seriesResistanceRs);
        const gFe = evalDiodeExact(vbe, vfBjt, vtBe, 0.01, rBulk).conductanceS;
        const gRe = evalDiodeExact(vbc, vfBc, VT_25C, 0.01, rBulk).conductanceS;
        const cCb = fid === 'ideal' ? 0 : Math.max(0, comp.params15.parasiticCapF || 0);
        stampY(nB, nE, gFe / beta + 1e-9, 0);
        stampY(nB, nC, gRe / betaR + 1e-9, omega * cCb);
        if (nC >= 0 && nB >= 0) reA[nC * dim + nB] += gFe - gRe;
        if (nC >= 0 && nE >= 0) reA[nC * dim + nE] -= gFe;
        if (nC >= 0) reA[nC * dim + nC] += gRe;
        if (nE >= 0 && nB >= 0) reA[nE * dim + nB] -= gFe - gRe;
        if (nE >= 0) reA[nE * dim + nE] += gFe;
        if (nE >= 0 && nC >= 0) reA[nE * dim + nC] -= gRe;
      } else if (comp.catalogId.startsWith('mosfet-')) {
        const isPmos =
          comp.params15.mosfetChannel === 'pch' ||
          comp.catalogId === 'mosfet-irf9540' ||
          comp.catalogId === 'mosfet-irf9540n' ||
          comp.catalogId === 'mosfet-bs250';
        const sign = isPmos ? -1 : 1;
        const nG = idxOf(comp.pins['G']);
        const nD = idxOf(comp.pins['D']);
        const nS = idxOf(comp.pins['S']);
        const vgs = sign * ((dcFrame.nodeVoltagesV[comp.pins['G']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['S']] ?? 0));
        const vds = sign * ((dcFrame.nodeVoltagesV[comp.pins['D']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['S']] ?? 0));
        const vth = Math.abs(comp.params15.vthV ?? 2.8);
        const kn = Math.max(0.05, comp.params15.kn ?? 4.0);
        const rdsOn = comp.params15.rdsOnOhms && comp.params15.rdsOnOhms > 0 ? comp.params15.rdsOnOhms : 0;
        const mos = evalMosfetCurrent(vgs, vds, vth, kn, rdsOn, 0.015);
        const cIss = fid === 'ideal' ? 0 : Math.max(0, comp.params15.parasiticCapF || 0);
        stampY(nG, nS, 1e-10, omega * cIss);
        stampY(nD, nS, mos.gds, 0);
        if (nD >= 0 && nG >= 0) reA[nD * dim + nG] += mos.gm;
        if (nD >= 0 && nS >= 0) reA[nD * dim + nS] -= mos.gm;
        if (nS >= 0 && nG >= 0) reA[nS * dim + nG] -= mos.gm;
        if (nS >= 0 && nS >= 0) reA[nS * dim + nS] += mos.gm;
      } else if (isOpAmpCatalogId(comp.catalogId)) {
        const isQuad = QUAD_OPAMP_CATALOG_IDS.has(comp.catalogId);
        const isDual = DUAL_OPAMP_CATALOG_IDS.has(comp.catalogId);
        const pVPos = isQuad ? comp.pins['4'] : isDual ? comp.pins['8'] : comp.pins['7'];
        const pVNeg = isQuad ? comp.pins['11'] : comp.pins['4'];
        const pVPosWired = isPinWiredAc(pVPos);
        const pVNegWired = isPinWiredAc(pVNeg);
        const bothRailsWired = pVPosWired && pVNegWired;
        const useImplicitIdealRails =
          comp.catalogId === 'opamp-ideal' || (fid === 'ideal' && !pVPosWired && !pVNegWired);
        const minSupplyV = fid === 'ideal' ? 0.05 : comp.catalogId === 'ic-mcp6002' ? 1.6 : 1.9;
        const vRailPosRaw = pVPos ? (dcFrame.nodeVoltagesV[pVPos] ?? 0) : 0;
        const vRailNegRaw = pVNeg ? (dcFrame.nodeVoltagesV[pVNeg] ?? 0) : 0;
        const isPowered = useImplicitIdealRails || (bothRailsWired && vRailPosRaw - vRailNegRaw >= minSupplyV);

        const channels: ReadonlyArray<[string, string, string]> = isQuad
          ? [
              ['3', '2', '1'],
              ['5', '6', '7'],
              ['10', '9', '8'],
              ['12', '13', '14'],
            ]
          : isDual
            ? [
                ['3', '2', '1'],
                ['5', '6', '7'],
              ]
            : [['3', '2', '6']];
        const rIn =
          comp.catalogId === 'ic-tl081' || comp.catalogId === 'ic-tl072' || comp.catalogId === 'opamp-ideal'
            ? 1e12
            : Math.max(1e5, comp.params15.parallelLeakageR || 2e6);

        if (!isPowered) {
          const nVNeg = idxOf(pVNeg);
          for (const [pP, pM, pO] of channels) {
            stampY(idxOf(comp.pins[pP]), idxOf(comp.pins[pM]), 1 / rIn, 0);
            const nOut = idxOf(comp.pins[pO]);
            if (pVNegWired && nVNeg >= 0) stampY(nOut, nVNeg, 1e-6, 0);
            else if (nOut >= 0) reA[nOut * dim + nOut] += 1e-6;
          }
        } else {
          const gain0 = comp.params15.opampGain ?? 1e5;
          const rOut = fid === 'ideal' ? 0.1 : Math.max(10, comp.params15.seriesResistanceRs || 75);
          const gOut = 1 / rOut;
          const vPos = useImplicitIdealRails ? (comp.catalogId === 'ic-mcp6002' ? 5 : 15) : vRailPosRaw;
          const vNeg = useImplicitIdealRails
            ? comp.catalogId === 'ic-mcp6002' || comp.catalogId === 'ic-lm358' || comp.catalogId === 'ic-lm324'
              ? 0
              : -15
            : vRailNegRaw;
          const marginTop = fid === 'ideal' ? 0.01 : comp.params15.vSatMarginV ?? 1.5;
          const marginBot =
            fid === 'ideal'
              ? 0.01
              : comp.catalogId === 'ic-lm358' || comp.catalogId === 'ic-lm324'
                ? 0.05
                : marginTop;
          const vHigh = Math.max(vNeg, Math.min(vPos, vPos - marginTop));
          const vLow = Math.max(vNeg, Math.min(vHigh, vNeg + marginBot));
          const vSwing = Math.max(1e-3, 0.5 * (vHigh - vLow));

          let baseGainRe = gain0;
          let baseGainIm = 0;
          if (comp.catalogId !== 'opamp-ideal') {
            const gbwHz =
              comp.params15.gbwHz ??
              (comp.catalogId === 'ic-ad8051'
                ? 110e6
                : comp.catalogId === 'ic-opa2134'
                  ? 8e6
                  : comp.catalogId === 'ic-tl072' || comp.catalogId === 'ic-tl081'
                    ? 3e6
                    : 1e6);
            const fpHz = Math.max(1, gbwHz / Math.max(10, gain0));
            const r = freqHz / fpHz;
            const den = 1 + r * r;
            baseGainRe = gain0 / den;
            baseGainIm = (-gain0 * r) / den;
          }
          for (const [pP, pM, pO] of channels) {
            const nInP = idxOf(comp.pins[pP]);
            const nInM = idxOf(comp.pins[pM]);
            const nOut = idxOf(comp.pins[pO]);
            stampY(nInP, nInM, 1 / rIn, 0);
            const vDiffDc =
              (comp.pins[pP] ? (dcFrame.nodeVoltagesV[comp.pins[pP]] ?? 0) : 0) -
              (comp.pins[pM] ? (dcFrame.nodeVoltagesV[comp.pins[pM]] ?? 0) : 0);
            const argDc = Math.max(-20, Math.min(20, (gain0 * vDiffDc) / vSwing));
            const thDc = Math.tanh(argDc);
            const satScale = Math.abs(argDc) > 5 ? 1 - thDc * thDc : 1;
            const gainRe = baseGainRe * satScale;
            const gainIm = baseGainIm * satScale;
            if (nOut >= 0) {
              reA[nOut * dim + nOut] += gOut;
              if (nInP >= 0) {
                reA[nOut * dim + nInP] -= gOut * gainRe;
                imA[nOut * dim + nInP] -= gOut * gainIm;
              }
              if (nInM >= 0) {
                reA[nOut * dim + nInM] += gOut * gainRe;
                imA[nOut * dim + nInM] += gOut * gainIm;
              }
            }
          }
        }
      } else if (comp.catalogId === 'ic-ina128') {
        const netRG1 = comp.pins['1'];
        const netRG2 = comp.pins['8'];
        const netVPos = comp.pins['7'];
        const netVNeg = comp.pins['4'];
        const nInP = idxOf(comp.pins['3']);
        const nInM = idxOf(comp.pins['2']);
        const nRef = idxOf(comp.pins['5']);
        const nOut = idxOf(comp.pins['6']);
        const nVNeg = idxOf(netVNeg);
        stampY(nInP, nInM, 1e-10, 0);
        stampY(idxOf(netRG1), idxOf(netRG2), 1e-8, 0);
        stampY(nRef, nVNeg, 1e-9, 0);

        const pVPosWired = isPinWiredAc(netVPos);
        const pVNegWired = isPinWiredAc(netVNeg);
        const useImplicit = fid === 'ideal' && !pVPosWired && !pVNegWired;
        const vRailPos = netVPos ? (dcFrame.nodeVoltagesV[netVPos] ?? 0) : 0;
        const vRailNeg = netVNeg ? (dcFrame.nodeVoltagesV[netVNeg] ?? 0) : 0;
        const minSup = fid === 'ideal' ? 0.05 : 2.0;
        const powered = useImplicit || (pVPosWired && pVNegWired && vRailPos - vRailNeg >= minSup);
        if (!powered) {
          if (pVNegWired && nVNeg >= 0) stampY(nOut, nVNeg, 1e-6, 0);
          else if (nOut >= 0) reA[nOut * dim + nOut] += 1e-6;
        } else {
          let gainIna = 1.0;
          if (netRG1 && netRG2 && !netRG1.startsWith('FLOAT_') && !netRG2.startsWith('FLOAT_')) {
            if (netRG1 === netRG2) {
              gainIna = 10_000;
            } else {
              let gExt = 0;
              for (const other of prep.internalComps) {
                if (other.burnedOut || other.id === comp.id || !other.catalogId.startsWith('res-')) continue;
                const a = other.pins['1'];
                const bNet = other.pins['2'];
                if ((a === netRG1 && bNet === netRG2) || (a === netRG2 && bNet === netRG1)) {
                  const rVal = Math.max(
                    1,
                    effectivePassiveValue(other, other.numericValue ?? other.params15.nominalValue)
                  );
                  gExt += 1 / rVal;
                }
              }
              if (gExt > 0) gainIna = Math.min(10_000, 1 + 50_000 * gExt);
            }
          }
          // Check DC saturation rails
          const vPos = useImplicit ? 15 : vRailPos;
          const vNeg = useImplicit ? -15 : vRailNeg;
          const margin = fid === 'ideal' ? 0.01 : comp.params15.vSatMarginV ?? 1.0;
          const vHigh = Math.max(vNeg, Math.min(vPos, vPos - margin));
          const vLow = Math.max(vNeg, Math.min(vHigh, vNeg + margin));
          const vDiffDc =
            (comp.pins['3'] ? (dcFrame.nodeVoltagesV[comp.pins['3']] ?? 0) : 0) -
            (comp.pins['2'] ? (dcFrame.nodeVoltagesV[comp.pins['2']] ?? 0) : 0);
          const vRefDc = comp.pins['5'] ? (dcFrame.nodeVoltagesV[comp.pins['5']] ?? 0) : 0;
          const vDesDc = vRefDc + gainIna * vDiffDc;
          const slope = vDesDc > vHigh || vDesDc < vLow ? 1e-4 : 1.0;

          // Single-pole INA128 datasheet GBW (1.3 MHz / G)
          const gbwHz = comp.params15.gbwHz ?? 1.3e6;
          const fpHz = Math.max(10, gbwHz / Math.max(1, gainIna));
          const r = freqHz / fpHz;
          const den = 1 + r * r;
          const gainRe = (slope * gainIna) / den;
          const gainIm = (-slope * gainIna * r) / den;
          const rOut = fid === 'ideal' ? 0.1 : Math.max(10, comp.params15.seriesResistanceRs || 25);
          const gOut = 1 / rOut;
          if (nOut >= 0) {
            reA[nOut * dim + nOut] += gOut;
            if (nInP >= 0) {
              reA[nOut * dim + nInP] -= gOut * gainRe;
              imA[nOut * dim + nInP] -= gOut * gainIm;
            }
            if (nInM >= 0) {
              reA[nOut * dim + nInM] += gOut * gainRe;
              imA[nOut * dim + nInM] += gOut * gainIm;
            }
            if (nRef >= 0) {
              reA[nOut * dim + nRef] -= gOut * slope;
            }
          }
        }
      } else if (comp.catalogId === 'ic-lm393') {
        const pVPos = comp.pins['8'];
        const pVNeg = comp.pins['4'];
        const nVNeg = idxOf(pVNeg);
        const pVPosWired = isPinWiredAc(pVPos);
        const pVNegWired = isPinWiredAc(pVNeg);
        const vSup =
          (pVPos ? (dcFrame.nodeVoltagesV[pVPos] ?? 0) : 0) -
          (pVNeg ? (dcFrame.nodeVoltagesV[pVNeg] ?? 0) : 0);
        const powered =
          (fid === 'ideal' && !pVPosWired && !pVNegWired) || (pVPosWired && pVNegWired && vSup >= 1.8);
        const invRSat = 1 / Math.max(12, comp.params15.seriesResistanceRs || 22);
        const chs: ReadonlyArray<[string, string, string]> = [
          ['3', '2', '1'],
          ['5', '6', '7'],
        ];
        for (const [pP, pM, pO] of chs) {
          const nInP = idxOf(comp.pins[pP]);
          const nInM = idxOf(comp.pins[pM]);
          const nOut = idxOf(comp.pins[pO]);
          stampY(nInP, nInM, 1e-7, 0);
          if (powered) {
            const vDiffDc =
              (comp.pins[pP] ? (dcFrame.nodeVoltagesV[comp.pins[pP]] ?? 0) : 0) -
              (comp.pins[pM] ? (dcFrame.nodeVoltagesV[comp.pins[pM]] ?? 0) : 0);
            const th = Math.tanh(vDiffDc / 0.004);
            const pullFrac = 0.5 * (1 - th);
            stampY(nOut, nVNeg, 1e-9 + pullFrac * invRSat, 0);
            const vOutNeg =
              (comp.pins[pO] ? (dcFrame.nodeVoltagesV[comp.pins[pO]] ?? 0) : 0) -
              (pVNeg ? (dcFrame.nodeVoltagesV[pVNeg] ?? 0) : 0);
            const gmComp = -vOutNeg * (0.5 / 0.004) * (1 - th * th) * invRSat;
            if (Math.abs(gmComp) > 1e-9) {
              if (nOut >= 0 && nInP >= 0) reA[nOut * dim + nInP] += gmComp;
              if (nOut >= 0 && nInM >= 0) reA[nOut * dim + nInM] -= gmComp;
              if (nVNeg >= 0 && nInP >= 0) reA[nVNeg * dim + nInP] -= gmComp;
              if (nVNeg >= 0 && nInM >= 0) reA[nVNeg * dim + nInM] += gmComp;
            }
          } else {
            stampY(nOut, nVNeg, 1e-9, 0);
          }
        }
      } else if (comp.catalogId === 'reg-lm7805' || comp.catalogId === 'reg-lm7812') {
        const nIn = idxOf(comp.pins['IN']);
        const nGnd = idxOf(comp.pins['GND']);
        const nOut = idxOf(comp.pins['OUT']);
        const vDrop =
          (comp.pins['IN'] ? (dcFrame.nodeVoltagesV[comp.pins['IN']] ?? 0) : 0) -
          (comp.pins['GND'] ? (dcFrame.nodeVoltagesV[comp.pins['GND']] ?? 0) : 0);
        stampY(nIn, nGnd, 1e-5, 0);
        if (vDrop >= 2.0 && nOut >= 0) {
          const gOut = 1 / 0.08;
          const vNom = comp.catalogId === 'reg-lm7812' ? 12.0 : 5.0;
          if (vDrop < vNom + 1.8) {
            reA[nOut * dim + nOut] += gOut;
            if (nIn >= 0) reA[nOut * dim + nIn] -= gOut;
          } else {
            // Regulated low-Z output (~0.08 Ω) with ~60 dB PSRR small-signal feedthrough from IN
            reA[nOut * dim + nOut] += gOut;
            if (nGnd >= 0) reA[nOut * dim + nGnd] -= gOut;
            if (nIn >= 0) reA[nOut * dim + nIn] -= gOut * 1e-3;
          }
        } else {
          stampY(nOut, nGnd, 1e-6, 0);
        }
      } else if (comp.catalogId === 'reg-lm317t') {
        const nAdj = idxOf(comp.pins['ADJ']);
        const nOut = idxOf(comp.pins['OUT']);
        const nIn = idxOf(comp.pins['IN']);
        const vIn = comp.pins['IN'] ? (dcFrame.nodeVoltagesV[comp.pins['IN']] ?? 0) : 0;
        const vAdj = comp.pins['ADJ'] ? (dcFrame.nodeVoltagesV[comp.pins['ADJ']] ?? 0) : 0;
        stampY(nIn, nOut, 1 / 3000, 0);
        stampY(nAdj, nOut, 1e-9, 0);
        if (vIn >= 2.0 && nOut >= 0) {
          const gOut = 1 / 0.08;
          const inDropout = vAdj + 1.25 > Math.max(0, vIn - 1.8) + 0.02;
          reA[nOut * dim + nOut] += gOut;
          if (inDropout) {
            if (nIn >= 0) reA[nOut * dim + nIn] -= gOut;
          } else {
            if (nAdj >= 0) reA[nOut * dim + nAdj] -= gOut;
            if (nIn >= 0) reA[nOut * dim + nIn] -= gOut * 1e-3;
          }
        } else {
          stampY(nOut, nAdj, 1e-6, 0);
        }
      } else if (comp.catalogId.startsWith('xfmr-')) {
        const aux1 = transformerAuxIndex.get(comp.id);
        if (aux1 !== undefined) {
          const hasCt = Boolean(comp.pins['CT']);
          const nPInt = aux1 + (hasCt ? 2 : 1);
          const nP1 = idxOf(comp.pins['PRI1']);
          const nP2 = idxOf(comp.pins['PRI2']);
          const nS1 = idxOf(comp.pins['SEC1']);
          const nCT = hasCt ? idxOf(comp.pins['CT']) : -1;
          const nS2 = idxOf(comp.pins['SEC2']);
          const ratio = Math.max(0.005, comp.params15.turnsRatio ?? comp.params15.nominalValue ?? 1.0);
          const rSec = fid === 'ideal' ? 0.01 : Math.max(0.05, comp.params15.seriesResistanceRs * (hasCt ? 0.25 : 0.5));
          const rPri = fid === 'ideal' ? 0.05 : Math.max(0.5, comp.params15.seriesResistanceRs || 1.0);
          const lMag =
            fid === 'ideal'
              ? 100
              : comp.catalogId === 'xfmr-220-12ct'
                ? 12.0
                : comp.catalogId === 'xfmr-12-12'
                  ? 2.5
                  : comp.catalogId === 'xfmr-audio-10k'
                    ? 10.0
                    : Math.max(0.2, Math.min(10.0, (comp.params15.seriesResistanceRs || 2.0) * 0.5));

          reA[nPInt * dim + nPInt] += G_MIN_AC;
          stampY(nP1, nPInt, 1 / rPri, 0);
          // Magnetizing admittance Y_m = G_core - j / (ω * L_m)
          stampY(nPInt, nP2, fid === 'ideal' ? 1e-5 : 2e-4, -1 / Math.max(omega * lMag, 1e-9));

          const setPair = (row: number, col: number, v: number) => {
            if (col < 0) return;
            reA[row * dim + col] += v;
            reA[col * dim + row] += v;
          };
          if (hasCt) {
            const aux2 = aux1 + 1;
            const invHalf = 1 / (2 * ratio);
            setPair(aux1, nS1, 1);
            setPair(aux1, nCT, -1);
            setPair(aux1, nPInt, -invHalf);
            setPair(aux1, nP2, invHalf);
            reA[aux1 * dim + aux1] -= rSec;
            setPair(aux2, nCT, 1);
            setPair(aux2, nS2, -1);
            setPair(aux2, nPInt, -invHalf);
            setPair(aux2, nP2, invHalf);
            reA[aux2 * dim + aux2] -= rSec;
            if (nCT >= 0) reA[nCT * dim + nCT] += 1e-7;
          } else {
            const invRatio = 1 / ratio;
            setPair(aux1, nS1, 1);
            setPair(aux1, nS2, -1);
            setPair(aux1, nPInt, -invRatio);
            setPair(aux1, nP2, invRatio);
            reA[aux1 * dim + aux1] -= rSec;
            if (nS2 >= 0) reA[nS2 * dim + nS2] += 1e-7;
          }
        }
      }
    }

    const sol = solveComplexLinearSystem(reA, imA, reB, imB, dim);
    const getC = (net: string | null | undefined): [number, number] => {
      if (!sol) return [0, 0];
      const idx = idxOf(net);
      return idx >= 0 ? [sol.re[idx], sol.im[idx]] : [0, 0];
    };

    // Normalize relative to actual small-signal input excitation voltage
    const [inPRe, inPIm] = getC(excPosNet);
    const [inNRe, inNIm] = getC(excNegNet);
    const vInRe = inPRe - inNRe;
    const vInIm = inPIm - inNIm;
    const vInMag2 = vInRe * vInRe + vInIm * vInIm;
    const safeInDen = vInMag2 > 1e-12 ? vInMag2 : 1;

    targets.forEach((t, ti) => {
      if (t.kind === 'voltage' || t.kind === 'voltage-diff') {
        const [vpRe, vpIm] = getC(t.mnaNet);
        const [vnRe, vnIm] = t.kind === 'voltage-diff' && t.refMnaNet ? getC(t.refMnaNet) : [0, 0];
        const vRe = vpRe - vnRe;
        const vIm = vpIm - vnIm;
        // Complex gain H = V_out / V_in
        const hRe = vInMag2 > 1e-12 ? (vRe * vInRe + vIm * vInIm) / safeInDen : vRe;
        const hIm = vInMag2 > 1e-12 ? (vIm * vInRe - vRe * vInIm) / safeInDen : vIm;
        const mag = Math.hypot(hRe, hIm);
        const db = 20 * Math.log10(Math.max(mag, 1e-9));
        const deg = Math.atan2(hIm, hRe) * (180 / Math.PI);
        traceMagsDb[ti].push(Number(db.toFixed(3)));
        tracePhasesDeg[ti].push(Number(deg.toFixed(2)));
      } else if (t.compId) {
        const comp = prep.internalComps.find((c) => c.id === t.compId);
        let iMag = 0;
        let iPhase = 0;
        if (comp) {
          if (comp.catalogId === 'res-array-sip8-10k') {
            const rBase = comp.numericValue ?? comp.params15.nominalValue ?? 10_000;
            const rEff = Math.max(effectivePassiveValue(comp, rBase), 10);
            const [vComRe, vComIm] = getC(comp.pins['COM']);
            let sumRe = 0;
            let sumIm = 0;
            for (let k = 1; k <= 8; k++) {
              const pNet = comp.pins[`R${k}`];
              if (!pNet || pNet.startsWith('FLOAT_')) continue;
              const [vRkRe, vRkIm] = getC(pNet);
              sumRe += (vComRe - vRkRe) / rEff;
              sumIm += (vComIm - vRkIm) / rEff;
            }
            iMag = Math.hypot(sumRe, sumIm);
            iPhase = Math.atan2(sumIm, sumRe) * (180 / Math.PI);
          } else if (comp.catalogId === 'motor-stepper-28byj48') {
            const [vComRe, vComIm] = getC(comp.pins['COM']);
            const rCoil = Math.max(5, comp.params15.seriesResistanceRs || 50);
            const wl = omega * Math.max(1e-4, comp.params15.leadInductanceH || 10e-3);
            const d = rCoil * rCoil + wl * wl;
            const yRe = rCoil / d;
            const yIm = -wl / d;
            let sumRe = 0;
            let sumIm = 0;
            for (const pCoil of ['IN1', 'IN2', 'IN3', 'IN4']) {
              const [vInRe, vInIm] = getC(comp.pins[pCoil]);
              const dvRe = vComRe - vInRe;
              const dvIm = vComIm - vInIm;
              sumRe += dvRe * yRe - dvIm * yIm;
              sumIm += dvRe * yIm + dvIm * yRe;
            }
            iMag = Math.hypot(sumRe, sumIm);
            iPhase = Math.atan2(sumIm, sumRe) * (180 / Math.PI);
          } else {
            const pinVals = Object.values(comp.pins);
            if (pinVals.length >= 2) {
              const [v1Re, v1Im] = getC(pinVals[0]);
              const [v2Re, v2Im] = getC(pinVals[1]);
              const dvRe = v1Re - v2Re;
              const dvIm = v1Im - v2Im;
              let yRe = 1e-3;
              let yIm = 0;
              if (comp.catalogId.startsWith('res-')) {
                yRe = 1 / Math.max(1e-4, comp.numericValue ?? comp.params15.nominalValue);
              } else if (comp.catalogId === 'cap-trimmer-rf') {
                const capF = computeTrimmerCapF(comp.params15);
                const esr = Math.max(0, comp.params15.seriesResistanceRs || 0);
                const xC = -1 / Math.max(omega * Math.max(capF, 1e-15), 1e-15);
                const d = Math.max(esr * esr + xC * xC, 1e-18);
                yRe = esr / d;
                yIm = -xC / d;
              } else if (comp.catalogId.startsWith('cap-')) {
                const capF = Math.max(1e-15, comp.numericValue ?? comp.params15.nominalValue);
                const esr = Math.max(0, comp.params15.seriesResistanceRs || 0);
                const xC = -1 / Math.max(omega * capF, 1e-15);
                const d = Math.max(esr * esr + xC * xC, 1e-18);
                yRe = esr / d;
                yIm = -xC / d;
              } else if (comp.catalogId === 'xtal-16mhz') {
                const bvd = computeCrystalBvdParams(comp.numericValue ?? comp.params15.nominalValue ?? 16_000_000, comp.params15);
                const xMot = omega * bvd.lmH - 1 / Math.max(omega * bvd.cmF, 1e-24);
                const denMot = Math.max(bvd.rmOhms * bvd.rmOhms + xMot * xMot, 1e-12);
                yRe = bvd.rmOhms / denMot + 1e-10;
                yIm = -xMot / denMot + omega * bvd.c0F;
              } else if (comp.catalogId === 'diode-varactor-bb139') {
                const vd = (dcFrame.nodeVoltagesV[comp.pins['A']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['K']] ?? 0);
                const cVar = computeVaractorCapF(Math.max(0, -vd), comp.params15);
                const rs = Math.max(0.2, comp.params15.seriesResistanceRs || 0.65);
                const gDiode = evalDiodeExact(vd, comp.params15.forwardVoltageV ?? 0.72, VT_25C * 1.65, 0.02, rs, comp.params15.breakdownVoltageV || 30).conductanceS;
                const xC = -1 / Math.max(omega * cVar, 1e-18);
                const denC = rs * rs + xC * xC;
                yRe = gDiode + rs / denC + 1e-9;
                yIm = -xC / denC;
              } else if (comp.catalogId.startsWith('ind-')) {
                const rs = Math.max(0.02, comp.params15.seriesResistanceRs);
                const wl = omega * Math.max(1e-12, comp.numericValue ?? comp.params15.nominalValue);
                const d = rs * rs + wl * wl;
                yRe = rs / d;
                yIm = -wl / d;
              } else if (comp.catalogId === 'motor-dc-fa130' || comp.catalogId === 'motor-dc-tt-gearbox') {
                const rArm = Math.max(0.5, comp.params15.seriesResistanceRs || (comp.catalogId === 'motor-dc-tt-gearbox' ? 12.0 : 4.2));
                const wl = omega * Math.max(1e-5, comp.params15.leadInductanceH || 2e-3);
                const d = rArm * rArm + wl * wl;
                yRe = rArm / d;
                yIm = -wl / d;
              } else if (isCoolingFanCatalogId(comp.catalogId)) {
                const fanSpec = COOLING_FAN_SPECS[comp.catalogId];
                const vDc = (dcFrame.nodeVoltagesV[comp.pins['+']] ?? 0) - (dcFrame.nodeVoltagesV[comp.pins['-']] ?? 0);
                const rEff = vDc >= fanSpec.startupVoltageV ? Math.max(15, comp.params15.seriesResistanceRs || fanSpec.runResistanceOhm) : 1200;
                const wl = omega * Math.max(1e-5, comp.params15.leadInductanceH || 4e-3);
                const d = rEff * rEff + wl * wl;
                yRe = rEff / d;
                yIm = -wl / d;
              }
              const curRe = dvRe * yRe - dvIm * yIm;
              const curIm = dvRe * yIm + dvIm * yRe;
              iMag = Math.hypot(curRe, curIm);
              iPhase = Math.atan2(curIm, curRe) * (180 / Math.PI);
            }
          }
        }
        traceMagsDb[ti].push(Number((20 * Math.log10(Math.max(iMag, 1e-9))).toFixed(3)));
        tracePhasesDeg[ti].push(Number(iPhase.toFixed(2)));
      } else {
        traceMagsDb[ti].push(-180);
        tracePhasesDeg[ti].push(0);
      }
    });
  }

  let primaryCutoffHz: number | null = null;
  const traces: PSpiceTrace[] = targets.map((t, ti) => {
    const vals = traceMagsDb[ti];
    const phases = tracePhasesDeg[ti];
    const cutoffHz = detectMinus3dBCutoffHz(xValues, vals);
    if (primaryCutoffHz === null && cutoffHz !== null) primaryCutoffHz = cutoffHz;
    const stats = computeTraceStats(vals);
    return {
      id: t.id,
      probeId: t.probeId,
      label: t.kind === 'voltage' ? `dB(${t.label})` : `dB(${t.label})`,
      unit: 'dB',
      color: t.color,
      values: vals,
      phaseDeg: phases,
      ...stats,
      cutoffHz,
    };
  });

  return { xValues, traces, primaryCutoffHz };
}

/**
 * Collect ALL remaining circuit signals (all non-GND node voltages + all component currents & powers)
 * so the Full-Page Waveform Math Calculator can evaluate arbitrary expressions like `V(N1) / I(R1)`
 * even when the user only placed one or two probes on the schematic.
 */
function collectCatalogSignalTargets(
  doc: SchematicDocument,
  prep: PreparedPSpiceCircuit,
  primaryTargets: ReadonlyArray<ResolvedProbeTarget>
): ResolvedProbeTarget[] {
  const seenLabels = new Set<string>(primaryTargets.map((t) => t.label.toUpperCase()));
  const extras: ResolvedProbeTarget[] = [];
  let colorIdx = primaryTargets.length;

  // 1. All non-GND schematic nets
  for (const [schNet, mnaNet] of prep.schNetToMnaNet.entries()) {
    if (!mnaNet || mnaNet === prep.groundNet || schNet === 'GND' || schNet === '0') continue;
    const label = `V(${schNet})`;
    if (seenLabels.has(label.toUpperCase())) continue;
    seenLabels.add(label.toUpperCase());
    extras.push({
      id: `sig_v_${schNet}`,
      kind: 'voltage',
      label,
      color: PSPICE_PROBE_COLORS[colorIdx++ % PSPICE_PROBE_COLORS.length],
      mnaNet,
    });
  }

  // 2. All non-virtual component & source currents I(X) and powers W(X)
  for (const node of doc.nodes) {
    if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm') continue;
    const compId = prep.built.nodeIdToComponentId[node.id];
    const sourceId =
      prep.dcSourceNodeMap.get(node.id) ??
      (prep.acSourceNode?.id === node.id ? 'ac-main' : undefined);
    if (!compId && !sourceId) continue;

    const iLabel = `I(${node.designator})`;
    if (!seenLabels.has(iLabel.toUpperCase())) {
      seenLabels.add(iLabel.toUpperCase());
      extras.push({
        id: `sig_i_${node.designator}`,
        kind: 'current',
        label: iLabel,
        color: PSPICE_PROBE_COLORS[colorIdx++ % PSPICE_PROBE_COLORS.length],
        compId,
        sourceId,
        nodeId: node.id,
      });
    }

    const wLabel = `W(${node.designator})`;
    if (!seenLabels.has(wLabel.toUpperCase())) {
      seenLabels.add(wLabel.toUpperCase());
      extras.push({
        id: `sig_w_${node.designator}`,
        kind: 'power',
        label: wLabel,
        color: PSPICE_PROBE_COLORS[colorIdx++ % PSPICE_PROBE_COLORS.length],
        compId,
        sourceId,
        nodeId: node.id,
      });
    }
  }

  return extras;
}

// ==================== PUBLIC MULTI-DOMAIN PSPICE ANALYSIS ENTRYPOINT ====================

export function runPSpiceAnalysis(
  doc: SchematicDocument,
  profile: PSpiceProfileConfig,
  globalFidelity: FidelityMode = 'semi-ideal'
): PSpiceAnalysisResult {
  const now = Date.now();
  if (!doc || doc.nodes.length === 0) {
    return {
      kind: profile.kind,
      xLabel:
        profile.kind === 'ac-sweep' || profile.kind === 'harmonic'
          ? 'Frequency'
          : profile.kind === 'dc-sweep'
            ? 'V_sweep'
            : 'Time',
      xUnit:
        profile.kind === 'ac-sweep' || profile.kind === 'harmonic'
          ? 'Hz'
          : profile.kind === 'dc-sweep'
            ? 'V'
            : 's',
      xLogScale: profile.kind === 'ac-sweep',
      isDiscreteSpectrum: profile.kind === 'harmonic',
      xValues: [],
      traces: [],
      availableSignals: [],
      biasNodes: [],
      biasComponents: [],
      summaryNoteFa: 'بوم شماتیک خالی است — قطعه‌ای اضافه کنید یا از بردبورد ۳بعدی دریافت کنید.',
      summaryNoteEn: 'Schematic canvas is empty — place components or import from the 3D Breadboard.',
      computedAt: now,
    };
  }

  const prep = preparePSpiceCircuit(doc, globalFidelity);
  const dcOp = solveDcOperatingPoint(doc, prep);
  const targets = resolveAnalysisTargets(doc, prep, profile.kind);
  const catalogTargets = collectCatalogSignalTargets(doc, prep, targets);
  const allTargets = [...targets, ...catalogTargets];

  // ---- 1. DC BIAS OPERATING POINT ----
  if (profile.kind === 'bias') {
    const buildBiasTrace = (t: ResolvedProbeTarget): PSpiceTrace => {
      const val = readTargetValueFromFrame(t, dcOp.frame);
      const unit: PSpiceTrace['unit'] = t.kind === 'current' ? 'A' : t.kind === 'power' ? 'W' : 'V';
      return {
        id: t.id,
        probeId: t.probeId,
        label: t.label,
        unit,
        color: t.color,
        values: [val],
        min: val,
        max: val,
        avg: val,
        rms: Math.abs(val),
        vpp: 0,
      };
    };
    const traces: PSpiceTrace[] = targets.map(buildBiasTrace);
    const availableSignals: PSpiceTrace[] = [...traces, ...catalogTargets.map(buildBiasTrace)];

    return {
      kind: 'bias',
      xLabel: 'Operating Point',
      xUnit: 'V',
      xLogScale: false,
      xValues: [0],
      traces,
      availableSignals,
      biasNodes: dcOp.biasNodes,
      biasComponents: dcOp.biasComponents,
      summaryNoteFa: `تحلیل نقطه کار DC کامل شد: ${dcOp.biasNodes.length} گره و ${dcOp.biasComponents.length} قطعه محاسبه شد.`,
      summaryNoteEn: `DC Bias Point converged: ${dcOp.biasNodes.length} nodes & ${dcOp.biasComponents.length} components solved.`,
      computedAt: now,
    };
  }

  // ---- 2. NONLINEAR DC SWEEP ----
  if (profile.kind === 'dc-sweep') {
    const vStart = Number.isFinite(profile.dcStartV) ? profile.dcStartV : 0;
    const vStop = Number.isFinite(profile.dcStopV) ? profile.dcStopV : 12;
    const rawSteps =
      profile.dcStepV && profile.dcStepV > 0
        ? Math.round(Math.abs(vStop - vStart) / profile.dcStepV) + 1
        : Math.round(profile.dcSteps || 61);
    const steps = Math.max(5, Math.min(201, rawSteps));

    // Select sweep source (explicitly chosen, else first DC PSU, else first AC Source swept as DC!)
    const chosenNode =
      (profile.sweepSourceId
        ? doc.nodes.find((n) => n.id === profile.sweepSourceId)
        : null) ??
      doc.nodes.find((n) => n.sourceKind === 'dc-psu') ??
      prep.acSourceNode;

    const sweepSid = chosenNode
      ? (prep.dcSourceNodeMap.get(chosenNode.id) ??
        (chosenNode.sourceKind === 'ac-source' ? 'ac-sweep-dc' : 'psu-ch1'))
      : 'psu-ch1';

    const xValues: number[] = [];
    const series: number[][] = allTargets.map(() => []);
    const history: ReactiveHistory = {
      capPrevV: new Map(),
      indPrevI: new Map(),
      timer555High: new Map(),
    };

    for (let i = 0; i < steps; i++) {
      const vSw = vStart + ((vStop - vStart) * i) / (steps - 1);
      xValues.push(Number(vSw.toFixed(4)));

      const stepSources: InternalVoltageSource[] = prep.dcSources.map((s) =>
        s.id === sweepSid ? { ...s, voltageV: vSw, currentLimitA: undefined } : { ...s }
      );
      if (
        sweepSid === 'ac-sweep-dc' &&
        prep.acHotNet &&
        prep.acNeutNet &&
        prep.acHotNet !== prep.acNeutNet
      ) {
        stepSources.push({
          id: 'ac-main',
          posNet: prep.acHotNet,
          negNet: prep.acNeutNet,
          voltageV: vSw,
          seriesR: 0.05,
        });
      }

      const frame = solveSingleMnaPoint(
        prep.allNets,
        prep.groundNet,
        prep.internalComps,
        stepSources,
        null,
        history,
        45,
        dcOp.relayContacts
      );

      const srcVMap: Record<string, number> = {
        [sweepSid]: vSw,
        'ac-main': vSw,
      };
      allTargets.forEach((t, ti) => {
        series[ti].push(readTargetValueFromFrame(t, frame, srcVMap));
      });
    }

    const allDcTraces: PSpiceTrace[] = allTargets.map((t, ti) => ({
      id: t.id,
      probeId: t.probeId,
      label: t.label,
      unit: t.kind === 'current' ? 'A' : t.kind === 'power' ? 'W' : 'V',
      color: t.color,
      values: series[ti],
      ...computeTraceStats(series[ti]),
    }));
    const traces = allDcTraces.slice(0, targets.length);

    const srcName = chosenNode?.designator ?? 'V1';
    return {
      kind: 'dc-sweep',
      xLabel: `V(${srcName})`,
      xUnit: 'V',
      xLogScale: false,
      xValues,
      traces,
      availableSignals: allDcTraces,
      biasNodes: dcOp.biasNodes,
      biasComponents: dcOp.biasComponents,
      summaryNoteFa: `جاروب DC روی منبع \u2066${srcName}\u2069 از \u2066${vStart} V\u2069 تا \u2066${vStop} V\u2069 (${steps} نقطه) با مدل غیرخطی MNA اجرا شد.`,
      summaryNoteEn: `Nonlinear DC Sweep of ${srcName} from ${vStart} V to ${vStop} V (${steps} points) solved.`,
      computedAt: now,
    };
  }

  // ---- 3. COMPLEX SMALL-SIGNAL AC SWEEP (BODE PLOT) ----
  if (profile.kind === 'ac-sweep') {
    const acRes = runAcSmallSignalSweep(prep, dcOp.frame, dcOp.relayContacts, allTargets, profile);
    const traces = acRes.traces.slice(0, targets.length);
    const fcText = acRes.primaryCutoffHz ? formatCutoffLabel(acRes.primaryCutoffHz) : null;
    return {
      kind: 'ac-sweep',
      xLabel: 'Frequency',
      xUnit: 'Hz',
      xLogScale: true,
      xValues: acRes.xValues,
      traces,
      availableSignals: acRes.traces,
      biasNodes: dcOp.biasNodes,
      biasComponents: dcOp.biasComponents,
      summaryNoteFa: fcText
        ? `پاسخ فرکانسی AC Bode محاسبه شد — فرکانس قطع \u2066-3 dB\u2069: \u2066${fcText}\u2069`
        : `پاسخ فرکانسی AC Bode در بازه \u2066${profile.acStartHz} Hz\u2069 تا \u2066${formatCutoffLabel(profile.acStopHz)}\u2069 محاسبه شد.`,
      summaryNoteEn: fcText
        ? `AC Small-Signal Bode Sweep solved — detected -3 dB cutoff: ${fcText}`
        : `AC Small-Signal Bode Sweep solved (${profile.acStartHz} Hz – ${formatCutoffLabel(profile.acStopHz)}).`,
      computedAt: now,
    };
  }

  // ---- 4. TIME-DOMAIN TRANSIENT / STEP RESPONSE / HARMONIC FFT (BDF2 MNA) ----
  const isHarmonic = profile.kind === 'harmonic';
  const isStepResp = profile.kind === 'step';

  const hasAc = Boolean(
    prep.acSourceNode &&
      prep.acHotNet &&
      prep.acNeutNet &&
      prep.acHotNet !== prep.acNeutNet
  );
  const acVrms = prep.built.acSource.vrms;
  const acFreqHz = Math.max(0.5, prep.built.acSource.freqHz);
  const acWaveform = prep.built.acSource.waveform;

  const harmFundHz = isHarmonic
    ? Math.max(
        1,
        profile.harmonicFundHz && profile.harmonicFundHz > 0
          ? profile.harmonicFundHz
          : hasAc
            ? acFreqHz
            : 1000
      )
    : acFreqHz;
  const harmMaxOrder = Math.max(3, Math.min(31, Math.round(profile.harmonicMaxOrder || 15)));
  const harmWindowCycles = 2;
  const harmSettleCycles = 2;
  const harmDftSamples = 256;

  // Support down to 10 ns stop time for MHz RF & quartz crystal circuits
  let tStartS = 0;
  let tStopS = Math.max(1e-8, Math.min(5.0, (profile.tranStopMs || 20) / 1000));
  let numPts = Math.max(24, Math.min(400, Math.round(profile.tranPoints || 160)));
  let stepDelayS = 0;

  if (isHarmonic) {
    // Run settle + window integer cycles; keep uniform dtOut = (harmWindowCycles / harmFundHz) / harmDftSamples
    const windowS = harmWindowCycles / harmFundHz;
    const dtHarm = windowS / harmDftSamples;
    const settlePts = Math.round((harmSettleCycles / harmFundHz) / dtHarm);
    tStartS = settlePts * dtHarm;
    tStopS = tStartS + (harmDftSamples - 1) * dtHarm;
    numPts = settlePts + harmDftSamples;
  } else if (isStepResp) {
    const rawStopMs = Math.max(0.001, Math.min(5000, profile.stepStopMs || 10));
    const rawDelayMs = Math.max(0, Math.min(rawStopMs * 0.5, profile.stepDelayMs ?? 1));
    stepDelayS = rawDelayMs / 1000;
    tStartS = 0;
    tStopS = rawStopMs / 1000;
    const rawPts =
      profile.stepStepMs && profile.stepStepMs > 0
        ? Math.round(rawStopMs / profile.stepStepMs) + 1
        : 160;
    numPts = Math.max(32, Math.min(400, rawPts));
  } else {
    const rawStartMs = Math.max(0, profile.tranStartMs || 0);
    const rawStopMs = Math.max(1e-5, Math.min(5000, profile.tranStopMs || 20));
    tStartS = rawStartMs < rawStopMs ? rawStartMs / 1000 : 0;
    tStopS = rawStopMs / 1000;
    if (profile.tranStepMs && profile.tranStepMs > 0) {
      const spanMs = Math.max(1e-5, (tStopS - tStartS) * 1000);
      numPts = Math.max(24, Math.min(400, Math.round(spanMs / profile.tranStepMs) + 1));
    }
  }

  // If tranStartMs > 0 (non-harmonic), simulate from 0 to tStopS at consistent step resolution
  const totalSimPts =
    !isHarmonic && tStartS > 0
      ? Math.min(600, Math.max(numPts, Math.round((tStopS / Math.max(1e-9, tStopS - tStartS)) * (numPts - 1)) + 1))
      : numPts;
  const dtOut = tStopS / Math.max(1, totalSimPts - 1);

  const hasIot = prep.built.components.some(
    (c) =>
      Boolean(c.iotConfig) ||
      c.catalogId === 'arduino-uno-r3' ||
      c.catalogId === 'esp32-devkit-v1' ||
      c.catalogId.startsWith('sensor-') ||
      c.catalogId.startsWith('relay-') ||
      c.catalogId.startsWith('servo-') ||
      c.catalogId.startsWith('buzzer-')
  );

  // Sub-step automatically relative to AC period AND smallest active RC/RL time constant tau
  let rMinTr = Infinity;
  let rMaxTr = 0;
  for (const c of prep.internalComps) {
    if (c.burnedOut || !c.catalogId.startsWith('res-')) continue;
    const r = Math.max(0.5, c.numericValue ?? c.params15.nominalValue ?? 1000);
    if (r < rMinTr) rMinTr = r;
    if (r > rMaxTr) rMaxTr = r;
  }
  if (!Number.isFinite(rMinTr)) rMinTr = 1000;
  if (rMaxTr <= 0) rMaxTr = 1000;
  let tauMinTr = Infinity;
  for (const c of prep.internalComps) {
    if (c.burnedOut) continue;
    const val = Math.max(0, c.numericValue ?? c.params15.nominalValue ?? 0);
    if (c.catalogId.startsWith('cap-') && val > 1e-11) {
      const tau = val * rMinTr;
      if (tau > 1e-7 && tau < tauMinTr) tauMinTr = tau;
    } else if (c.catalogId.startsWith('ind-') && val > 1e-9) {
      const tau = val / Math.max(1, rMaxTr + (c.params15.seriesResistanceRs || 0));
      if (tau > 1e-7 && tau < tauMinTr) tauMinTr = tau;
    }
  }
  const acSub = hasAc ? Math.min(8, Math.max(1, Math.ceil(dtOut * acFreqHz * 20))) : 1;
  const tauSub = Number.isFinite(tauMinTr) && tauMinTr > 0 ? Math.min(12, Math.max(2, Math.ceil((dtOut / tauMinTr) * 8))) : 1;
  const subSteps = isHarmonic ? Math.min(4, Math.max(1, acSub)) : Math.min(16, Math.max(acSub, tauSub));
  const dtSub = dtOut / subSteps;

  // Start reactive storage from zero initial conditions (UIC) with L-stable 2nd-order BDF2!
  const history: ReactiveHistory = {
    capPrevV: new Map(),
    indPrevI: new Map(),
    capPrevV2: new Map(),
    indPrevI2: new Map(),
    prevOpAmpOutV: new Map(),
    timer555High: new Map(),
  };

  const xValues: number[] = [];
  const series: number[][] = allTargets.map(() => []);
  const externalSourceNets = new Set<string>(
    [prep.psuCh1Pos, prep.psuCh1Neg, prep.acHotNet, prep.acNeutNet].filter(
      (n): n is string => Boolean(n)
    )
  );
  let lastVoltages: Record<string, number> = {};
  let prevIotTel: Record<string, any> | undefined;

  for (let s = 0; s < totalSimPts; s++) {
    const tOut = s * dtOut;

    let frame!: MnaSolveFrameOutput;
    let vAcInst = 0;

    const innerCount = s === 0 ? 1 : subSteps;
    for (let sub = 0; sub < innerCount; sub++) {
      const tStep = s === 0 ? 0 : (s - 1) * dtOut + (sub + 1) * dtSub;
      const dtStep = s === 0 ? Math.min(dtSub * 1e-4, 1e-8) : dtSub;
      const isFirstRealSub = s === 1 && sub === 0;
      const stepScale = isStepResp ? (tStep >= stepDelayS ? 1 : 0) : 1;
      const stepSources: InternalVoltageSource[] = prep.dcSources.map((src) => ({
        ...src,
        voltageV: src.voltageV * stepScale,
      }));
      for (const d of dcOp.digitalPinDrives) {
        stepSources.push({
          id: `dig:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: prep.groundNet,
          voltageV: d.driveVoltageV * stepScale,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      for (const d of dcOp.blackboxPinDrives) {
        stepSources.push({
          id: `bbx:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: prep.groundNet,
          voltageV: d.driveVoltageV * stepScale,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      let stepRelays = dcOp.relayContacts;

      if (hasIot) {
        const iotStep = evaluateWorkbenchIotModules({
          components: prep.built.components,
          compPinNets: prep.compPinNets,
          nodeVoltagesV: lastVoltages,
          simTimeS: tStep,
          dtSec: dtStep,
          prevTelemetry: prevIotTel,
          netMembers: prep.netlist.netMembers,
          externalSourceNets,
          advanceSketchClock: sub === innerCount - 1,
        });
        prevIotTel = iotStep.telemetry;
        stepRelays = iotStep.relayContacts;
        for (const d of iotStep.pinDrives) {
          let vInst = d.driveVoltageV;
          if (d.pwmFreqHz && d.pwmDuty !== undefined) {
            const ph = (tStep * d.pwmFreqHz) % 1;
            vInst = ph < d.pwmDuty ? (d.pwmHighV ?? 5.0) : 0;
          }
          stepSources.push({
            id: `iot:${d.componentId}:${d.pinId}`,
            posNet: d.netId,
            negNet: prep.groundNet,
            voltageV: vInst * stepScale,
            seriesR: Math.max(0.02, d.impedanceOhms),
          });
        }
      }

      if (hasAc && prep.acHotNet && prep.acNeutNet) {
        vAcInst = isStepResp
          ? stepScale * acVrms * Math.SQRT2
          : sampleAcWaveform(acWaveform, acVrms, acFreqHz, tStep);
        stepSources.push({
          id: 'ac-main',
          posNet: prep.acHotNet,
          negNet: prep.acNeutNet,
          voltageV: vAcInst,
          seriesR: 0.05,
        });
      }

      if (isFirstRealSub) {
        // 4 mini-BE steps across the first dtSub to anchor BDF2 pair (y(0), y(dtSub), dtSub) with O(dt^2) accuracy!
        const snapCapV0 = new Map(history.capPrevV);
        const snapIndI0 = new Map(history.indPrevI);
        history.useBackwardEuler = true;
        for (let m = 0; m < 4; m++) {
          frame = solveSingleMnaPoint(
            prep.allNets,
            prep.groundNet,
            prep.internalComps,
            stepSources,
            dtStep / 4,
            history,
            24,
            stepRelays
          );
        }
        history.capPrevV2 = snapCapV0;
        history.indPrevI2 = snapIndI0;
        history.prevDtS = dtStep;
        history.useBackwardEuler = false;
      } else {
        history.useBackwardEuler = s === 0;
        frame = solveSingleMnaPoint(
          prep.allNets,
          prep.groundNet,
          prep.internalComps,
          stepSources,
          dtStep,
          history,
          24,
          stepRelays
        );
        if (s === 0) {
          // Reset prevDtS so s=1 starts clean BDF2 from t=0 without mismatched dt=1e-8 ratio
          history.prevDtS = undefined;
          history.capPrevV2 = new Map(history.capPrevV);
          history.indPrevI2 = new Map(history.indPrevI);
        }
      }
      lastVoltages = frame.nodeVoltagesV;
    }

    const shouldRecord = isHarmonic
      ? s >= totalSimPts - harmDftSamples
      : tOut + 1e-12 >= tStartS;
    if (shouldRecord) {
      xValues.push(Number(tOut.toPrecision(6)));
      const srcVMap: Record<string, number> = {
        'psu-ch1': prep.built.psu.ch1V * (isStepResp ? (tOut >= stepDelayS ? 1 : 0) : 1),
        'psu-ch2': prep.built.psu.ch2V * (isStepResp ? (tOut >= stepDelayS ? 1 : 0) : 1),
        'ac-main': vAcInst,
      };
      allTargets.forEach((t, ti) => {
        series[ti].push(readTargetValueFromFrame(t, frame, srcVMap));
      });
    }
  }

  // ---- 4A. HARMONIC FOURIER SPECTRUM (EXACT INTEGER-CYCLE DFT + THD%) ----
  if (isHarmonic) {
    const harmFreqs: number[] = [];
    for (let h = 0; h <= harmMaxOrder; h++) {
      harmFreqs.push(Number((h * harmFundHz).toPrecision(6)));
    }
    const M = xValues.length;
    const allHarmTraces: PSpiceTrace[] = allTargets.map((t, ti) => {
      const wave = series[ti];
      const mags: number[] = [];
      let sumSqHigher = 0;
      let fundMag = 0;
      for (let h = 0; h <= harmMaxOrder; h++) {
        if (M === 0) {
          mags.push(0);
          continue;
        }
        const bin = h * harmWindowCycles;
        let re = 0;
        let im = 0;
        for (let n = 0; n < M; n++) {
          const angle = (2 * Math.PI * bin * n) / M;
          const v = wave[n] ?? 0;
          re += v * Math.cos(angle);
          im -= v * Math.sin(angle);
        }
        const mag = h === 0 ? Math.abs(re) / M : (2 * Math.hypot(re, im)) / M;
        const cleanMag = Number(mag.toPrecision(6));
        mags.push(cleanMag);
        if (h === 1) fundMag = cleanMag;
        else if (h >= 2) sumSqHigher += cleanMag * cleanMag;
      }
      const thdPercent =
        fundMag > 1e-6 ? Number(((Math.sqrt(sumSqHigher) / fundMag) * 100).toFixed(2)) : 0;
      return {
        id: t.id,
        probeId: t.probeId,
        label: `FFT(${t.label})`,
        unit: t.kind === 'current' ? 'A' : t.kind === 'power' ? 'W' : 'V',
        color: t.color,
        values: mags,
        ...computeTraceStats(mags),
        thdPercent,
        fundamentalHz: harmFundHz,
      };
    });
    const traces = allHarmTraces.slice(0, targets.length);
    const primaryThd = traces[0]?.thdPercent ?? 0;
    return {
      kind: 'harmonic',
      xLabel: 'Harmonic Frequency',
      xUnit: 'Hz',
      xLogScale: false,
      isDiscreteSpectrum: true,
      xValues: harmFreqs,
      traces,
      availableSignals: allHarmTraces,
      biasNodes: dcOp.biasNodes,
      biasComponents: dcOp.biasComponents,
      summaryNoteFa: `تحلیل طیف هارمونیک (FFT) با فرکانس پایه \u2066${formatCutoffLabel(harmFundHz)}\u2069 تا هارمونیک ${harmMaxOrder}ام محاسبه شد — THD = \u2066${primaryThd.toFixed(2)}%\u2069`,
      summaryNoteEn: `Harmonic FFT Spectrum solved at f₀ = ${formatCutoffLabel(harmFundHz)} (up to ${harmMaxOrder}th harmonic) — THD = ${primaryThd.toFixed(2)}%.`,
      computedAt: now,
    };
  }

  // ---- 4B. STEP RESPONSE METRICS (10%->90% RISE TIME & OVERSHOOT %) ----
  const computeStepMetrics = (vals: number[], xs: number[]): { riseTimeS: number | null; overshootPct: number | null } => {
    if (!isStepResp || vals.length < 8) return { riseTimeS: null, overshootPct: null };
    const vInit = vals[0] ?? 0;
    const tailCount = Math.max(3, Math.floor(vals.length * 0.1));
    let vFinal = 0;
    for (let i = vals.length - tailCount; i < vals.length; i++) vFinal += vals[i];
    vFinal /= tailCount;
    const delta = vFinal - vInit;
    if (Math.abs(delta) < 1e-4) return { riseTimeS: null, overshootPct: 0 };
    const sign = delta > 0 ? 1 : -1;
    const t10Target = vInit + 0.1 * delta;
    const t90Target = vInit + 0.9 * delta;
    let t10: number | null = null;
    let t90: number | null = null;
    let peakDev = 0;
    for (let i = 1; i < vals.length; i++) {
      if (xs[i] < stepDelayS - 1e-12) continue;
      const prev = vals[i - 1];
      const cur = vals[i];
      if (t10 === null && (cur - t10Target) * sign >= 0 && (prev - t10Target) * sign <= 0) {
        const f = Math.abs(cur - prev) > 1e-12 ? (t10Target - prev) / (cur - prev) : 0;
        t10 = xs[i - 1] + Math.max(0, Math.min(1, f)) * (xs[i] - xs[i - 1]);
      }
      if (t90 === null && (cur - t90Target) * sign >= 0 && (prev - t90Target) * sign <= 0) {
        const f = Math.abs(cur - prev) > 1e-12 ? (t90Target - prev) / (cur - prev) : 0;
        t90 = xs[i - 1] + Math.max(0, Math.min(1, f)) * (xs[i] - xs[i - 1]);
      }
      const overshoot = (cur - vFinal) * sign;
      if (overshoot > peakDev) peakDev = overshoot;
    }
    const riseTimeS = t10 !== null && t90 !== null && t90 >= t10 ? t90 - t10 : null;
    const overshootPct = Number(((peakDev / Math.abs(delta)) * 100).toFixed(2));
    return { riseTimeS, overshootPct };
  };

  const allTranTraces: PSpiceTrace[] = allTargets.map((t, ti) => {
    const stepM = computeStepMetrics(series[ti], xValues);
    return {
      id: t.id,
      probeId: t.probeId,
      label: t.label,
      unit: t.kind === 'current' ? 'A' : t.kind === 'power' ? 'W' : 'V',
      color: t.color,
      values: series[ti],
      ...computeTraceStats(series[ti]),
      ...(isStepResp ? stepM : {}),
    };
  });
  const traces = allTranTraces.slice(0, targets.length);

  if (isStepResp) {
    const rt = traces[0]?.riseTimeS;
    const ov = traces[0]?.overshootPct ?? 0;
    const rtText =
      rt !== null && rt !== undefined
        ? rt >= 1e-3
          ? `${(rt * 1e3).toFixed(2)} ms`
          : `${(rt * 1e6).toFixed(1)} µs`
        : '—';
    return {
      kind: 'step',
      xLabel: 'Time',
      xUnit: 's',
      xLogScale: false,
      xValues,
      traces,
      availableSignals: allTranTraces,
      biasNodes: dcOp.biasNodes,
      biasComponents: dcOp.biasComponents,
      summaryNoteFa: `تحلیل پاسخ پله (Step Response) — زمان صعود 10→90%: \u2066${rtText}\u2069 · فراجهش: \u2066${ov.toFixed(1)}%\u2069`,
      summaryNoteEn: `Step Response solved — Rise Time (10→90%): ${rtText} · Overshoot: ${ov.toFixed(1)}%.`,
      computedAt: now,
    };
  }

  return {
    kind: 'transient',
    xLabel: 'Time',
    xUnit: 's',
    xLogScale: false,
    xValues,
    traces,
    availableSignals: allTranTraces,
    biasNodes: dcOp.biasNodes,
    biasComponents: dcOp.biasComponents,
    summaryNoteFa: `تحلیل حوزه زمان (Transient) در بازه \u2066${(tStartS * 1000).toFixed(2).replace(/\.00$/, '')} – ${profile.tranStopMs} ms\u2069 (${xValues.length} نمونه) اجرا شد.`,
    summaryNoteEn: `Time-Domain Transient analysis solved over ${(tStartS * 1000).toFixed(2).replace(/\.00$/, '')} – ${profile.tranStopMs} ms (${xValues.length} points).`,
    computedAt: now,
  };
}

// ==================== PHASE 12: PURE 2D RIGOL DS1054Z OSCILLOSCOPE SAMPLER ====================

const RIGOL_2D_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: '#facc15',
  2: '#22d3ee',
  3: '#e879f9',
  4: '#3b82f6',
};

export const SCOPE_2D_MIN_TIME_US = 0.5;
export const SCOPE_2D_MAX_TIME_US = 100_000;

const RIGOL_125_VSCALES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100] as const;

/** Exact 1-2-5 horizontal timebase ladder (0.5 µs/div .. 100 ms/div) shared by 2D RIGOL UI & sampler */
export const SCOPE_2D_TIME_SCALES_US = [
  0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000,
] as const;

function snapNearest125(val: number, ladder: readonly number[]): number {
  for (const step of ladder) {
    if (step >= val) return step;
  }
  return ladder[ladder.length - 1];
}

function makeEmptyScopeChannel(ch: 1 | 2 | 3 | 4, count: number): SchematicScope2DChannelData {
  return {
    channel: ch,
    connected: false,
    netId: null,
    label: `CH${ch}`,
    color: RIGOL_2D_COLORS[ch],
    voltagesV: new Array<number>(count).fill(0),
    vpp: 0,
    vmax: 0,
    vmin: 0,
    vamp: 0,
    vtop: 0,
    vbase: 0,
    vrms: 0,
    vavg: 0,
    freqHz: null,
    periodS: null,
    dutyPct: null,
    negDutyPct: null,
    posWidthS: null,
    riseTimeS: null,
    fallTimeS: null,
    suggestedVScale: 1,
  };
}

/**
 * Sample live multi-channel (CH1..CH4) triggered oscilloscope waveforms directly from any
 * 2D `SchematicDocument` for the pure hardware-style 2D RIGOL DS1054Z Oscilloscope front panel!
 */
export function sampleSchematicScope2D(
  doc: SchematicDocument,
  config: SchematicScope2DConfig = {},
  globalFidelity: FidelityMode = 'semi-ideal'
): SchematicScope2DResult {
  const now = Date.now();
  const samplePoints = Math.max(60, Math.min(480, Math.round(config.samplePoints ?? 240)));

  if (!doc || doc.nodes.length === 0) {
    const timeScaleUs = Math.max(
      SCOPE_2D_MIN_TIME_US,
      Math.min(SCOPE_2D_MAX_TIME_US, config.timeScaleUs ?? 500)
    );
    const totalSpanS = (timeScaleUs * 12) / 1e6;
    const timesS = Array.from({ length: samplePoints }, (_, i) => (totalSpanS * i) / (samplePoints - 1));
    return {
      timesS,
      timeScaleUs,
      totalSpanS,
      suggestedTimeScaleUs: 500,
      triggered: false,
      channels: {
        1: makeEmptyScopeChannel(1, samplePoints),
        2: makeEmptyScopeChannel(2, samplePoints),
        3: makeEmptyScopeChannel(3, samplePoints),
        4: makeEmptyScopeChannel(4, samplePoints),
      },
      computedAt: now,
    };
  }

  const topology = compileSchematicTopology(doc);
  const prep = preparePSpiceCircuit(doc, globalFidelity);
  const dcOp = solveDcOperatingPoint(doc, prep);

  // 1. Auto-assign CH1..CH4 from explicit overrides, wired `sym-rigol-probe` pins, placed V probes, and primary circuit nodes
  const chAssignments: Record<1 | 2 | 3 | 4, { mnaNet: string; schNet: string; label: string } | null> = {
    1: null,
    2: null,
    3: null,
    4: null,
  };
  const usedMna = new Set<string>();
  const assignToChannel = (ch: 1 | 2 | 3 | 4, mnaNet: string | null, label?: string) => {
    if (!mnaNet || chAssignments[ch]) return;
    const schNet = prep.mnaNetToSchNet.get(mnaNet) ?? mnaNet;
    chAssignments[ch] = { mnaNet, schNet, label: label ?? `CH${ch} (${schNet})` };
    usedMna.add(mnaNet);
  };
  const assignNextFree = (mnaNet: string | null, label?: string) => {
    if (!mnaNet || mnaNet === prep.groundNet || usedMna.has(mnaNet)) return;
    for (const ch of [1, 2, 3, 4] as const) {
      if (!chAssignments[ch]) {
        assignToChannel(ch, mnaNet, label);
        return;
      }
    }
  };

  // Priority A: Explicit channel net overrides from UI dropdowns
  if (config.channelNets) {
    for (const ch of [1, 2, 3, 4] as const) {
      const overrideNet = config.channelNets[ch];
      if (overrideNet === null) continue;
      if (overrideNet && prep.schNetToMnaNet.has(overrideNet)) {
        assignToChannel(ch, prep.schNetToMnaNet.get(overrideNet)!, `CH${ch} (${overrideNet})`);
      }
    }
  }

  // Priority B: Placed `sym-rigol-probe` oscilloscope block pins (PROBE / CH2)
  for (const node of doc.nodes) {
    if (node.sourceKind !== 'rigol-probe') continue;
    if (!topology.floatingPinKeys[makeSchematicPinKey(node.id, 'PROBE')]) {
      assignNextFree(prep.nodePinToMnaNet(node.id, 'PROBE'));
    }
    if (!topology.floatingPinKeys[makeSchematicPinKey(node.id, 'CH2')]) {
      assignNextFree(prep.nodePinToMnaNet(node.id, 'CH2'));
    }
  }

  // Priority C: Placed Voltage Probes (`doc.probes` with `kind === 'voltage'`)
  for (const p of doc.probes ?? []) {
    if (p.kind !== 'voltage') continue;
    let mnaNet: string | null = null;
    if (p.netId && prep.schNetToMnaNet.has(p.netId)) mnaNet = prep.schNetToMnaNet.get(p.netId)!;
    if (!mnaNet && p.wireId) {
      const wn = topology.wireToSchematicNet[p.wireId];
      if (wn && prep.schNetToMnaNet.has(wn)) mnaNet = prep.schNetToMnaNet.get(wn)!;
    }
    if (!mnaNet && p.nodeId) mnaNet = prep.nodePinToMnaNet(p.nodeId, p.pinId);
    assignNextFree(mnaNet, p.label);
  }

  // Priority D: Auto-select primary output & source nodes if CH1 is still unassigned
  if (!chAssignments[1]) {
    const autoTargets = resolveAnalysisTargets(doc, prep, 'transient');
    for (const t of autoTargets) {
      if (t.kind === 'voltage' && t.mnaNet) assignNextFree(t.mnaNet, t.label);
    }
    if (!chAssignments[2] && prep.acHotNet) {
      assignNextFree(prep.acHotNet, 'V(IN)');
    }
    if (!chAssignments[1] && prep.psuCh1Pos) {
      assignNextFree(prep.psuCh1Pos, 'V(+V)');
    }
    if (!chAssignments[1]) {
      const batSrc = prep.dcSources.find((s) => s.id.startsWith('bat:'));
      if (batSrc) assignNextFree(batSrc.posNet, 'V(BAT+)');
    }
  }

  // 2. Compute optimal suggested timebase (12 horizontal divisions -> ~3 cycles of AC/555 signal!)
  const hasAc = Boolean(
    prep.acSourceNode && prep.acHotNet && prep.acNeutNet && prep.acHotNet !== prep.acNeutNet
  );
  const acVrms = prep.built.acSource.vrms;
  const acFreqHz = Math.max(0.5, prep.built.acSource.freqHz);
  const acWaveform = prep.built.acSource.waveform;
  const has555 = prep.internalComps.some((c) => !c.burnedOut && c.catalogId === 'ic-ne555');
  const hasIot = prep.built.components.some(
    (c) =>
      Boolean(c.iotConfig) ||
      c.catalogId === 'arduino-uno-r3' ||
      c.catalogId === 'esp32-devkit-v1' ||
      c.catalogId.startsWith('sensor-') ||
      c.catalogId.startsWith('relay-') ||
      c.catalogId.startsWith('servo-') ||
      c.catalogId.startsWith('buzzer-')
  );
  const hasDigitalLogic = prep.internalComps.some((c) => !c.burnedOut && isDigitalLogicCatalogId(c.catalogId));
  const hasBlackBoxes = prep.internalComps.some((c) => !c.burnedOut && isBlackBoxCatalogId(c.catalogId));

  const idealSpanUs = hasAc
    ? (3 / acFreqHz) * 1e6
    : has555
      ? 6000
      : 6000;
  const suggestedTimeScaleUs = snapNearest125(idealSpanUs / 12, SCOPE_2D_TIME_SCALES_US);
  const timeScaleUs = Math.max(
    SCOPE_2D_MIN_TIME_US,
    Math.min(SCOPE_2D_MAX_TIME_US, config.timeScaleUs ?? suggestedTimeScaleUs)
  );
  const totalSpanS = (timeScaleUs * 12) / 1e6;

  // Separate warmup settling from exact 12-div capture window so displayed timebase is NEVER distorted!
  // Warmup settles reactive states (caps/inductors/555/rectifiers) across `settleCyclesS`,
  // then the capture buffer samples at EXACT `dtOut = totalSpanS / (samplePoints - 1)` across `captureSteps`!
  const settleCyclesS = hasAc
    ? Math.max(totalSpanS * 0.5, Math.min(2.0 / acFreqHz, 0.25))
    : has555
      ? 0.004
      : 0;
  const dtOut = totalSpanS / (samplePoints - 1);
  // Ensure trigger search buffer spans at least 1.6 screens so trigger alignment stays crisp
  const desiredSearchSteps = Math.ceil(samplePoints * 1.6);
  const captureSteps = Math.max(samplePoints + 24, Math.min(640, desiredSearchSteps));
  const subSteps = hasAc ? Math.min(6, Math.max(1, Math.ceil(dtOut * acFreqHz * 24))) : 1;
  const dtSub = dtOut / subSteps;

  const trigCh = config.trigCh ?? 1;
  const trigCoupling = config.trigCoupling ?? 'DC';
  const trigSlope = config.trigSlope ?? 'rising';

  const history: ReactiveHistory = {
    capPrevV: new Map(),
    indPrevI: new Map(),
    capPrevV2: new Map(),
    indPrevI2: new Map(),
    prevOpAmpOutV: new Map(),
    timer555High: new Map(),
  };

  const externalSourceNets = new Set<string>(
    [
      prep.psuCh1Pos,
      prep.psuCh1Neg,
      prep.acHotNet,
      prep.acNeutNet,
      ...prep.dcSources.flatMap((s) => [s.posNet, s.negNet]),
    ].filter((n): n is string => Boolean(n))
  );
  const connectedNetSet = new Set<string>(externalSourceNets);
  for (const [netId, members] of Object.entries(prep.netlist.netMembers)) {
    if (members.wireIds.length > 0 || members.pinRefs.length > 1) connectedNetSet.add(netId);
  }
  const compPinNetsMap = new Map<string, Record<string, string>>();
  for (const ic of prep.internalComps) compPinNetsMap.set(ic.id, ic.pins);

  let lastVoltages: Record<string, number> = dcOp.frame.nodeVoltagesV;
  let prevIotTel: Record<string, any> | undefined;
  let activeDigitalDrives = dcOp.digitalPinDrives;
  let activeBlackboxDrives = dcOp.blackboxPinDrives;

  const solveScopeStep = (tStep: number, dtStep: number, advanceSketchClock: boolean): MnaSolveFrameOutput => {
    const stepSources: InternalVoltageSource[] = prep.dcSources.map((src) => ({ ...src }));
    let stepRelays = dcOp.relayContacts;

    if (hasIot) {
      const iotStep = evaluateWorkbenchIotModules({
        components: prep.built.components,
        compPinNets: prep.compPinNets,
        nodeVoltagesV: lastVoltages,
        simTimeS: tStep,
        dtSec: dtStep,
        prevTelemetry: prevIotTel,
        netMembers: prep.netlist.netMembers,
        externalSourceNets,
        advanceSketchClock,
      });
      prevIotTel = iotStep.telemetry;
      stepRelays = iotStep.relayContacts;
      for (const d of iotStep.pinDrives) {
        let vInst = d.driveVoltageV;
        if (d.pwmFreqHz && d.pwmDuty !== undefined) {
          const ph = (tStep * d.pwmFreqHz) % 1;
          vInst = ph < d.pwmDuty ? (d.pwmHighV ?? 5.0) : 0;
        }
        stepSources.push({
          id: `iot:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: prep.groundNet,
          voltageV: vInst,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
    }

    if (hasDigitalLogic) {
      activeDigitalDrives = evaluateDigitalLogicICs({
        components: prep.built.components,
        compPinNets: compPinNetsMap,
        nodeVoltagesV: lastVoltages,
        connectedNetSet,
        allowClockEdges: advanceSketchClock,
      }).pinDrives;
    }
    for (const d of activeDigitalDrives) {
      stepSources.push({
        id: `dig:${d.componentId}:${d.pinId}`,
        posNet: d.netId,
        negNet: prep.groundNet,
        voltageV: d.driveVoltageV,
        seriesR: Math.max(0.02, d.impedanceOhms),
      });
    }

    if (hasBlackBoxes) {
      activeBlackboxDrives = evaluateBlackBoxICs({
        components: prep.built.components,
        compPinNets: compPinNetsMap,
        nodeVoltagesV: lastVoltages,
        connectedNetSet,
        dtSec: dtStep,
        simTimeS: tStep,
        allowClockEdges: advanceSketchClock,
      }).pinDrives;
    }
    for (const d of activeBlackboxDrives) {
      stepSources.push({
        id: `bbx:${d.componentId}:${d.pinId}`,
        posNet: d.netId,
        negNet: prep.groundNet,
        voltageV: d.driveVoltageV,
        seriesR: Math.max(0.02, d.impedanceOhms),
      });
    }

    if (hasAc && prep.acHotNet && prep.acNeutNet) {
      stepSources.push({
        id: 'ac-main',
        posNet: prep.acHotNet,
        negNet: prep.acNeutNet,
        voltageV: sampleAcWaveform(acWaveform, acVrms, acFreqHz, tStep),
        seriesR: 0.05,
      });
    }

    const solved = solveSingleMnaPoint(
      prep.allNets,
      prep.groundNet,
      prep.internalComps,
      stepSources,
      dtStep,
      history,
      20,
      stepRelays
    );
    lastVoltages = solved.nodeVoltagesV;
    return solved;
  };

  // Phase 1: Bounded warmup settling across `settleCyclesS` (does NOT distort capture dtOut!)
  // When zoomed tightly inside <1 AC cycle (e.g. 0.5 µs/div on a phase-shifted RC/Op-Amp filter),
  // track the actual trigger channel's last-cycle crossing and phase-lock the capture window onto the next edge!
  let warmLastFrame: MnaSolveFrameOutput | null = null;
  let tBase = settleCyclesS;
  const needAcZoomLock = hasAc && totalSpanS < 0.85 / acFreqHz && trigCoupling !== 'GND';
  const trigAssign = chAssignments[trigCh];

  if (settleCyclesS > 0) {
    const ptsPerCycle = needAcZoomLock ? 40 : 28;
    const warmSteps = hasAc
      ? Math.min(220, Math.max(24, Math.ceil(settleCyclesS * acFreqHz * ptsPerCycle)))
      : 48;
    const dtWarm = settleCyclesS / warmSteps;
    const lastCycleStart = Math.max(0, settleCyclesS - 1 / acFreqHz);
    const warmCycleT: number[] = [];
    const warmCycleV: number[] = [];

    for (let w = 0; w < warmSteps; w++) {
      const tW = (w + 1) * dtWarm;
      warmLastFrame = solveScopeStep(tW, w === 0 ? Math.min(dtWarm, 1e-6) : dtWarm, w === warmSteps - 1);
      if (needAcZoomLock && trigAssign && tW >= lastCycleStart - dtWarm * 0.5) {
        warmCycleT.push(tW);
        warmCycleV.push(warmLastFrame.nodeVoltagesV[trigAssign.mnaNet] ?? 0);
      }
    }

    if (needAcZoomLock && warmCycleV.length >= 4) {
      let cMean = 0;
      let cMin = Infinity;
      let cMax = -Infinity;
      for (const v of warmCycleV) {
        cMean += v;
        if (v < cMin) cMin = v;
        if (v > cMax) cMax = v;
      }
      cMean /= warmCycleV.length;
      const condV = trigCoupling === 'AC' ? warmCycleV.map((v) => v - cMean) : warmCycleV;
      const targetLvl =
        config.trigLevelV !== undefined
          ? config.trigLevelV
          : trigCoupling === 'AC'
            ? 0
            : 0.5 * (cMin + cMax);

      let tCross: number | null = null;
      for (let i = 1; i < condV.length; i++) {
        const prev = condV[i - 1];
        const cur = condV[i];
        const hit =
          trigSlope === 'rising'
            ? prev < targetLvl && cur >= targetLvl
            : prev > targetLvl && cur <= targetLvl;
        if (hit) {
          const frac = (targetLvl - prev) / Math.max(Math.abs(cur - prev), 1e-12);
          tCross = warmCycleT[i - 1] + Math.max(0, Math.min(1, frac)) * (warmCycleT[i] - warmCycleT[i - 1]);
          break;
        }
      }

      if (tCross !== null) {
        const captureSpanS = captureSteps * dtOut;
        let tTargetStart = tCross + 1 / acFreqHz - 0.5 * captureSpanS;
        while (tTargetStart <= settleCyclesS + 1e-9) {
          tTargetStart += 1 / acFreqHz;
        }
        const deltaS = tTargetStart - settleCyclesS;
        if (deltaS > 1e-9) {
          const alignSteps = Math.max(4, Math.min(48, Math.ceil(deltaS * acFreqHz * 40)));
          const dtAlign = deltaS / alignSteps;
          for (let a = 0; a < alignSteps; a++) {
            const tA = settleCyclesS + (a + 1) * dtAlign;
            warmLastFrame = solveScopeStep(tA, dtAlign, a === alignSteps - 1);
          }
          tBase = tTargetStart;
        }
      }
    }
  }

  // Phase 2: Exact capture window at fixed `dtOut = totalSpanS / (samplePoints - 1)`
  const rawWaves: Record<1 | 2 | 3 | 4, number[]> = { 1: [], 2: [], 3: [], 4: [] };

  for (let s = 0; s <= captureSteps; s++) {
    let frame!: MnaSolveFrameOutput;
    if (s === 0 && warmLastFrame) {
      frame = warmLastFrame;
    } else if (s === 0) {
      frame = solveScopeStep(0, Math.min(dtSub * 1e-3, 1e-7), true);
    } else {
      for (let sub = 0; sub < subSteps; sub++) {
        const tStep = tBase + (s - 1) * dtOut + (sub + 1) * dtSub;
        frame = solveScopeStep(tStep, dtSub, sub === subSteps - 1);
      }
    }

    for (const ch of [1, 2, 3, 4] as const) {
      const a = chAssignments[ch];
      rawWaves[ch].push(a ? (frame.nodeVoltagesV[a.mnaNet] ?? 0) : 0);
    }
  }

  // 3. Edge trigger alignment AFTER applying trigger channel coupling (DC / AC / GND)!
  const settleIdx = 0;
  const trigRaw = rawWaves[trigCh];
  let trigMean = 0;
  if (trigRaw.length > 0) {
    let sSum = 0;
    for (let i = 0; i < trigRaw.length; i++) sSum += trigRaw[i];
    trigMean = sSum / trigRaw.length;
  }
  const trigWave =
    trigCoupling === 'GND'
      ? trigRaw.map(() => 0)
      : trigCoupling === 'AC'
        ? trigRaw.map((v) => v - trigMean)
        : trigRaw;

  let trigLevel = config.trigLevelV;
  if (trigLevel === undefined) {
    let tMin = Infinity;
    let tMax = -Infinity;
    for (let i = settleIdx; i < trigWave.length; i++) {
      if (trigWave[i] < tMin) tMin = trigWave[i];
      if (trigWave[i] > tMax) tMax = trigWave[i];
    }
    trigLevel = Number.isFinite(tMin) && Number.isFinite(tMax) ? 0.5 * (tMin + tMax) : 0;
  }

  let startIdx = settleIdx;
  let triggered = false;
  const maxStart = Math.max(settleIdx, trigWave.length - samplePoints);
  const halfScreen = Math.floor(samplePoints / 2);
  if (trigCoupling !== 'GND') {
    for (let i = settleIdx + 1; i < trigWave.length; i++) {
      const prev = trigWave[i - 1];
      const cur = trigWave[i];
      const hit =
        trigSlope === 'rising'
          ? prev < trigLevel && cur >= trigLevel
          : prev > trigLevel && cur <= trigLevel;
      if (hit) {
        const candidate = i - halfScreen;
        if (candidate >= settleIdx && candidate <= maxStart) {
          startIdx = candidate;
          triggered = true;
          break;
        }
        // Still record first valid crossing even if near buffer edge
        if (!triggered) {
          startIdx = Math.max(settleIdx, Math.min(maxStart, candidate));
          triggered = true;
        }
      }
    }
  }

  const timesS = Array.from({ length: samplePoints }, (_, i) => i * dtOut);

  // 4. Slice each channel & compute exact RIGOL MEASURE metrics
  const channels = {} as Record<1 | 2 | 3 | 4, SchematicScope2DChannelData>;
  for (const ch of [1, 2, 3, 4] as const) {
    const assign = chAssignments[ch];
    if (!assign) {
      channels[ch] = makeEmptyScopeChannel(ch, samplePoints);
      continue;
    }

    const vals = rawWaves[ch].slice(startIdx, startIdx + samplePoints);
    while (vals.length < samplePoints) vals.push(vals[vals.length - 1] ?? 0);

    const stats = computeTraceStats(vals);
    let freqHz: number | null = null;
    let periodS: number | null = null;
    let dutyPct: number | null = null;

    if (stats.vpp > 0.08) {
      const mid = 0.5 * (stats.max + stats.min);
      const rises: number[] = [];
      let highCount = 0;
      for (let k = 0; k < vals.length; k++) {
        if (vals[k] >= mid) highCount++;
        if (k > 0 && vals[k - 1] < mid && vals[k] >= mid) {
          const frac = (mid - vals[k - 1]) / Math.max(vals[k] - vals[k - 1], 1e-12);
          rises.push((k - 1 + frac) * dtOut);
        }
      }
      if (rises.length >= 2) {
        periodS = (rises[rises.length - 1] - rises[0]) / (rises.length - 1);
        if (periodS > 1e-9) freqHz = 1 / periodS;
        dutyPct = Number(((highCount / vals.length) * 100).toFixed(1));
      }
    }

    const meas = computeRigolWaveformMeasurements({
      channel: ch,
      connected: true,
      sourceLabel: assign.label,
      samplesV: Float32Array.from(vals),
      sampleRateHz: 1 / Math.max(dtOut, 1e-12),
      vpp: stats.vpp,
      vavg: stats.avg,
      vmax: stats.max,
      vmin: stats.min,
      frequencyHz: freqHz,
    });

    const peakSpan = Math.max(Math.abs(stats.max), Math.abs(stats.min), stats.vpp * 0.5);
    const suggestedVScale = snapNearest125(Math.max(0.01, peakSpan / 2.6), RIGOL_125_VSCALES);

    channels[ch] = {
      channel: ch,
      connected: true,
      netId: assign.schNet,
      label: assign.label,
      color: RIGOL_2D_COLORS[ch],
      voltagesV: vals,
      vpp: Number(stats.vpp.toFixed(4)),
      vmax: Number(stats.max.toFixed(4)),
      vmin: Number(stats.min.toFixed(4)),
      vamp: meas.vamp !== null ? Number(meas.vamp.toFixed(4)) : Number(stats.vpp.toFixed(4)),
      vtop: meas.vtop !== null ? Number(meas.vtop.toFixed(4)) : Number(stats.max.toFixed(4)),
      vbase: meas.vbase !== null ? Number(meas.vbase.toFixed(4)) : Number(stats.min.toFixed(4)),
      vrms: Number(stats.rms.toFixed(4)),
      vavg: Number(stats.avg.toFixed(4)),
      freqHz: freqHz !== null ? Number(freqHz.toFixed(2)) : null,
      periodS: periodS !== null ? Number(periodS.toPrecision(5)) : null,
      dutyPct: meas.duty !== null ? Number(meas.duty.toFixed(1)) : dutyPct,
      negDutyPct: meas.negDuty !== null ? Number(meas.negDuty.toFixed(1)) : null,
      posWidthS: meas.posWidth !== null ? Number(meas.posWidth.toPrecision(5)) : null,
      riseTimeS: meas.rise !== null ? Number(meas.rise.toPrecision(5)) : null,
      fallTimeS: meas.fall !== null ? Number(meas.fall.toPrecision(5)) : null,
      suggestedVScale,
    };
  }

  return {
    timesS,
    timeScaleUs,
    totalSpanS: timesS[timesS.length - 1] ?? totalSpanS,
    suggestedTimeScaleUs,
    triggered,
    channels,
    computedAt: now,
  };
}
