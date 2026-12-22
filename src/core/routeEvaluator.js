/**
 * Zero-allocation multi-source route evaluator and v1->v2 patch normalizer.
 *
 * Route formats by input `kind`:
 * - `scalar`:   { source, gate, gateSoftness, curve, gain, invert, min, max }
 * - `notes`:    { source, color, boost }
 * - `waveform`: { source, color, gain }
 */

import { shapeScalar } from '@monquixote/music-viz/signals';

export const ROUTE_PALETTE = [
  '#00f5ff',
  '#ff2a5f',
  '#ffd54f',
  '#38f9d7',
  '#c060ff',
  '#ff8822',
];

export const NOTE_MOTION_MODES = [
  { id: 'alive', label: 'Alive (Auto Breath)' },
  { id: 'arp-16', label: 'Arp 1/16 (Step Hold)' },
  { id: 'arp-8', label: 'Arp 1/8 (Step Hold)' },
  { id: 'pulse-4', label: 'Beat Pump (1/4)' },
  { id: 'pluck', label: 'Pluck Decay' },
  { id: 'flat', label: 'Raw Hold' },
];

export function nextRouteColor(index, fallbackHex = null) {
  if (fallbackHex && /^#[0-9a-fA-F]{6}$/.test(fallbackHex)) return fallbackHex;
  return ROUTE_PALETTE[index % ROUTE_PALETTE.length];
}

export function createDefaultRoute(kind, source = '', colorIndex = 0, defaults = {}) {
  if (kind === 'notes') {
    return {
      source,
      color: nextRouteColor(colorIndex, defaults.color),
      boost: defaults.boost ?? 1.0,
      motion: defaults.motion || 'alive',
    };
  }
  if (kind === 'waveform') {
    return {
      source,
      color: nextRouteColor(colorIndex, defaults.color),
      gain: defaults.gain ?? 1.0,
    };
  }
  return {
    source,
    gate: defaults.gate ?? 0,
    gateSoftness: defaults.gateSoftness ?? 0.08,
    curve: defaults.curve ?? 1,
    gain: defaults.gain ?? 1,
    invert: Boolean(defaults.invert),
    min: defaults.min ?? 0,
    max: defaults.max ?? 1,
  };
}

/**
 * Normalizes either a v2 `{ routes }` patch or a legacy v1 `{ wires, bindings }` patch
 * into a clean `{ routes }` map matching `preset.inputs`.
 */
export function normalizeRoutes(patchObj, preset) {
  const routes = {};
  const inputs = preset?.inputs || [];

  for (const inp of inputs) {
    if (patchObj?.routes && Array.isArray(patchObj.routes[inp.id])) {
      routes[inp.id] = patchObj.routes[inp.id]
        .filter((r) => r && typeof r === 'object')
        .map((r, idx) => createDefaultRoute(inp.kind, r.source || '', idx, r));
      continue;
    }

    // Legacy v1 single-wire / binding compatibility
    const legacyBinding = patchObj?.bindings?.[inp.id];
    const legacyWire = patchObj?.wires?.[inp.id];
    if (inp.kind === 'scalar' && legacyWire?.source) {
      routes[inp.id] = [createDefaultRoute('scalar', legacyWire.source, 0, legacyWire)];
    } else if (legacyBinding) {
      routes[inp.id] = [createDefaultRoute(inp.kind, legacyBinding, 0, inp.defaultWire)];
    } else {
      routes[inp.id] = [];
    }
  }

  return routes;
}

/**
 * Allocates reusable scratch containers for zero-allocation per-frame evaluation.
 */
export function createRouteScratch(preset) {
  const values = {};
  const smooth = {};
  const notes = {};
  const waves = {};
  const routeValues = {};
  const noteTemp = [];
  const notePool = [];
  const wavePool = [];

  for (const inp of preset?.inputs || []) {
    if (inp.kind === 'scalar') {
      values[inp.id] = 0;
      smooth[inp.id] = 0;
      routeValues[inp.id] = [];
    } else if (inp.kind === 'notes') {
      notes[inp.id] = [];
      routeValues[inp.id] = [];
    } else if (inp.kind === 'waveform') {
      waves[inp.id] = [];
      routeValues[inp.id] = [];
    }
  }

  return { values, smooth, notes, waves, routeValues, noteTemp, notePool, wavePool };
}

function evalScalarRoutesAt(engine, list, t) {
  let combined = 0;
  const safeT = Math.max(0, t);
  for (let r = 0; r < list.length; r++) {
    const route = list[r];
    if (!route?.source) continue;
    const raw = engine.getScalar(route.source, safeT, 0);
    const shaped = shapeScalar(raw, route);
    if (shaped > combined) combined = shaped;
  }
  return Math.max(0, Math.min(1, combined));
}

/**
 * Evaluates all multi-source routes at timestamp `t` into `scratch` with zero per-frame allocations
 * (beyond initial one-time slot sizing when new routes are added).
 */
export function evaluateRoutes(engine, preset, routes, t, scratch, context = null) {
  const inputs = preset?.inputs || [];
  let wavePoolIdx = 0;
  let notePoolIdx = 0;

  const bpm = engine.project?.bpm || 120;
  const safeT = Math.max(0, t);
  const beatFloat = context?.timeInfo?.beatFloat ?? (safeT * bpm) / 60;
  const master = context?.master ?? engine.getMaster(t);
  const audioEnergy = master
    ? Math.min(1, (master.low || 0) * 0.4 + (master.mid || 0) * 0.35 + (master.rms || 0) * 0.25)
    : 0.45;
  const beatFrac = beatFloat - Math.floor(beatFloat);

  for (let i = 0; i < inputs.length; i++) {
    const inp = inputs[i];
    const list = routes?.[inp.id] || [];
    const rv = scratch.routeValues[inp.id];
    rv.length = list.length;

    if (inp.kind === 'scalar') {
      let combined = 0;
      for (let r = 0; r < list.length; r++) {
        const route = list[r];
        if (!route?.source) {
          rv[r] = 0;
          continue;
        }
        const raw = engine.getScalar(route.source, t, 0);
        const shaped = shapeScalar(raw, route);
        rv[r] = shaped;
        if (shaped > combined) combined = shaped;
      }
      const curVal = Math.max(0, Math.min(1, combined));
      scratch.values[inp.id] = curVal;
      if (inp.id === 'kick' || inp.id === 'snare') {
        const v1 = evalScalarRoutesAt(engine, list, t - 0.03);
        scratch.smooth[inp.id] = curVal * 0.65 + v1 * 0.35;
      } else {
        const v1 = evalScalarRoutesAt(engine, list, t - 0.045);
        const v2 = evalScalarRoutesAt(engine, list, t - 0.09);
        const v3 = evalScalarRoutesAt(engine, list, t - 0.14);
        scratch.smooth[inp.id] = curVal * 0.34 + v1 * 0.28 + v2 * 0.22 + v3 * 0.16;
      }
    } else if (inp.kind === 'notes') {
      const dst = scratch.notes[inp.id];
      dst.length = 0;
      for (let r = 0; r < list.length; r++) {
        const route = list[r];
        if (!route?.source) {
          rv[r] = 0;
          continue;
        }
        const tmp = engine.getActiveNotes(route.source, t, 0.08, scratch.noteTemp);
        const col = route.color || ROUTE_PALETTE[r % ROUTE_PALETTE.length];
        const boost = route.boost ?? 1.0;
        const motion = route.motion || 'alive';

        let activeArpIdx = -1;
        let arpGateEnv = 1;
        if (motion === 'arp-16' || motion === 'arp-8') {
          const stepsPerBeat = motion === 'arp-16' ? 4 : 2;
          const stepPos = Math.max(0, beatFloat * stepsPerBeat);
          const stepIndex = Math.floor(stepPos);
          const stepFrac = stepPos - stepIndex;
          arpGateEnv = 0.18 + 0.82 * Math.exp(-stepFrac * 3.6);
          if (tmp.length > 1) {
            tmp.sort((a, b) => a.key - b.key);
            const cycle = tmp.length > 2 ? tmp.length * 2 - 2 : tmp.length;
            const pos = stepIndex % cycle;
            activeArpIdx = pos < tmp.length ? pos : cycle - pos;
          } else if (tmp.length === 1) {
            activeArpIdx = 0;
          }
        }

        let maxShapedEnv = 0;
        for (let k = 0; k < tmp.length; k++) {
          const n = tmp[k];
          let shapedEnv = n.env;
          if (motion === 'arp-16' || motion === 'arp-8') {
            shapedEnv = k === activeArpIdx ? n.env * arpGateEnv : n.env * 0.14;
          } else if (motion === 'alive') {
            const age = Math.max(0, n.age || 0);
            const attackPop = Math.exp(-age * 6.5);
            const holdFade = Math.min(1, age / 0.3);
            const beatWave = 0.5 + 0.5 * Math.sin(beatFloat * Math.PI * 2 - (n.key || 0) * 0.55);
            const subWave = 0.5 + 0.5 * Math.sin(beatFloat * Math.PI * 4 + (n.key || 0) * 0.8);
            const sustain = 0.32 + beatWave * 0.28 + subWave * 0.12 + audioEnergy * 0.28;
            shapedEnv = n.env * Math.max(attackPop, (1 - holdFade) + holdFade * sustain);
          } else if (motion === 'pulse-4') {
            shapedEnv = n.env * (0.25 + 0.75 * Math.exp(-beatFrac * 3.2));
          } else if (motion === 'pluck') {
            shapedEnv = n.env * Math.exp(-Math.max(0, n.age || 0) * 4.2);
          }
          shapedEnv = Math.max(0, Math.min(1, shapedEnv));
          if (shapedEnv > maxShapedEnv) maxShapedEnv = shapedEnv;

          let outObj = scratch.notePool[notePoolIdx];
          if (!outObj) {
            outObj = { key: 0, vel: 0, age: 0, dur: 0, env: 0, color: '', boost: 1 };
            scratch.notePool[notePoolIdx] = outObj;
          }
          notePoolIdx++;
          outObj.key = n.key;
          outObj.vel = n.vel;
          outObj.age = n.age;
          outObj.dur = n.dur;
          outObj.env = shapedEnv;
          outObj.color = col;
          outObj.boost = boost;
          dst.push(outObj);
        }
        rv[r] = Math.min(1, maxShapedEnv * (tmp.length > 0 ? 1 : 0));
      }
    } else if (inp.kind === 'waveform') {
      const dst = scratch.waves[inp.id];
      dst.length = 0;
      for (let r = 0; r < list.length; r++) {
        const route = list[r];
        if (!route?.source) {
          rv[r] = 0;
          continue;
        }
        let buf = scratch.wavePool[wavePoolIdx];
        if (!buf) {
          buf = new Float32Array(32);
          scratch.wavePool[wavePoolIdx] = buf;
        }
        wavePoolIdx++;
        engine.getWave(route.source, t, buf);
        const gain = route.gain ?? 1.0;
        let peak = 0;
        for (let k = 0; k < buf.length; k++) {
          const s = buf[k] * gain;
          buf[k] = s;
          const a = Math.abs(s);
          if (a > peak) peak = a;
        }
        dst.push({
          samples: buf,
          color: route.color || ROUTE_PALETTE[r % ROUTE_PALETTE.length],
          gain,
        });
        rv[r] = Math.min(1, peak);
      }
    }
  }

  return scratch;
}
