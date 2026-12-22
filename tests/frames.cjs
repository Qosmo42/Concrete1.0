// Frame tests. Plain Node, no packages, works offline.
//   node tests/frames.cjs            check every character against tests/golden.json and check that nothing is cut off
//   node tests/frames.cjs --update   accept the current pictures as the new reference (only after looking at them!)
//   node tests/frames.cjs --quick    the reference check only, skips the slower edge check
'use strict';
const P = require('../pixelfolk.js'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const GOLD = path.join(__dirname, 'golden.json'), update = process.argv.includes('--update'), quick = process.argv.includes('--quick');

// One entry per character and animation. A random character is included per kind, so the dice stay the same too.
const kinds = {
  people: { cast: { ...P.presets, ...P.aliens, kid: P.randomKid('golden'), random: P.random('golden'), alien: P.randomAlien('golden'), 'krag x2.5': { ...P.aliens.krag, giant: 2.5 } },
    anims: P.ANIMS, draw: (c, a, f, d) => P.renderPixels(c, a, f, d) },
  critters: { cast: { ...P.critters, random: P.randomCritter('golden') }, anims: P.CRITTER.ANIMS, draw: (c, a, f, d) => P.critterPixels(c, a, f, d, 48, 72) },
  animals: { cast: { ...P.animals, random: P.randomAnimal('golden') }, anims: P.ANIMAL.ANIMS,
    draw: (c, a, f, d) => { const n = P.animalCell(c); return P.animalPixels(c, a, f, d, n / 2, n * .75, 0, null, n); } },
  flyers: { cast: { ...P.birds, random: P.randomBird('golden') }, anims: P.BIRD.ANIMS, skip: (c, a) => a === 'hang' && c.wings !== 'skin',
    draw: (c, a, f, d) => P.birdPixels(c, a, f, d, 48, a === 'hang' ? P.BIRD.HANG : 72) }
};

const now = {};
for (const [kind, K] of Object.entries(kinds)) for (const [name, c] of Object.entries(K.cast)) for (const [anim, A] of Object.entries(K.anims)) {
  if (K.skip && K.skip(c, anim)) continue;
  const h = crypto.createHash('sha1');
  for (let f = 0; f < A.frames; f++) for (const d of [1, -1]) h.update(Buffer.from(K.draw(c, anim, f, d).buffer));
  now[`${kind}/${name}/${anim}`] = h.digest('hex').slice(0, 16);
}
// Cover every large eye style and jaw without baking a whole giant sheet per preset.
// Front view, blink, turn, then a rotated face with an open mouth.
for (const name of ['boy', 'zombie', 'skeleton', 'grey', 'blorb', 'krag', 'oog', 'yeti']) {
  const h = crypto.createHash('sha1');
  for (const giant of [1.75, 2.5, 4]) {
    const c = { ...(P.presets[name] || P.aliens[name]), giant };
    for (const [anim, f] of [['idle', 16], ['idle', 14], ['idle', 24], ['fall', 3]])
      h.update(P.renderPixels(c, anim, f));
  }
  now[`faces/${name}`] = h.digest('hex').slice(0, 16);
}
let failed = 0;
if (update) { fs.writeFileSync(GOLD, JSON.stringify(now, null, 1) + '\n'); console.log(`wrote ${Object.keys(now).length} references to tests/golden.json`); }
else {
  const old = JSON.parse(fs.readFileSync(GOLD, 'utf8')), changed = [], gone = Object.keys(old).filter(k => !(k in now)), added = Object.keys(now).filter(k => !(k in old));
  for (const k in now) if (k in old && old[k] !== now[k]) changed.push(k);
  console.log(`reference: ${Object.keys(now).length} checks, ${changed.length} changed, ${added.length} new, ${gone.length} missing`);
  for (const k of changed.slice(0, 30)) console.log('  changed', k);
  for (const k of added.slice(0, 10)) console.log('  new    ', k);
  for (const k of gone.slice(0, 10)) console.log('  missing', k);
  if (changed.length || gone.length || added.length) failed++;
}

// Nothing may touch the top, left or right edge of its frame (the bottom row is floor). Spiders hanging on silk are let off the top.
if (!quick) {
  const touch = new Set(); let n = 0;
  const extra = { people: [...Array.from({ length: 12 }, (_, i) => P.randomAlien('edge' + i)), { ...P.aliens.grey, tall: 3.2, head: 1, brain: 1, hat: 'elf', antennae: 'bobbles', back: 'batwings', arms: 'four', giant: 3.3 }],
    critters: Array.from({ length: 8 }, (_, i) => P.randomCritter('edge' + i)), animals: Array.from({ length: 8 }, (_, i) => P.randomAnimal('edge' + i)), flyers: Array.from({ length: 8 }, (_, i) => P.randomBird('edge' + i)) };
  for (const [kind, K] of Object.entries(kinds)) for (const c of [...Object.values(K.cast), ...extra[kind]]) for (const [anim, A] of Object.entries(K.anims)) {
    if (K.skip && K.skip(c, anim)) continue;
    for (let f = 0; f < A.frames; f++) for (const d of [1, -1]) {
      const px = K.draw(c, anim, f, d), N = Math.round(Math.sqrt(px.length / 4)), u = new Uint32Array(px.buffer); n++;
      for (let i = 0; i < N; i++) if ((u[i] && !(kind === 'critters' && anim === 'hang')) || u[i * N] || u[i * N + N - 1]) { touch.add(`${kind}/${c.name}/${anim}`); break; }
    }
  }
  console.log(`edges: ${n} frames, ${touch.size} animations touch the edge`); for (const k of [...touch].slice(0, 20)) console.log('  cut off', k);
  if (touch.size) failed++;
}
process.exit(failed ? 1 : 0);
