import test from 'node:test';
import assert from 'node:assert/strict';

import { extractSignals, SignalEngine } from '@monquixote/music-viz/signals';
import { generateDemoProject } from '../src/core/demoGenerator.js';
import { autoMapSignals } from '../src/core/autoPatch.js';
import { createRouteScratch, evaluateRoutes, normalizeRoutes } from '../src/core/routeEvaluator.js';
import { PRESETS } from '../src/presets/index.js';
import { PALETTE_PRESETS } from '../src/core/palettes.js';

test('demo generator + extractSignals + multi-source autoMapSignals work for all 6 presets', async () => {
  assert.equal(PRESETS.length, 6);
  const demo = generateDemoProject();
  assert.ok(demo.dawprojectBytes.byteLength > 1000);
  assert.ok(demo.masterWavBytes.byteLength > 10000);
  assert.ok(demo.vocalWavBytes.byteLength > 10000);

  const { bundle, analysis } = await extractSignals({
    dawproject: demo.dawprojectBytes,
    masterWav: demo.masterWavBytes,
    extraStems: { vocals: demo.vocalWavBytes },
    includeWaves: true,
    fps: 60,
  });

  assert.equal(bundle.project.bpm, 128);
  assert.equal(bundle.markers.length, 4);
  assert.ok(analysis && analysis.frameCount > 800);

  const engine = new SignalEngine(bundle);

  for (const preset of PRESETS) {
    const { routes } = autoMapSignals(bundle, preset);
    const scratch = createRouteScratch(preset);
    const out = evaluateRoutes(engine, preset, routes, 9.0, scratch);

    for (const inp of preset.inputs) {
      assert.ok(Array.isArray(routes[inp.id]) && routes[inp.id].length >= 1, `preset "${preset.id}" should auto-bind "${inp.id}"`);
      if (inp.kind === 'scalar') {
        assert.ok(Number.isFinite(out.values[inp.id]), `input "${inp.id}" should yield finite scalar`);
        assert.ok(out.values[inp.id] >= 0 && out.values[inp.id] <= 1);
        assert.ok(Number.isFinite(out.smooth[inp.id]), `input "${inp.id}" should yield finite smoothed scalar`);
        assert.ok(out.smooth[inp.id] >= 0 && out.smooth[inp.id] <= 1);
      } else if (inp.kind === 'notes') {
        assert.ok(Array.isArray(out.notes[inp.id]));
      } else if (inp.kind === 'waveform') {
        assert.ok(Array.isArray(out.waves[inp.id]) && out.waves[inp.id][0].samples.length === 32);
      }
    }

    // Lead notes should auto-bind BOTH melodic MIDI tracks with distinct colors!
    const leadRoutes = routes.leadNotes;
    assert.ok(leadRoutes.length >= 2, `preset "${preset.id}" should auto-bind multiple melodic MIDI tracks`);
    assert.notEqual(leadRoutes[0].color, leadRoutes[1].color);
    const leadActive = out.notes.leadNotes;
    assert.ok(leadActive.length >= 2, 'multiple colored notes should be active during Drop');
    assert.ok(leadActive.every((n) => typeof n.color === 'string' && n.color.startsWith('#')));
  }
});

test('multi-source scalar combining + v1 to v2 patch normalizeRoutes compatibility', async () => {
  const demo = generateDemoProject();
  const { bundle } = await extractSignals({
    dawproject: demo.dawprojectBytes,
    masterWav: demo.masterWavBytes,
    fps: 60,
  });
  const engine = new SignalEngine(bundle);
  const preset = PRESETS[0];

  // Combine two scalar routes onto kick via max
  const customRoutes = {
    ...autoMapSignals(bundle, preset).routes,
    kick: [
      { source: 'master:kick', gate: 0, gateSoftness: 0.08, curve: 1, gain: 0.3, invert: false, min: 0, max: 1 },
      { source: 'master:rms', gate: 0, gateSoftness: 0.08, curve: 1, gain: 1.0, invert: false, min: 0, max: 1 },
    ],
  };
  const scratch = createRouteScratch(preset);
  const out = evaluateRoutes(engine, preset, customRoutes, 9.0, scratch);
  assert.ok(out.values.kick >= out.routeValues.kick[0]);
  assert.ok(out.values.kick >= out.routeValues.kick[1]);

  // Legacy v1 patch format upgrades cleanly
  const legacyV1 = {
    schemaVersion: 1,
    wires: { kick: { source: 'master:kick', gate: 0.1, gain: 1.2 } },
    bindings: { leadNotes: 'track:d_lead:notes' },
  };
  const upgraded = normalizeRoutes(legacyV1, preset);
  assert.equal(upgraded.kick.length, 1);
  assert.equal(upgraded.kick[0].source, 'master:kick');
  assert.equal(upgraded.kick[0].gate, 0.1);
  assert.equal(upgraded.leadNotes.length, 1);
  assert.equal(upgraded.leadNotes[0].source, 'track:d_lead:notes');
  assert.equal(upgraded.leadNotes[0].motion, 'alive');
});

test('MIDI note motion modes modulate held notes and step arp chords deterministically', () => {
  const heldNotes = [
    { key: 60, vel: 0.9, t: 0, dur: 8 },
    { key: 64, vel: 0.9, t: 0, dur: 8 },
    { key: 67, vel: 0.9, t: 0, dur: 8 },
  ];
  const fakeBundle = {
    fps: 60,
    duration: 8,
    project: { bpm: 120 },
    catalog: [{ id: 'held:notes', kind: 'notes', label: 'Held Pad' }],
    data: {
      pulses: {},
      notes: { 'held:notes': heldNotes },
      curves: {},
      streams: {},
      waves: {},
      clipRanges: {},
    },
    master: null,
  };
  const engine = new SignalEngine(fakeBundle);
  const preset = {
    id: 'test-notes',
    inputs: [{ id: 'leadNotes', label: 'Notes', kind: 'notes' }],
  };
  const scratch = createRouteScratch(preset);

  // 'flat' keeps raw held env at 1.0
  const flatRoutes = { leadNotes: [{ source: 'held:notes', color: '#00f5ff', boost: 1, motion: 'flat' }] };
  const flatOut = evaluateRoutes(engine, preset, flatRoutes, 1.0, scratch);
  assert.ok(flatOut.notes.leadNotes.every((n) => n.env === 1));

  // 'alive' modulates held notes over time (not flat 1.0)
  const aliveRoutes = { leadNotes: [{ source: 'held:notes', color: '#00f5ff', boost: 1, motion: 'alive' }] };
  const alive1 = evaluateRoutes(engine, preset, aliveRoutes, 1.0, scratch).notes.leadNotes.map((n) => n.env);
  const alive2 = evaluateRoutes(engine, preset, aliveRoutes, 1.25, scratch).notes.leadNotes.map((n) => n.env);
  assert.ok(alive1.some((e) => e < 0.99), 'alive mode should breathe below 1.0 during long holds');
  assert.ok(alive1.some((e, i) => Math.abs(e - alive2[i]) > 0.05), 'alive mode should vary across beat phase');

  // 'arp-16' steps up-down through held chord on consecutive 16th notes (0.125s at 120 BPM)
  const arpRoutes = { leadNotes: [{ source: 'held:notes', color: '#ff2a5f', boost: 1, motion: 'arp-16' }] };
  const step0 = evaluateRoutes(engine, preset, arpRoutes, 0.01, scratch).notes.leadNotes.map((n) => ({ k: n.key, e: n.env }));
  const step1 = evaluateRoutes(engine, preset, arpRoutes, 0.135, scratch).notes.leadNotes.map((n) => ({ k: n.key, e: n.env }));
  const active0 = step0.find((n) => n.e > 0.5);
  const active1 = step1.find((n) => n.e > 0.5);
  assert.ok(active0 && active1, 'arp-16 should highlight one active note per step');
  assert.notEqual(active0.k, active1.k, 'arp-16 should advance to a different chord note on the next 16th');
  assert.ok(step0.filter((n) => n.e < 0.2).length === 2, 'inactive held chord notes should keep soft ghost glow');
});

test('palette presets define valid 3-color themes', () => {
  assert.ok(PALETTE_PRESETS.length >= 8);
  const hexRe = /^#[0-9a-fA-F]{6}$/;
  for (const pal of PALETTE_PRESETS) {
    assert.ok(pal.id && pal.name);
    assert.match(pal.accent, hexRe);
    assert.match(pal.accent2, hexRe);
    assert.match(pal.bg, hexRe);
  }
});
