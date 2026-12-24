import assert from "node:assert/strict";
import test from "node:test";
import { Analyzer } from "../src/core/analyzer.js";
import { BeatDetector, estimateBpm } from "../src/core/beat.js";
import { checkEffect } from "../src/core/effects.js";

const SR = 48000, FFT = 4096;

// FFT output in dB for a signal with energy only around `hz`
function toneDb(hz, db = -20) {
  const out = new Float32Array(FFT / 2).fill(-140);
  const bin = Math.round(hz / (SR / FFT));
  for (let k = bin - 1; k <= bin + 1; k++) out[k] = db;
  return out;
}
const wave = (amp) => Float32Array.from({ length: FFT }, (_, i) => Math.sin(i * 0.05) * amp);

test("a bass tone shows up in bass, not in treble", () => {
  const a = new Analyzer(SR, FFT);
  let r;
  for (let i = 0; i < 60; i++) r = a.process(toneDb(60), wave(0.3), 1 / 60);
  assert.ok(r.bass > 0.8, `bass ${r.bass}`);
  assert.ok(r.treble < 0.05, `treble ${r.treble}`);
  assert.ok(r.spectrum[2] > r.spectrum[60]);
});

test("auto gain: quiet and loud sources both fill the range", () => {
  for (const db of [-50, -10]) {
    const a = new Analyzer(SR, FFT);
    let r;
    for (let i = 0; i < 120; i++) r = a.process(toneDb(1000, db), wave(db === -50 ? 0.01 : 0.5), 1 / 60);
    assert.ok(r.mid > 0.8, `mid ${r.mid} at ${db} dB`);
    assert.ok(r.volume > 0.8, `volume ${r.volume} at ${db} dB`);
  }
});

test("beats at 120 BPM are found and the tempo is estimated", () => {
  const d = new BeatDetector();
  const fps = 60, beats = [];
  for (let i = 0; i < fps * 8; i++) {
    const t = i / fps;
    const phase = t % 0.5; // a kick every 0.5 s
    const level = phase < 1 / fps ? 1 : 0.02 * Math.exp(-phase * 8);
    const r = d.update(new Float32Array(20).fill(level), t);
    if (r.beat) beats.push(t);
  }
  assert.ok(beats.length >= 14 && beats.length <= 17, `found ${beats.length} beats`);
  assert.equal(d.bpm, 120);
});

test("estimateBpm folds into a normal range", () => {
  assert.equal(estimateBpm([0, 1, 2, 3, 4, 5]), 120); // 60 BPM → doubled
  assert.equal(estimateBpm([0, 1]), 0); // too few beats
});

test("checkEffect explains mistakes", () => {
  assert.match(checkEffect({ draw() {} }, "x")[0], /name/);
  assert.match(checkEffect({ name: "X" }, "x")[0], /draw/);
  assert.match(checkEffect({ name: "X", draw() {}, settings: { s: { type: "range", min: 0, max: 1, default: 5 } } }, "x")[0], /between/);
  assert.deepEqual(checkEffect({ name: "X", draw() {} }, "x"), []);
});
