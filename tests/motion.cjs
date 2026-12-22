// Timing is independent of raster output. Exercise the same engine that ships in the kit.
const assert = require('node:assert/strict');
const P = require('../pixelfolk.js');
const families = [
  [{ ...P.presets, ...P.aliens }, P.speeds, (c, v, run) => P.cadence(c, run ? 'run' : 'walk', v)],
  [P.critters, P.critterSpeeds, P.critterCadence],
  [P.animals, P.animalSpeeds, P.animalCadence],
  [P.birds, P.birdSpeeds, P.birdCadence]
];
for (const [cast, speeds, cadence] of families) {
  for (const c of Object.values(cast)) {
    const { walk, run } = speeds(c);
    assert.ok(walk > 0 && run > walk, c.name + ' needs distinct walking and running speeds');
    const fps = cadence(c, walk, false);
    assert.ok(fps > 0 && fps < 21, c.name + ' walk: ' + fps);
    assert.ok(cadence(c, run, true) <= 30);
    // Half the speed should produce the same distance per cycle.
    assert.ok(Math.abs(fps / 2 - cadence(c, walk / 2, false)) < 1e-6);
    assert.ok(cadence(c, -walk, false) === fps);
  }
}
const small = P.presets.santa,
  giant = { ...small, giant: 3 };
const cadence = (c) => P.cadence(c, 'walk', P.speeds(c).walk);
assert.ok(P.speeds(giant).walk > P.speeds(small).walk && cadence(giant) < cadence(small));
assert.ok(P.flapRate(P.birds.eagle) < P.flapRate(P.birds.robin));
console.log('Motion timing passed for all presets');

// The tongue is an asymmetric mark inside the O. Compare its actual pixels
// across quarter-turns to catch a mouth that stays upright as its centre moves.
const frames = P.ANIMS.fall.frames;
for (const [size, tongue] of [[1, 0xc9414e], [1.5, 0xc9414e], [2.5, 0xcd435a]]) for (const dir of [-1, 1]) {
  const turns = Array.from({ length: frames }, (_, f) => {
    const px = P.renderPixels({ ...P.presets.boy, giant: size }, 'fall', f, dir);
    const points = new Set(), n = px.size;
    for (let i = 0; i < n * n; i++) {
      const j = 4 * i;
      if ((px[j] << 16 | px[j + 1] << 8 | px[j + 2]) === tongue) points.add(i);
    }
    assert.ok(points.size, 'missing tongue at frame ' + f);
    return { points, n };
  });
  turns.forEach(({ points, n }, f) => {
    const rotated = new Set();
    for (const i of points) rotated.add((i % n) * n + n - 1 - Math.floor(i / n));
    const next = (f + dir * frames / 4 + frames) % frames;
    assert.deepEqual(rotated, turns[next].points, `mouth rotation at size ${size}, frame ${f}, direction ${dir}`);
  });
}
console.log('Falling mouths rotate in both directions');

// High-contrast mittens make the disappearing-arm bug measurable, even against
// a beard or fur. Allow normal overlap, but no sudden loss of a whole hand.
for (const preset of [P.presets.santa, P.aliens.yeti, P.aliens.grey, P.aliens.blorb]) {
  for (const giant of [1, 2.5]) for (const anim of ['walk', 'run']) for (const dir of [-1, 1]) {
    const config = { ...preset, walk: 'shuffle', hands: 'mittens', handsColor: '#00ffff', giant };
    const visible = Array.from({ length: P.ANIMS[anim].frames }, (_, f) => {
      const px = P.renderPixels(config, anim, f, dir);
      let count = 0;
      for (let i = 0; i < px.length; i += 4)
        if (px[i] === 0 && px[i + 1] === 255 && px[i + 2] === 255) count++;
      return count;
    });
    assert.ok(Math.min(...visible) > Math.max(...visible) / 2,
      `${preset.name} shuffle ${anim}, size ${giant}, direction ${dir}, visible mitten pixels: ${visible}`);
  }
}
console.log('Shuffle arms stay visible through walk and run cycles');
