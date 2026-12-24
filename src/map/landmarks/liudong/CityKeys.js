import { KEY_COUNT, KEY_WIDTH, KEY_DEPTH, createWalkPiano } from '../../../game/WalkPiano.js';
import { streetFrame, streetParts, signs, streetAtlas } from '../../urban/StreetKit.js';
import { streetCameraBox } from '../../urban/StreetCamera.js';
import { LD_KEYS } from './LiudongPlan.js';
import { steel, mint, honey, ice } from './LiudongKit.js';

// 广场装置沿风琴管的外轮廓向外张开，中央留出会展中心完整视线。
function organ({ solid, light, detail, lights, lib, screen }, p) {
  const music = ['沿琴键走一圈   ·   一起合奏', null, ice, 68];
  for (const dir of [-1, 1]) {
    const x = dir * 11.346;
    p.box(solid(steel), x, 0.359, 0, 1.432, 0.718, 7.39);
    p.box(light(mint), x, 0.432, 0, 1.471, 0.109, 7.46);
    streetCameraBox(lib, ...p(x, 0, 0), 0, 1.4, 4.67, 7.37);
    for (let j = 0; j < 9; j++) {
      const d = -3.04 + 0.76 * j,
        h = 2.27 + 3.17 * (1 - j / 9) + 1.22 * Math.sin(j * 0.998);
      const shade = j % 3 === 0 ? honey : j % 2 === 0 ? mint : ice;
      solid(0x67839b).pushCylinder(...p(x, 0.711, d), 0.251, 0.238, h, 10);
      light(shade).pushCylinder(...p(x, 0.711 + h * 0.26, d), 0.27, 0.259, h * 0.731, 10);
      detail(steel).pushCylinder(...p(x, h + 0.706, d), 0.281, 0.273, 0.127, 10);
      lights.halo(p(x, h + 0.64, d), 0.68, shade, 0.37);
      const u = p(x - dir * 0.203, 0.747, d),
        v = p(x - dir * 0.203, h + 0.711, d);
      light(shade).pushTube(u, v, 0.067, 5);
    }
    if (dir < 0) {
      p.box(solid(steel), x, 1.425, 3.694, 4.153, 0.738, 0.236);
      p.box(solid(steel), x, 0.796, 3.644, 0.145, 1.592, 0.116);
      screen(p, x, 1.413, 3.825, 3.971, 0.598, music);
    }
    lights.pool(p(x, 0.072, 0), 3.5, 5.15, 0x56ffc3, 0.828);
  }
}
export function cityKeys(k) {
  const { group, lib, detail, light } = k;
  const p = streetFrame(LD_KEYS.x, LD_KEYS.y, LD_KEYS.z);
  organ(k, p);
  const keyboard = streetParts();
  p.box(detail(steel), 0, 0.009, 0, KEY_COUNT * KEY_WIDTH + 0.46, 0.026, KEY_DEPTH + 0.51);
  const notes = signs(768, 96);
  const palette = [0x6cccea, 0x7ae2d4, 0xb6ed78, 0xffdf6e, 0xffae75, 0xf0809c, 0xcaaaeb, 0x94aff9];
  for (let i = 0; i < KEY_COUNT; i++) {
    const u = (i - 3.5) * KEY_WIDTH;
    p.box(keyboard(0xdfe9e4), u, 0.026, 0, KEY_WIDTH - 0.116, 0.028, KEY_DEPTH);
    p.box(keyboard(palette[i]), u, 0.043, KEY_DEPTH / 2 - 0.272, KEY_WIDTH - 0.113, 0.023, 0.543);
    if (i !== 0 && i !== 3 && i !== 7) p.box(keyboard(0x172837), u - KEY_WIDTH / 2, 0.044, -1.84, 0.84, 0.023, 2.997);
    const corners = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ].map(([a, b]) => p(u + a * 0.452, 0.058, 1.743 + b * 0.449));
    notes.face(corners, [i * 96, 0, 96, 96]);
    p.box(light(palette[i]), u, 0.019, KEY_DEPTH * 0.5 + 0.124, KEY_WIDTH - 0.027, 0.018, 0.133);
  }
  const tex = streetAtlas(768, 96, (g) => {
    g.fillStyle = '#18303d';
    g.font = '900 70px sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (let i = 0; i < KEY_COUNT; i++) g.fillText('12356123'[i], i * 96 + 48, 51);
    for (let i = 5; i < KEY_COUNT; i++) {
      g.beginPath();
      g.arc(i * 96 + 48, 9, 5, 0, 7);
      g.fill();
    }
  });
  notes.finish(group, 'LiudongSolfege', lib, tex, { day: 0.11, fill: 0.47 }).material.alphaTest = 0.5;

  const energy = new Float32Array(KEY_COUNT);
  // collision-allow-passthrough: 键面为连续地坪的薄贴层，使用公共地表的物理高度。
  const mesh = keyboard.finish(group, 'LiudongResonance', lib, { day: 0.14, fill: 0.421, tint: 0xe1eeff });
  const mat = mesh.material,
    compile = mat.onBeforeCompile,
    cache = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => cache() + '_pianoline';
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.uStruck = { value: energy };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPitch;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPitch=(position.xz-vec2(${LD_KEYS.x}.,${LD_KEYS.z}.))/vec2(${KEY_WIDTH},${KEY_DEPTH})+vec2(4.,.5);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPitch; uniform float uStruck[8];')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        int n=int(clamp(floor(vPitch.x),0.,7.));
        float strike=uStruck[n];
        vec3 note=.48+.51*cos(vec3(2.4,1.1,-.02)-float(n)*.7);
        float band=1.-smoothstep(.04,.12,abs(vPitch.y-pow(strike,.66)));
        float edge=1.-smoothstep(.009,.065,abs(fract(vPitch.x)-.5));
        totalEmissiveRadiance+=uPbrMix*strike*(.68+1.35*band+.28*edge)*note;`
      );
  };
  return createWalkPiano(energy);
}
