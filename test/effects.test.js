// Checks every file in /effects: it must load, pass the effect check and draw a few frames without errors.
// Runs with `npm test` and on every pull request.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkEffect, settingValues } from "../src/core/effects.js";
import { themeColors } from "../src/core/palette.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "effects");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));

// a canvas context that accepts every call and draws nothing
const fakeCtx = () =>
  new Proxy(
    {},
    {
      get: (t, k) => (k in t ? t[k] : typeof k === "string" && /^(create\w*Gradient|createPattern)$/.test(k) ? () => ({ addColorStop() {} }) : k === "measureText" ? () => ({ width: 10 }) : () => {}),
      set: (t, k, v) => ((t[k] = v), true),
    },
  );

function frames(effect, n) {
  const theme = themeColors("ink");
  const state = {};
  const values = settingValues(effect);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / 60;
    const level = 0.5 + 0.5 * Math.sin(i);
    out.push({
      width: 800, height: 450, time: t, dt: 1 / 60,
      spectrum: Float32Array.from({ length: 64 }, (_, k) => Math.abs(Math.sin(i * 0.3 + k * 0.2))),
      waveform: Float32Array.from({ length: 2048 }, (_, k) => Math.sin(k * 0.05 + i) * level),
      bass: level, mid: 1 - level, treble: 0.3, volume: level,
      beat: i % 15 === 0, beatStrength: 0.7, beatPulse: (15 - (i % 15)) / 15, bpm: 120,
      colors: theme.colors, color: theme.color, settings: values, state,
    });
  }
  return out;
}

for (const file of files) {
  const id = file.slice(0, -3);
  test(`effects/${file}`, async () => {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    const effect = mod.default;
    assert.deepEqual(checkEffect(effect, id), [], "the effect check found problems");
    if ((effect.type ?? "2d") === "2d") {
      const ctx = fakeCtx();
      const list = frames(effect, 120);
      effect.setup?.(ctx, list[0]);
      for (const f of list) effect.draw(ctx, f);
    }
  });
}

test("file names are simple", () => {
  for (const f of files) assert.match(f, /^_?[a-z0-9]+(-[a-z0-9]+)*\.js$/, `${f}: use lowercase letters, numbers and dashes, like my-effect.js`);
});
