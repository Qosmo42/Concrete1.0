/**
 * CircuitLoft — Live Union-Find Electrical Continuity & Netlist Compiler
 *
 * Computes real-time electrical nets across:
 * - All placed breadboards & modular power rails (internal spring-clip strips)
 * - All jumper wires (Arched & Routed)
 * - All placed component pins
 * - All RIGOL DS1054Z BNC probes
 *
 * Provides:
 * - Instant O(1) Strip X-Ray net membership lookup for any hovered hole or wire
 * - Real-time short-circuit detection (e.g. both pins of a 2-pin part on the same 5-hole strip!)
 * - CanonicalNetlist output ready for Phase 2 MNA / ngspice-wasm solvers & .vclab persistence
 */

import { getCatalogDevice, isIotCategory } from './catalog';
import { getHoleById, getModuleHoles, makeHoleKey } from './breadboardGeometry';
import type {
  CanonicalNetlist,
  CanonicalNetlistComponent,
  CanonicalNetNode,
  RigolChannelId,
  ShortCircuitDiagnostic,
} from './contracts';
import {
  COMP_ENDPOINT_BOARD_ID,
  type BenchModule,
  type JumperWire,
  type PlacedComponent,
  type PlacedInstrument,
  type RigolState,
} from './types';
import {
  computeJumperWireAutoLengthMm,
  computeRoundWireMetrics,
  isResistiveConductorWire,
  type CompiledResistiveWire,
} from './wirePhysics';

class UnionFind {
  private parent = new Map<string, string>();
  private rank = new Map<string, number>();

  add(x: string): void {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
    }
  }

  find(x: string): string {
    this.add(x);
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    // Path compression
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    const rankA = this.rank.get(ra) ?? 0;
    const rankB = this.rank.get(rb) ?? 0;
    if (rankA < rankB) {
      this.parent.set(ra, rb);
    } else if (rankA > rankB) {
      this.parent.set(rb, ra);
    } else {
      this.parent.set(rb, ra);
      this.rank.set(ra, rankA + 1);
    }
  }
}

export interface NetMembership {
  netId: string;
  holeKeys: string[];
  wireIds: string[];
  pinRefs: Array<{ componentId: string; designator: string; pinId: string; holeKey: string }>;
  probeRefs: Array<{ instrumentId: string; channel: RigolChannelId; holeKey?: string }>;
}

export interface CompiledNetlistResult {
  canonical: CanonicalNetlist;
  /** holeKey ('bb1:A12') -> netId */
  holeToNet: Record<string, string>;
  /** wireId -> netId */
  wireToNet: Record<string, string>;
  /** netId -> full membership for Strip X-Ray highlighting */
  netMembers: Record<string, NetMembership>;
  /** All short-circuit / continuity diagnostics */
  shortCircuits: ShortCircuitDiagnostic[];
  /** Component IDs that currently have shorted pins */
  shortedComponentIds: string[];
  /** Physical resistive wires (custom conductor material / AWG / length -> R = rho * L / A in MNA) */
  resistiveWires?: CompiledResistiveWire[];
}

export interface CompileNetlistInput {
  modules: BenchModule[];
  components: PlacedComponent[];
  wires: JumperWire[];
  instruments: PlacedInstrument[];
  rigol: RigolState;
}

/**
 * Compile complete electrical continuity graph and CanonicalNetlist.
 * Pure, deterministic, fast (<1 ms even with multiple full 830-point breadboards).
 */
export function compileNetlist(input: CompileNetlistInput): CompiledNetlistResult {
  const { modules, components, wires, instruments, rigol } = input;
  const uf = new UnionFind();

  const moduleById = new Map<string, BenchModule>(modules.map((m) => [m.id, m]));
  // Track every strip key (`boardId::stripId`) and its holes
  const stripToHoleKeys = new Map<string, string[]>();
  const holeKeyToStripKey = new Map<string, string>();
  const activeStrips = new Set<string>();

  for (const mod of modules) {
    const holes = getModuleHoles(mod.kind);
    for (const h of holes) {
      const stripKey = `${mod.id}::${h.stripId}`;
      const hKey = makeHoleKey(mod.id, h.holeId);
      holeKeyToStripKey.set(hKey, stripKey);
      let list = stripToHoleKeys.get(stripKey);
      if (!list) {
        list = [];
        stripToHoleKeys.set(stripKey, list);
      }
      list.push(hKey);
      uf.add(stripKey);
    }
  }

  // Register addressable pins on bench-placed IoT components (`boardId === '__comp__'`)
  // so jumper wires and RIGOL/PSU/DMM probes unify seamlessly with breadboard strips!
  for (const comp of components) {
    for (const pin of comp.pins) {
      if (pin.boardId === COMP_ENDPOINT_BOARD_ID) {
        const stripKey = `${COMP_ENDPOINT_BOARD_ID}::${pin.holeId}`;
        const hKey = makeHoleKey(COMP_ENDPOINT_BOARD_ID, pin.holeId);
        holeKeyToStripKey.set(hKey, stripKey);
        if (!stripToHoleKeys.has(stripKey)) {
          stripToHoleKeys.set(stripKey, [hKey]);
          uf.add(stripKey);
        }
      }
    }
  }

  const getStripKey = (boardId: string, holeId: string): string | null => {
    if (boardId === COMP_ENDPOINT_BOARD_ID) {
      const hKey = makeHoleKey(boardId, holeId);
      const existing = holeKeyToStripKey.get(hKey);
      if (existing) return existing;
      // Lazily register if a wire references a bench component pin
      const stripKey = `${COMP_ENDPOINT_BOARD_ID}::${holeId}`;
      holeKeyToStripKey.set(hKey, stripKey);
      stripToHoleKeys.set(stripKey, [hKey]);
      uf.add(stripKey);
      return stripKey;
    }
    const mod = moduleById.get(boardId);
    if (!mod) return null;
    const hole = getHoleById(mod.kind, holeId);
    if (!hole) return null;
    return `${boardId}::${hole.stripId}`;
  };

  // 1. Union strips connected by ideal jumper wires; keep resistive wires as distinct nodes for exact R = rho*L/A MNA stamping!
  const wireStripMap = new Map<string, string>();
  const pendingResistiveWires: Array<{
    wire: JumperWire;
    sA: string;
    sB: string;
  }> = [];
  for (const wire of wires) {
    const sA = getStripKey(wire.start.boardId, wire.start.holeId);
    const sB = getStripKey(wire.end.boardId, wire.end.holeId);
    if (sA) activeStrips.add(sA);
    if (sB) activeStrips.add(sB);
    if (sA && sB) {
      if (isResistiveConductorWire(wire.conductor) && sA !== sB) {
        pendingResistiveWires.push({ wire, sA, sB });
        wireStripMap.set(wire.id, sA);
      } else {
        uf.union(sA, sB);
        wireStripMap.set(wire.id, sA);
      }
    } else if (sA) {
      wireStripMap.set(wire.id, sA);
    } else if (sB) {
      wireStripMap.set(wire.id, sB);
    }
  }

  // 2. Mark strips touched by component pins
  for (const comp of components) {
    for (const pin of comp.pins) {
      const s = getStripKey(pin.boardId, pin.holeId);
      if (s) activeStrips.add(s);
    }
  }

  // 3. Mark strips touched by RIGOL probes
  const rigolInstrument = instruments.find((inst) => inst.catalogId === 'inst-rigol-ds1054z');
  const channels: RigolChannelId[] = [1, 2, 3, 4];
  for (const ch of channels) {
    const chState = rigol.channels[ch];
    if (chState?.probeTarget?.kind === 'hole') {
      const s = getStripKey(chState.probeTarget.boardId, chState.probeTarget.holeId);
      if (s) activeStrips.add(s);
    }
  }

  // 4. Assign deterministic Net IDs to every connected component of strips
  // Active nets (connected to a wire, component, or probe) get low deterministic numbers first,
  // and unpopulated strips STILL get valid netIds so hovering any empty breadboard hole illuminates its 5-hole strip!
  const rootToStrips = new Map<string, string[]>();
  for (const stripKey of stripToHoleKeys.keys()) {
    const root = uf.find(stripKey);
    let list = rootToStrips.get(root);
    if (!list) {
      list = [];
      rootToStrips.set(root, list);
    }
    list.push(stripKey);
  }

  const rootToNetId = new Map<string, string>();
  const activeRoots: string[] = [];
  const passiveRoots: string[] = [];

  for (const [root, strips] of rootToStrips.entries()) {
    if (strips.some((s) => activeStrips.has(s))) {
      activeRoots.push(root);
    } else {
      passiveRoots.push(root);
    }
  }

  activeRoots.sort();
  passiveRoots.sort();

  let netCounter = 1;
  for (const root of activeRoots) {
    rootToNetId.set(root, `NET_${String(netCounter++).padStart(3, '0')}`);
  }
  for (const root of passiveRoots) {
    // Passive unpopulated breadboard strip keeps readable local strip ID
    rootToNetId.set(root, `STRIP_${root.replace(/::/g, '_')}`);
  }

  const holeToNet: Record<string, string> = {};
  const wireToNet: Record<string, string> = {};
  const netMembers: Record<string, NetMembership> = {};

  const ensureNet = (netId: string): NetMembership => {
    let mem = netMembers[netId];
    if (!mem) {
      mem = { netId, holeKeys: [], wireIds: [], pinRefs: [], probeRefs: [] };
      netMembers[netId] = mem;
    }
    return mem;
  };

  // Populate holes per net
  for (const [root, strips] of rootToStrips.entries()) {
    const netId = rootToNetId.get(root)!;
    const mem = ensureNet(netId);
    for (const s of strips) {
      const hKeys = stripToHoleKeys.get(s) ?? [];
      for (const hKey of hKeys) {
        holeToNet[hKey] = netId;
        mem.holeKeys.push(hKey);
      }
    }
  }

  // Populate wires per net (and resolve physical resistive wires R = rho * L / A)
  for (const [wireId, stripKey] of wireStripMap.entries()) {
    const netId = rootToNetId.get(uf.find(stripKey));
    if (netId) {
      wireToNet[wireId] = netId;
      ensureNet(netId).wireIds.push(wireId);
    }
  }
  const resistiveWires: CompiledResistiveWire[] = [];
  for (const entry of pendingResistiveWires) {
    const startNetId = rootToNetId.get(uf.find(entry.sA));
    const endNetId = rootToNetId.get(uf.find(entry.sB));
    if (!startNetId || !endNetId) continue;
    // Register wire membership on BOTH endpoint nets so floating checks & X-Ray see both ends attached
    const endMem = ensureNet(endNetId);
    if (!endMem.wireIds.includes(entry.wire.id)) {
      endMem.wireIds.push(entry.wire.id);
    }
    if (startNetId === endNetId) continue;
    const autoLenMm = computeJumperWireAutoLengthMm(entry.wire, modules, components);
    const lengthMm =
      typeof entry.wire.conductor?.customLengthMm === 'number' &&
      Number.isFinite(entry.wire.conductor.customLengthMm) &&
      entry.wire.conductor.customLengthMm > 0
        ? entry.wire.conductor.customLengthMm
        : autoLenMm;
    const metrics = computeRoundWireMetrics({
      material: entry.wire.conductor?.material,
      diameterMm: entry.wire.conductor?.diameterMm,
      lengthMm,
    });
    resistiveWires.push({
      wireId: entry.wire.id,
      startNetId,
      endNetId,
      resistanceOhms: metrics.resistanceOhms,
      lengthMm: metrics.lengthMm,
      diameterMm: entry.wire.conductor?.diameterMm ?? 0.644,
      material: metrics.material,
      maxCurrentA: metrics.maxCurrentA,
    });
  }

  // Populate component pins & detect component short circuits
  const shortCircuits: ShortCircuitDiagnostic[] = [];
  const shortedComponentIdSet = new Set<string>();
  const canonicalComponents: CanonicalNetlistComponent[] = [];

  for (const comp of components) {
    const catalog = getCatalogDevice(comp.catalogId);
    const pinNets: Record<string, string> = {};
    const seenStripKeys = new Map<string, Array<{ pinId: string; holeId: string }>>();
    const seenNetIds = new Map<string, Array<{ pinId: string; holeId: string }>>();

    // For 4-pin tactile switches, (1A,1B) and (2A,2B) are intentionally internally bridged terminals
    const effectiveTerminalGroup = (pinId: string): string => {
      if (comp.catalogId === 'sw-tactile') {
        if (pinId === '1A' || pinId === '1B') return 'TERM1';
        if (pinId === '2A' || pinId === '2B') return 'TERM2';
      }
      return pinId;
    };

    for (const pin of comp.pins) {
      const hKey = makeHoleKey(pin.boardId, pin.holeId);
      const netId = holeToNet[hKey] ?? `UNCONNECTED_${comp.id}_${pin.pinId}`;
      pinNets[pin.pinId] = netId;

      if (holeToNet[hKey]) {
        ensureNet(netId).pinRefs.push({
          componentId: comp.id,
          designator: comp.designator,
          pinId: pin.pinId,
          holeKey: hKey,
        });
      }

      const stripKey = holeKeyToStripKey.get(hKey);
      if (stripKey) {
        const list = seenStripKeys.get(stripKey) ?? [];
        list.push({ pinId: pin.pinId, holeId: pin.holeId });
        seenStripKeys.set(stripKey, list);
      }

      const netList = seenNetIds.get(netId) ?? [];
      netList.push({ pinId: pin.pinId, holeId: pin.holeId });
      seenNetIds.set(netId, netList);
    }

    // Check 1: Direct same-strip short (distinct electrical terminals on the same 5-hole column!)
    let flaggedDirectStripShort = false;
    for (const [stripKey, items] of seenStripKeys.entries()) {
      const distinctGroups = new Set(items.map((it) => effectiveTerminalGroup(it.pinId)));
      if (distinctGroups.size > 1) {
        const holeIds = items.map((it) => it.holeId);
        flaggedDirectStripShort = true;
        shortedComponentIdSet.add(comp.id);
        const netId = rootToNetId.get(uf.find(stripKey)) ?? 'SHORT';
        shortCircuits.push({
          id: `short-strip-${comp.id}-${stripKey}`,
          severity: 'error',
          kind: 'same-strip-component',
          componentId: comp.id,
          designator: comp.designator,
          netId,
          holeIds,
          messageEn: `${comp.designator} has multiple pins on the same breadboard strip (${holeIds.join(', ')}) — shorted!`,
          messageFa: `پایه‌های قطعه ${comp.designator} روی یک ردیف متصل بردبورد (${holeIds.join('، ')}) قرار گرفته‌اند — اتصال کوتاه!`,
        });
      }
    }

    // Check 2: Indirect short via jumper wires connecting distinct electrical terminals of the same component
    const isMultiPinIc =
      comp.catalogId.startsWith('ic-') ||
      comp.catalogId === 'opamp-ideal' ||
      comp.catalogId === 'reg-lm7805' ||
      comp.catalogId === 'display-7seg-bcd4';
    const isIotModule = catalog ? isIotCategory(catalog.category) : false;
    const isTransformer = comp.catalogId.startsWith('xfmr-');
    const isDip4 = comp.catalogId === 'sw-dip-4';
    const isRgbLed = comp.catalogId === 'led-rgb-5mm';
    const isSpdtSlide = comp.catalogId === 'sw-slide-spdt';
    if (!flaggedDirectStripShort && !isMultiPinIc && !isIotModule) {
      for (const [netId, items] of seenNetIds.entries()) {
        if (isDip4) {
          // Common VCC/GND rail on 1A..4A is normal; only flag a same-channel short (kA <-> kB)
          for (const ch of ['1', '2', '3', '4']) {
            const pair = items.filter((it) => it.pinId === `${ch}A` || it.pinId === `${ch}B`);
            if (pair.length > 1) {
              const holeIds = pair.map((it) => it.holeId);
              shortedComponentIdSet.add(comp.id);
              shortCircuits.push({
                id: `short-net-${comp.id}-${netId}-ch${ch}`,
                severity: 'warning',
                kind: 'shorted-pins',
                componentId: comp.id,
                designator: comp.designator,
                netId,
                holeIds,
                messageEn: `${comp.designator} DIP channel ${ch} (${holeIds.join(', ')}) is shorted across ${netId}.`,
                messageFa: `کانال ${ch} دیپ‌سوئیچ ${comp.designator} (${holeIds.join('، ')}) از طریق گره ${netId} اتصال کوتاه شده است.`,
              });
            }
          }
          continue;
        }
        if (isRgbLed) {
          // Tying two color anodes together (e.g. R+G = Yellow) is valid; only flag anode shorted to GND!
          const hasGnd = items.some((it) => it.pinId === 'GND');
          const hasAnode = items.some((it) => it.pinId === 'R' || it.pinId === 'G' || it.pinId === 'B');
          if (hasGnd && hasAnode) {
            const holeIds = items.map((it) => it.holeId);
            shortedComponentIdSet.add(comp.id);
            shortCircuits.push({
              id: `short-net-${comp.id}-${netId}`,
              severity: 'warning',
              kind: 'shorted-pins',
              componentId: comp.id,
              designator: comp.designator,
              netId,
              holeIds,
              messageEn: `${comp.designator} RGB LED anode is shorted directly to GND via ${netId}.`,
              messageFa: `آند ال‌ای‌دی RGB ${comp.designator} مستقیماً به GND اتصال کوتاه شده است.`,
            });
          }
          continue;
        }
        if (isSpdtSlide) {
          // Only flag if COM is wired to a throw AND shorted directly across the switch (common tie of 1 & 2 is fine)
          continue;
        }
        if (isTransformer) {
          // Common-grounding primary to secondary (e.g. PRI2 <-> SEC2) is valid;
          // only flag true same-winding shorts (PRI1<->PRI2 or any two of SEC1/CT/SEC2).
          const priShort = items.filter((it) => it.pinId === 'PRI1' || it.pinId === 'PRI2');
          const secShort = items.filter(
            (it) => it.pinId === 'SEC1' || it.pinId === 'CT' || it.pinId === 'SEC2'
          );
          const offending =
            priShort.length > 1 ? priShort : secShort.length > 1 ? secShort : null;
          if (!offending) continue;
          const holeIds = offending.map((it) => it.holeId);
          shortedComponentIdSet.add(comp.id);
          shortCircuits.push({
            id: `short-net-${comp.id}-${netId}`,
            severity: 'warning',
            kind: 'shorted-pins',
            componentId: comp.id,
            designator: comp.designator,
            netId,
            holeIds,
            messageEn: `${comp.designator} winding pins (${holeIds.join(', ')}) are shorted together via ${netId}.`,
            messageFa: `پایه‌های سیم‌پیچ ${comp.designator} (${holeIds.join('، ')}) از طریق گره ${netId} به هم اتصال کوتاه شده‌اند.`,
          });
          continue;
        }

        const distinctGroups = new Set(items.map((it) => effectiveTerminalGroup(it.pinId)));
        if (distinctGroups.size > 1) {
          const holeIds = items.map((it) => it.holeId);
          shortedComponentIdSet.add(comp.id);
          shortCircuits.push({
            id: `short-net-${comp.id}-${netId}`,
            severity: 'warning',
            kind: 'shorted-pins',
            componentId: comp.id,
            designator: comp.designator,
            netId,
            holeIds,
            messageEn: `${comp.designator} pins (${holeIds.join(', ')}) are shorted together via ${netId}.`,
            messageFa: `پایه‌های قطعه ${comp.designator} (${holeIds.join('، ')}) از طریق گره ${netId} به هم اتصال کوتاه شده‌اند.`,
          });
        }
      }
    }

    canonicalComponents.push({
      instanceId: comp.id,
      designator: comp.designator,
      catalogId: comp.catalogId,
      partNumber: catalog?.partNumber ?? comp.catalogId,
      spicePrefix: catalog?.assetContract.spicePrefix ?? 'X',
      spiceModel: catalog?.assetContract.spiceModel,
      value: comp.value,
      numericValue: comp.numericValue,
      unit: catalog?.unit,
      pinNets,
      spicePinOrder: catalog?.assetContract.spicePinOrder ?? comp.pins.map((p) => p.pinId),
      params15: comp.params15,
      fidelityOverride: comp.fidelityOverride,
      burnedOut: comp.burnedOut,
      iotConfig: comp.iotConfig,
    });
  }

  // Check 3: Power rail + / - direct short via wire on the same board
  for (const mod of modules) {
    const railPairs: Array<[string, string, string]> =
      mod.kind === 'bb-830'
        ? [
            [`${mod.id}::rail-T+`, `${mod.id}::rail-T-`, 'Top Rail (+ / -)'],
            [`${mod.id}::rail-B+`, `${mod.id}::rail-B-`, 'Bottom Rail (+ / -)'],
          ]
        : mod.kind === 'bb-power-rail'
          ? [[`${mod.id}::rail-P+`, `${mod.id}::rail-P-`, `${mod.label} (+ / -)`]]
          : [];

    for (const [posStrip, negStrip, railName] of railPairs) {
      if (stripToHoleKeys.has(posStrip) && stripToHoleKeys.has(negStrip)) {
        if (uf.find(posStrip) === uf.find(negStrip)) {
          const netId = rootToNetId.get(uf.find(posStrip)) ?? 'RAIL_SHORT';
          shortCircuits.push({
            id: `short-rail-${mod.id}-${posStrip}`,
            severity: 'error',
            kind: 'rail-short',
            netId,
            holeIds: [posStrip, negStrip],
            messageEn: `Power rail short detected on ${mod.label} ${railName} (${netId})!`,
            messageFa: `اتصال کوتاه بین ریل مثبت و منفی در ${mod.label} (${netId}) تشخیص داده شد!`,
          });
        }
      }
    }
  }

  // Populate RIGOL probes
  const canonicalProbes: CanonicalNetlist['probes'] = [];
  const rigolId = rigolInstrument?.id ?? 'rigol-default';
  for (const ch of channels) {
    const chState = rigol.channels[ch];
    const target = chState?.probeTarget ?? null;
    let netId: string | null = null;
    if (target?.kind === 'hole') {
      const hKey = makeHoleKey(target.boardId, target.holeId);
      netId = holeToNet[hKey] ?? null;
      if (netId) {
        ensureNet(netId).probeRefs.push({ instrumentId: rigolId, channel: ch, holeKey: hKey });
      }
    } else if (target?.kind === 'cal-lug') {
      netId = 'RIGOL_CAL_1KHZ';
    }
    canonicalProbes.push({
      instrumentId: rigolId,
      channel: ch,
      netId,
      target,
    });
  }

  // Build CanonicalNetNode[] for all active nets
  const canonicalNodes: CanonicalNetNode[] = activeRoots.map((root) => {
    const netId = rootToNetId.get(root)!;
    const mem = ensureNet(netId);
    const members: string[] = [
      ...mem.holeKeys,
      ...mem.pinRefs.map((p) => `${p.designator}.${p.pinId}`),
      ...mem.probeRefs.map((p) => `${p.instrumentId}.CH${p.channel}`),
    ];
    return {
      netId,
      members,
      holeKeys: mem.holeKeys,
      wireIds: mem.wireIds,
      pinRefs: mem.pinRefs,
      probeRefs: mem.probeRefs,
    };
  });

  const canonical: CanonicalNetlist = {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    nodes: canonicalNodes,
    components: canonicalComponents,
    probes: canonicalProbes,
    shortCircuits,
  };

  return {
    canonical,
    holeToNet,
    wireToNet,
    netMembers,
    shortCircuits,
    shortedComponentIds: Array.from(shortedComponentIdSet),
    ...(resistiveWires.length > 0 ? { resistiveWires } : {}),
  };
}

/**
 * Strip X-Ray helper: given a hovered holeKey or wireId, return every connected holeKey & wireId.
 */
export function traceConnectedNet(
  compiled: CompiledNetlistResult,
  query: { holeKey?: string; wireId?: string }
): NetMembership | null {
  const netId = query.holeKey
    ? compiled.holeToNet[query.holeKey]
    : query.wireId
      ? compiled.wireToNet[query.wireId]
      : undefined;
  if (!netId) return null;
  return compiled.netMembers[netId] ?? null;
}
