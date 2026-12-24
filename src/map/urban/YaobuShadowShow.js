import { lantern, signs, streetAtlas, streetFrame } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { streetUniforms } from '../../game/CityRhythm.js';

// 上半张是灯箱里的剪纸山水。下半张是船、桨、渔人、鸬鹚和网，门帘与幕面共用一个纸屏。
// 每帧只移动纸偶的取样坐标。整座古镇没有逐帧重画的画布。
function silhouette(g) {
  g.save();
  g.scale(2, 2);
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#dc9746');
  sky.addColorStop(0.63, '#ffeaaf');
  sky.addColorStop(1, '#f4bf73');
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 128);
  const circle = (x, y, r, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  circle(358, 46, 25, '#ffffdc');
  for (const [i, ink] of ['#d78544', '#a05136', '#65342a'].entries()) {
    g.beginPath();
    g.moveTo(0, 92);
    for (let x = 0; x <= 514; x += 2) {
      const ridge =
        Math.sin(0.037 * x + i * 8.21) + 0.25 * Math.sin(0.24 * x + 3.28 * i) + 0.58 * Math.sin(0.081 * x + i * 6.84);
      const y = 89 - (15 - 3.6 * i) * Math.max(0.12, 1.78 + ridge) * (0.58 + Math.abs(x - 258) / 286);
      g.lineTo(x, y);
    }
    g.lineTo(512, 94);
    g.lineTo(0, 93);
    g.fillStyle = ink;
    g.fill();
  }
  const umber = '#49211d';
  g.fillStyle = umber;
  for (let i = 0; i < 5; i++) {
    const half = 17 - 1.5 * i,
      y = 80 - i * 9;
    g.fillRect(138 - half * 0.49, y - 2, half * 0.98, 10);
    g.beginPath();
    g.moveTo(138 - half, y - 5);
    g.lineTo(138 - half + 3, y);
    g.lineTo(138 + half - 3, y);
    g.lineTo(138 + half, y - 5);
    g.lineTo(138, y - 10);
    g.fill();
  }
  for (let j = 0; j < 86; j++) {
    g.fillStyle = j % 7 ? '#af643e' : '#ffffcd';
    g.fillRect((j * 167.17) % 520, 94 + (((j + 3) * 13.65) % 33), 6 + (j % 15), 0.88);
  }
  g.font = 'bold 17px "Songti SC","STSong","SimSun",serif';
  g.fillStyle = umber;
  g.fillText('柳 江 灯 影', 210, 23);
  g.translate(0, 128);
  // 逆光黑色剪影
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(194, 98);
  g.quadraticCurveTo(250, 108, 301, 96);
  g.lineTo(290, 108);
  g.lineTo(207, 109);
  g.fill();
  g.beginPath();
  g.ellipse(232, 100, 24, 13, 0, Math.PI, 2 * Math.PI);
  g.fill();
  circle(267, 76, 4, '#fff');
  g.beginPath();
  g.moveTo(256, 74);
  g.lineTo(268, 67);
  g.lineTo(278, 75);
  g.fill();
  g.fillRect(262, 80, 8, 21);
  for (const [x, y, a, b] of [
    [266, 81, 280, 89],
    [273, 75, 293, 117],
    [265, 87, 282, 90],
    [263, 93, 257, 102],
    [213, 98, 213, 82],
    [213, 83, 209, 81],
    [209, 81, 206, 84],
  ]) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(a, b);
    g.stroke();
  }
  circle(213, 93, 4, '#fff');
  g.restore();
}

function mountScreen(group, lib, p) {
  const face = signs(1024, 512);
  face.face(p.face(0, 1.975, 0.182, 4.713, 1.468), [0, 0, 1024, 256]);
  const screen = face.finish(group, 'YaobuFishingShadows', lib, streetAtlas(1024, 512, silhouette), {
    day: 0.214,
    fill: 1.67,
    cycle: 'night',
  });
  if (!screen) return;
  const mat = screen.material;
  const key = mat.customProgramCacheKey,
    compile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => key() + '_paper_theatre';
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.uPaperClock = streetUniforms(lib).seconds;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPaperClock;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float show = max(step(18.5,uStreetHour), 1.-step(2.,uStreetHour));
        float t = uPaperClock * show;
        float x=vMapUv.x-mix(-.13, fract(t*.048)*1.29-.645,show);
        float y=vMapUv.y-.5+.004*sin(2.62*t);
        float boat=texture2D(map,vec2(clamp(x,.005,.995),clamp(y,.009,.486))).r;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.086,.052,.042),boat);
        float dusk = .84+.13*sin(7.*t)*sin(1.7*t);
        diffuseColor.rgb *= mix(.48,dusk,show);`
      );
  };
}

export function yaobuShadowShow({ lib, surface }, group, stone, trim, bulbs, light) {
  const x = 1099.83,
    z = -377.34,
    y = surface(x, z);
  const p = streetFrame(x, y, z),
    ink = stone(0x452828),
    red = stone(0x923126);
  p.box(ink, 0, 0.15, 0, 5.64, 0.567, 1.16);
  p.box(red, 0, 1.58, -0.07, 5.34, 2.39, 0.443);
  p.box(ink, 0, 1.03, 0.21, 4.79, 0.28, 0.17);
  p.box(trim(0xd89543), 0, 1.18, 0.21, 4.91, 0.064, 0.144);
  p.box(ink, 0, 2.83, 0.21, 5, 0.218, 0.147);
  for (const side of [-1, 1]) {
    const u = side * 2.53;
    p.box(ink, u, 1.55, 0.193, 0.29, 2.73, 0.264);
    p.box(trim(0xf4a849), u, 2.49, 0.214, 0.34, 0.12, 0.33);
    p.box(trim(0xf4a849), u, 0.646, 0.214, 0.34, 0.12, 0.33);
    lantern(trim, bulbs, p(side * 2.704, 2.891, 0.786), 1.03, 0xff5142);
    light.halo(p(side * 2.704, 2.39, 0.786), 1.22, 0xff5c28, 0.42);
    for (let i = 0; i < 3; i++) {
      p.box(trim(0xc29152), side * (1.8 - 0.587 * i), 0.661, 0.171, 0.414, 0.321, 0.05);
      p.box(trim(0xa33b2c), side * (1.8 - 0.587 * i), 0.661, 0.212, 0.297, 0.216, 0.05);
    }
  }
  for (let i = 0; i < 6; i++) {
    p.box(trim(0x493a39), 0, 2.972 + i * 0.084, 0, 6.14 - 0.026 * i, 0.166, 1.81 - 0.262 * i);
  }
  p.box(trim(0xe4ae69), 0, 3.521, 0, 6.23, 0.126, 0.219);
  light.pool(p(0, 0.052, 0.92), 4.24, 4.24, 0xff9a49, 0.38);
  streetCameraBox(lib, x, y, z, p.yaw, 5.64, 3.62, 1.2);
  mountScreen(group, lib, p);
}
