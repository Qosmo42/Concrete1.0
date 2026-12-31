import { describe, it, expect } from 'vitest';
import { defaultPhase1SignalProvider } from '../src/core/contracts';
import { compileNetlist, traceConnectedNet } from '../src/core/netlist';
import { makeHoleKey } from '../src/core/breadboardGeometry';
import { createDefaultRigolState } from '../src/store/useStudioStore';
import type { BenchModule, JumperWire, PlacedComponent, PlacedInstrument } from '../src/core/types';

function makeBB(id: string, x = 0, z = 0): BenchModule {
  return {
    id,
    kind: 'bb-830',
    catalogId: 'bb-830',
    label: id.toUpperCase(),
    x,
    y: 0,
    z,
    rotationY: 0,
  };
}

describe('netlist — Union-Find continuity, Strip X-Ray & short detection', () => {
  it('merges 5-hole strips and bridges nets across jumper wires & multiple breadboards', () => {
    const bb1 = makeBB('bb1', 0, 0);
    const bb2 = makeBB('bb2', 0.165, 0);
    const wire1: JumperWire = {
      id: 'w1',
      start: { boardId: 'bb1', holeId: 'A10' },
      end: { boardId: 'bb1', holeId: 'F10' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    };
    const wire2: JumperWire = {
      id: 'w2',
      start: { boardId: 'bb1', holeId: 'J10' },
      end: { boardId: 'bb2', holeId: 'T+1' },
      style: 'routed',
      color: 'blue',
      waypoints: [{ x: 0.05, z: -0.02 }],
    };

    const result = compileNetlist({
      modules: [bb1, bb2],
      components: [],
      wires: [wire1, wire2],
      instruments: [],
      rigol: createDefaultRigolState(),
    });

    const netA10 = result.holeToNet[makeHoleKey('bb1', 'A10')];
    const netE10 = result.holeToNet[makeHoleKey('bb1', 'E10')];
    const netF10 = result.holeToNet[makeHoleKey('bb1', 'F10')];
    const netT50 = result.holeToNet[makeHoleKey('bb2', 'T+50')];
    const netIsolated = result.holeToNet[makeHoleKey('bb1', 'A11')];

    expect(netA10).toBe(netE10);
    expect(netA10).toBe(netF10);
    expect(netA10).toBe(netT50);
    expect(netA10).not.toBe(netIsolated);

    // Strip X-Ray trace by hole or wire returns full merged net membership
    const traced = traceConnectedNet(result, { wireId: 'w2' });
    expect(traced).not.toBeNull();
    expect(traced!.holeKeys).toContain(makeHoleKey('bb1', 'C10'));
    expect(traced!.holeKeys).toContain(makeHoleKey('bb1', 'H10'));
    expect(traced!.holeKeys).toContain(makeHoleKey('bb2', 'T+25'));
    expect(traced!.wireIds).toEqual(expect.arrayContaining(['w1', 'w2']));
  });

  it('detects direct same-strip short circuit on a 2-pin component', () => {
    const bb1 = makeBB('bb1');
    const shortedResistor: PlacedComponent = {
      id: 'r1',
      catalogId: 'res-1k',
      designator: 'R1',
      value: '1 kΩ',
      numericValue: 1000,
      rotationDeg: 0,
      pins: [
        { pinId: '1', boardId: 'bb1', holeId: 'A12' },
        { pinId: '2', boardId: 'bb1', holeId: 'E12' }, // Same 5-hole strip!
      ],
    };

    const result = compileNetlist({
      modules: [bb1],
      components: [shortedResistor],
      wires: [],
      instruments: [],
      rigol: createDefaultRigolState(),
    });

    expect(result.shortedComponentIds).toContain('r1');
    expect(result.shortCircuits.some((s) => s.kind === 'same-strip-component' && s.designator === 'R1')).toBe(true);
  });

  it('detects indirect jumper-wire short across component pins and power rail shorts', () => {
    const bb1 = makeBB('bb1');
    const resistor: PlacedComponent = {
      id: 'r1',
      catalogId: 'res-1k',
      designator: 'R1',
      value: '1 kΩ',
      numericValue: 1000,
      rotationDeg: 0,
      pins: [
        { pinId: '1', boardId: 'bb1', holeId: 'E10' },
        { pinId: '2', boardId: 'bb1', holeId: 'E15' },
      ],
    };
    const bypassWire: JumperWire = {
      id: 'w-short',
      start: { boardId: 'bb1', holeId: 'A10' },
      end: { boardId: 'bb1', holeId: 'A15' },
      style: 'arched',
      color: 'yellow',
      waypoints: [],
    };
    const railShortWire: JumperWire = {
      id: 'w-rail',
      start: { boardId: 'bb1', holeId: 'T+1' },
      end: { boardId: 'bb1', holeId: 'T-1' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    };

    const result = compileNetlist({
      modules: [bb1],
      components: [resistor],
      wires: [bypassWire, railShortWire],
      instruments: [],
      rigol: createDefaultRigolState(),
    });

    expect(result.shortedComponentIds).toContain('r1');
    expect(result.shortCircuits.some((s) => s.kind === 'shorted-pins')).toBe(true);
    expect(result.shortCircuits.some((s) => s.kind === 'rail-short')).toBe(true);
  });

  it('maps RIGOL probes to live nets & CAL lug and provides realistic Phase 1 signal waveforms', () => {
    const bb1 = makeBB('bb1');
    const rigolInst: PlacedInstrument = {
      id: 'osc1',
      catalogId: 'inst-rigol-ds1054z',
      label: 'OSC1',
      x: 0,
      y: 0,
      z: -0.17,
      rotationY: 0,
    };
    const rigol = createDefaultRigolState();
    rigol.channels[1].probeTarget = { kind: 'cal-lug', instrumentId: 'osc1' };
    rigol.channels[2].probeTarget = { kind: 'hole', boardId: 'bb1', holeId: 'E10' };

    const result = compileNetlist({
      modules: [bb1],
      components: [],
      wires: [],
      instruments: [rigolInst],
      rigol,
    });

    const p1 = result.canonical.probes.find((p) => p.channel === 1)!;
    const p2 = result.canonical.probes.find((p) => p.channel === 2)!;
    expect(p1.netId).toBe('RIGOL_CAL_1KHZ');
    expect(p2.netId).toBe(result.holeToNet[makeHoleKey('bb1', 'E10')]);

    // Disconnected channel -> true ~0V thermal noise floor (NO fake waveform!)
    const openFrame = defaultPhase1SignalProvider.sampleChannel(3, null, 0.006, 256, 0);
    expect(openFrame.connected).toBe(false);
    expect(openFrame.vpp).toBeLessThan(0.01);
    expect(Math.abs(openFrame.vavg)).toBeLessThan(0.01);

    // 1 kHz CAL lug -> authentic 3.0 Vpp 1 kHz square wave
    const calFrame = defaultPhase1SignalProvider.sampleChannel(1, { kind: 'cal-lug', instrumentId: 'osc1' }, 0.006, 512, 0);
    expect(calFrame.connected).toBe(true);
    expect(calFrame.frequencyHz).toBe(1000);
    expect(calFrame.vpp).toBeGreaterThan(2.8);
    expect(calFrame.vpp).toBeLessThan(3.3);
  });

  it('exempts valid IC wire-ties and transformer common-grounding while still catching real winding & strip shorts', () => {
    const bb1 = makeBB('bb1');
    const ne555: PlacedComponent = {
      id: 'u1',
      catalogId: 'ic-ne555',
      designator: 'U1',
      value: 'NE555',
      rotationDeg: 0,
      pins: [
        { pinId: '1', boardId: 'bb1', holeId: 'E24' },
        { pinId: '2', boardId: 'bb1', holeId: 'E25' },
        { pinId: '3', boardId: 'bb1', holeId: 'E26' },
        { pinId: '4', boardId: 'bb1', holeId: 'E27' },
        { pinId: '5', boardId: 'bb1', holeId: 'F27' },
        { pinId: '6', boardId: 'bb1', holeId: 'F26' },
        { pinId: '7', boardId: 'bb1', holeId: 'F25' },
        { pinId: '8', boardId: 'bb1', holeId: 'F24' },
      ],
    };
    const xfmr: PlacedComponent = {
      id: 't1',
      catalogId: 'xfmr-12-12',
      designator: 'T1',
      value: '1:1 ISO',
      rotationDeg: 0,
      pins: [
        { pinId: 'PRI1', boardId: 'bb1', holeId: 'F16' },
        { pinId: 'PRI2', boardId: 'bb1', holeId: 'F18' },
        { pinId: 'SEC1', boardId: 'bb1', holeId: 'E16' },
        { pinId: 'CT', boardId: 'bb1', holeId: 'E17' },
        { pinId: 'SEC2', boardId: 'bb1', holeId: 'E18' },
      ],
    };

    const validResult = compileNetlist({
      modules: [bb1],
      components: [ne555, xfmr],
      wires: [
        { id: 'w-trg-thr', start: { boardId: 'bb1', holeId: 'D25' }, end: { boardId: 'bb1', holeId: 'G26' }, style: 'arched', color: 'green', waypoints: [] },
        { id: 'w-rst-vcc', start: { boardId: 'bb1', holeId: 'D27' }, end: { boardId: 'bb1', holeId: 'G24' }, style: 'arched', color: 'red', waypoints: [] },
        { id: 'w-xfmr-gnd', start: { boardId: 'bb1', holeId: 'G18' }, end: { boardId: 'bb1', holeId: 'D18' }, style: 'arched', color: 'black', waypoints: [] },
      ],
      instruments: [],
      rigol: createDefaultRigolState(),
    });
    expect(validResult.shortCircuits).toEqual([]);

    // Same-winding transformer short (SEC1 <-> SEC2) MUST still be caught!
    const windingShortResult = compileNetlist({
      modules: [bb1],
      components: [xfmr],
      wires: [
        { id: 'w-sec-short', start: { boardId: 'bb1', holeId: 'A16' }, end: { boardId: 'bb1', holeId: 'A18' }, style: 'arched', color: 'yellow', waypoints: [] },
      ],
      instruments: [],
      rigol: createDefaultRigolState(),
    });
    expect(windingShortResult.shortCircuits.some((s) => s.kind === 'shorted-pins' && s.designator === 'T1')).toBe(true);
  });
});
