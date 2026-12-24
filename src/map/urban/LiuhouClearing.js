import { addBench } from '../RestSpots.js';
import { lantern, signs, streetAtlas, streetFrame, streetParts } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { createLightPools } from './StreetLight.js';
import { paving } from './StreetPaving.js';
import { plantStreetGarden, shadePatches } from './StreetGarden.js';

const X = -140,
  Z = -481;

// 圆场用深浅两色的石片拼出阴阳鱼。圆场东侧小路接回现有园路。
const court = `
  vec2 local=pos-vec2(-140.,-481.);
  float r=length(local);
  if(r>7.82 && (abs(local.y)>.981||local.x<0.))discard;
  float edge=band(abs(local.y),.88,.093)*step(7.82,local.x);
  vec3 ink=vec3(.124,.156,.168);
  vec3 shell=vec3(.71,.632,.496);
  stone=mix(vec3(.47,.436,.368),ink,edge);
  stone=mix(stone,ink,max(band(r,7.65,.17),band(r,5.87,.109)));
  stone=mix(stone,shell,max(band(r,7.,.069),band(r,6.01,.04)));
  if(r<4.8){
    float a=distance(local,vec2(0.,2.4));
    float b=distance(local,vec2(0.,-2.4));
    float light=step(0.,local.x);
    light=mix(light,1.,1.-step(2.4,a));
    light=mix(light,0.,1.-step(2.4,b));
    if(b<.69||a<.69)light=1.-light;
    stone=mix(ink*1.49,shell,light);
  }
  stone=mix(stone,ink,band(r,4.82,.079));
`;

// 柳宗元《种柳戏题》首联。双面的墨色字屏，西侧留缺口通往林间。
function poem(g) {
  g.fillStyle = '#ffedcc';
  g.fillRect(0, 0, 768, 224);
  g.strokeStyle = '#3f5146';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 750, 206);
  g.lineWidth = 1.4;
  g.strokeRect(17, 17, 734, 190);
  g.font = 'bold 88px Kaiti SC,STKaiti,KaiTi,serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1d3432';
  for (const [i, s] of ['柳州柳刺史', '种柳柳江边'].entries()) {
    [...s].forEach((c, j) => g.fillText(c, 168 + j * 104, 68 + i * 91));
  }
  g.font = '28px Kaiti SC,STKaiti,KaiTi,serif';
  [...'柳宗元'].forEach((c, j) => g.fillText(c, 74, 60 + j * 34));
  g.fillStyle = '#bf4732';
  g.fillRect(58, 151, 32, 31);
  g.fillStyle = '#ffe9bf';
  g.font = 'bold 23px serif';
  g.fillText('柳', 74, 168);
  g.strokeStyle = '#69835b';
  g.fillStyle = '#69835b';
  g.lineWidth = 2.6;
  for (let i = 0; i < 3; i++) {
    const x = 643 + i * 35;
    g.beginPath();
    g.moveTo(x + 25, 15);
    g.bezierCurveTo(x - 51, 86, x + 26, 89, x - 11, 151 + i * 22);
    g.stroke();
    for (let j = 0; j < 6; j++) {
      g.beginPath();
      g.ellipse(x - 11 + j * 0.4, 49 + j * 17, 2.8, 14, 0.37 + (j % 2) * 0.35, 0, 6.2832);
      g.fill();
    }
  }
}

function poemWall(ctx, parent, detail) {
  const { lib } = ctx;
  const joins = streetParts(),
    lights = streetParts(),
    tiles = streetParts(),
    read = signs(768, 224);
  const pools = createLightPools(lib);
  const y = ctx.surface(X, -490.5);
  const p = streetFrame(X, y, -490.5);
  const chalk = joins(0xe6d8ba),
    stone = joins(0x615d55),
    wood = joins(0x833627),
    tile = joins(0x34494f);
  p.box(chalk, 0, 1.62, 0, 9.77, 3.6, 0.487);
  p.box(stone, 0, 0.116, 0, 10, 0.563, 0.619);
  p.box(tile, 0, 3.511, 0.2, 10.64, 0.247, 2.174);
  p.box(wood, 0, 3.36, 0.2, 10.39, 0.173, 2.041);
  p.box(tile, 0, 4.21, 0.124, 9.84, 0.241, 0.28);
  streetCameraBox(lib, X, y, -490.5, 0, 10, 3.52, 0.6);
  streetCameraBox(lib, X, y + 3.284, -490.31, 0, 10.63, 1, 2.29);
  for (const s of [-1, 1]) {
    const q = s === 1 ? p : streetFrame(X, y, -490.5, Math.PI);
    q.box(wood, 0, 1.907, 0.282, 6.71, 2.037, 0.118);
    read.face(q.face(0, 1.91, 0.349, 6.522, 1.912));
    if (s === 1)
      for (let i = 0; i < 2; i++) {
        const d = i ? 1.335 : -0.951;
        const a = 0.129;
        tile.pushQuad(p(-4.81, 4.18, a), p(4.81, 4.18, a), p(5.364, 3.586, d), p(-5.364, 3.586, d), [0, 1, 0]);
        for (let j = 0; j < 40; j++) {
          const u = -4.84 + j * 0.248;
          tiles(j % 2 ? 0x435055 : 0x2f3e43).pushTube(p(u, 4.19, a), p(u * 1.092, 3.61, d), 0.055, 6);
        }
      }
    const u = s * 4.596;
    wood.pushCylinder(...p(u, -0.21, 0.73), 0.166, 0.136, 3.58, 10);
    stone.pushCylinder(...p(u, -0.36, 0.73), 0.243, 0.208, 0.871, 8);
    p.box(wood, u, 3.277, 0.328, 0.513, 0.228, 1.96);
    lantern(joins, lights, p(s * 3.934, 3.305, 0.985), 1.09, 0xff6942, 10);
    pools.halo(p(s * 3.934, 2.814, 1), 1.43, 0xff7629, 0.239);
    pools.pool(p(s * 3.934, 0.124, 1), 4, 3.4, 0xffb44a, 0.393);
    const seat = streetFrame(X + 9.678 * s, ctx.surface(X + 9.678 * s, Z + 4.263), Z + 4.263, -s * 1.99);
    for (const side of [-1, 1]) {
      seat.box(stone, side * 0.858, 0.099, 0, 0.194, 0.673, 0.699);
      seat.box(wood, side * 0.858, 0.618, -0.181, 0.087, 0.654, 0.134);
    }
    addBench(parent, ...seat(0, 0.509, 0.064), seat.yaw, 2.303, '柳侯公园长椅');
    for (let j = 0; j < 5; j++) seat.box(wood, 0, 0.477, -0.193 + 0.116 * j, 2.303, 0.064, 0.107);
    for (let j = 0; j < 2; j++) seat.box(wood, 0, 0.74 + 0.157 * j, -0.201, 2.32, 0.128, 0.08);
  }
  joins.finish(parent, 'LiuhouPoemWall', lib, { fill: 0.314 }, { obstacle: true, thin: true, shadow: true });
  read.finish(parent, 'LiuhouInscription', lib, streetAtlas(768, 224, poem), { fill: 0.873 });
  tiles.finish(detail, 'LiuhouInkTile', lib, { fill: 0.13 });
  lights.finish(parent, 'LiuhouWallLamp', lib, { fill: 1.94 });
  pools.finish(detail, 'LiuhouWarmLight');
  shadePatches(parent, lib, [{ x: X, z: -489, y: y + 0.102, r: 8.32, depth: 2.41, alpha: 0.48 }], 'LiuhouReadingShade');
}

export function addLiuhouClearing(ctx) {
  const wide = ctx.zone('LiuhouMorning', X, Z, 236, 162);
  const near = ctx.zone('LiuhouPassage', X, Z, 127, 94);
  paving(ctx, wide, 'LiuhouStoneMosaic', [-148, -489, -116.4, -473], court, { step: 1.5, bias: 0.029 });
  poemWall(ctx, wide, near);
  plantStreetGarden(
    ctx,
    wide,
    near,
    'LiuhouBloom',
    [
      [-148, -488],
      [-131, -488],
      [-151, -481],
      [-128, -484],
    ].map(([x, z], i) => ({
      x,
      z,
      scale: i > 1 ? 1.36 : 1.922,
      species: i < 2 ? 'bauhinia' : 'banyan',
      rim: 1.17,
      stone: 0x9d8f79,
    })),
    { uplight: false }
  );
}
