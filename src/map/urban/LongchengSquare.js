import { streetParts, streetFrame, signs, streetAtlas } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { plantStreetGarden } from './StreetGarden.js';
import { paving } from './StreetPaving.js';
import { addNeighbourhoodShops } from './NeighbourhoodShops.js';
import { streetCameraBox } from './StreetCamera.js';

// 龙城路中山中路口沿街向东。参考《大美柳州》步行街航拍中的树池、相交石环与东侧商业裙楼，
// 不挪动解放南路的红星，亦不改变两条机动车道、下穿口或实际步行路由。
const STONE_CIRCLES = `
  if(pos.x < -554.5 || pos.x > -414.5 || pos.y < 161. || pos.y > 204.
    || (pos.y>196.5 && pos.x>-451.) || (pos.y<171. && pos.x>-449.5))discard;
  float ringsA=max(rings(vec2(-542.83,188.42),12.21),rings(vec2(-522.14,176.26),9.72));
  float ringsB=max(rings(vec2(-499.48,190.53),11.12),rings(vec2(-478.74,172.53),9.37));
  float ringsC=max(rings(vec2(-452.5,183.74),10.65),rings(vec2(-432.26,180.69),6.45));
  float stripe=max(max(band(pos.y,161.85,.47),band(pos.y,200.52,.62)),band(pos.x,-553.5,.46));
  float inlay=max(max(ringsA,ringsB),max(ringsC,stripe));
  stone=mix(vec3(.614,.527,.447),vec3(.245,.143,.119),inlay);
`;

const STEEL = 0x233d47,
  COPPER = 0xc48643,
  LINEN = 0xfae8c3,
  RED = 0xbd3429;
function gallery(ctx, wide, near) {
  const { lib, surface } = ctx;
  const shells = streetParts(),
    fine = streetParts(),
    light = streetParts(),
    illuminated = signs(1280, 288);
  const pools = createLightPools(lib);
  const panel = streetAtlas(1280, 288, (g) => {
    g.fillStyle = '#912723';
    g.fillRect(0, 0, 1280, 288);
    for (let i = 0; i < 68; i++) {
      g.fillStyle = i % 2 ? '#c9351e' : '#bc301e';
      g.fillRect(i * 19, 14, 19, 260);
    }
    g.strokeStyle = '#ffb570';
    g.lineWidth = 5;
    g.strokeRect(12, 14, 1255, 260);
    for (const x of [137, 1143]) {
      for (const size of [114, 83, 52, 21]) {
        g.beginPath();
        g.arc(x, 144, size * 0.8, 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.fillStyle = '#fff1ca';
    g.textAlign = 'center';
    g.font = '900 138px "Songti SC",serif';
    g.fillText('龙 城 广 场', 640, 172);
    g.font = '700 38px "PingFang SC",sans-serif';
    g.fillText('中 山 中 路     ·     五 星 商 圈', 640, 233);
  });
  // 东南侧裙房，沿真实西北转角贴设连续雨棚和红色楣板。下方不增加立柱。
  const a = Math.atan2(-20, -32);
  const p = streetFrame(-543.04, -2.05, 210.88, a);
  p.box(shells(STEEL), 0, 6.7, 0.357, 36.85, 3.34, 0.68);
  for (let i = 0; i < 74; i++) p.box(shells(i % 2 ? 0xbc3026 : RED), -17.89 + i * 0.49, 6.61, 0.808, 0.51, 2.85, 0.44);
  for (const y of [5.06, 8.18]) p.box(shells(LINEN), 0, y, 0.887, 36.7, 0.202, 0.67);
  p.box(shells(COPPER), 0, 4.864, 1.74, 35.93, 0.287, 3.54);
  p.box(light(0xffdd91), 0, 4.688, 3.421, 35.7, 0.065, 0.092);
  for (let u = -17; u <= 17; u += 2) {
    p.box(fine(STEEL), u, 4.652, 1.85, 0.083, 0.135, 3.46);
    fine(STEEL).pushTube(p(u, 4.798, 3.33), p(u, 6, 0.519), 0.046, 5);
    p.box(light(0xffe58a), u, 4.557, 1.8, 0.187, 0.078, 0.182);
  }
  illuminated.face(p.face(0, 6.57, 1.061, 12.93, 2.825));
  streetCameraBox(lib, ...p(0, 4.5, 1.86), a, 36.1, 0.556, 3.41);
  for (let j = 0; j < 6; j++) {
    const u = (j - 2.5) * 5.92;
    pools.halo(p(u, 4.626, 3.452), 0.965, 0xf9a255, 0.21);
    pools.pool(p(u, 0.192, 2.714), 5.34, 3.9, 0xffb259, 0.216, a);
  }
  // 面向北方的檐下街铺。雨棚高度与写字楼首层窗台错开。
  const row = ['books', 'tea', 'bakery', 'workshop', 'photo', 'grocery'];
  addNeighbourhoodShops(
    near,
    lib,
    row.map((style, i) => {
      const x = -490.35 - i * 6.52,
        z = 200.963;
      return { style, x, y: surface(x, z - 1) - 0.073, z, yaw: Math.PI, width: 6.51 };
    }),
    'LongchengGallery'
  );
  const cornice = streetFrame(-506.8, -1.44, 200.89, Math.PI);
  cornice.box(shells(STEEL), 0, 4.574, 0.366, 39.76, 0.481, 0.751);
  cornice.box(light(0xffaf55), 0, 4.488, 0.755, 39.66, 0.035, 0.066);
  // 与北侧商场同斜率的通长遮檐，嵌入深色基座的石花池和木质坐凳。
  const shade = streetFrame(-506.65, -2.15, 157.48, Math.atan2(-3.3, 76.7));
  const beds = [];
  for (let j = 0; j < 8; j++) {
    const u = -32.5 + j * 9.3;
    shade.box(shells(j % 2 ? 0x28615c : 0x205350), u, 5.313, 1.78, 9.246, 0.337, 3.696);
    shade.box(shells(COPPER), u, 5.196, 3.62, 9.247, 0.16, 0.13);
    shade.box(light(0xffbe6e), u, 5.018, 3.39, 9.071, 0.057, 0.05);
    for (const v of [-3.53, 0, 3.53]) {
      fine(STEEL).pushTube(shade(u + v, 6.99, 0.14), shade(u + v, 5.41, 3.53), 0.042, 6);
      shade.box(fine(LINEN), u + v, 5.076, 1.82, 0.107, 0.088, 3.55);
    }
    const [x, , z] = shade(u, 0, 5.77);
    if (j !== 4)
      beds.push({
        x,
        z,
        rim: 1.43,
        scale: 1.57 + (j % 3) * 0.157,
        bench: j % 2 === 0,
        species: j % 3 ? 'banyan' : 'bauhinia',
      });
  }
  streetCameraBox(lib, ...shade(0, 5, 1.88), shade.yaw, 75, 0.62, 3.66);
  // 中心大榕树与第一道铺装环同心。
  beds.push({ x: -542.83, z: 188.42, scale: 2.86, sy: 2.13, rim: 3.33, bench: true, species: 'banyan' });
  plantStreetGarden(ctx, wide, near, 'LongchengSquareTrees', beds);
  shells.finish(wide, 'LongchengCanopies', lib, { fill: 0.409, cycle: 'late' }, { shadow: true });
  fine.finish(near, 'LongchengBraces', lib, { fill: 0.37 });
  light.finish(wide, 'LongchengTrim', lib, { fill: 2.64, cycle: 'late' });
  illuminated.finish(wide, 'LongchengLetters', lib, panel, { fill: 1.26, cycle: 'late' });
  pools.finish(near, 'LongchengShine');
}

export function addLongchengSquare(ctx) {
  const wide = ctx.zone('LongchengSquare', -496, 185, 1010, 584);
  const near = ctx.zone('LongchengShops', -496, 185, 202);
  gallery(ctx, wide, near);
  paving(ctx, wide, 'LongchengStone', [-555, 160, -414, 205], STONE_CIRCLES, {
    step: 1.213,
    level: (x, z) => {
      const base = ctx.surface(x, z);
      // 旧步径在西口与广场石材交接。步径自身在道路边坡上，地形采样会偏低。
      const dz = Math.abs(z - (192.8 - Math.max(0, x + 547.5) * 0.1414));
      if (x > -491 || dz > 8.2) return base;
      const crest = -1.875 + (x + 548) * 0.01367;
      return Math.max(base, crest - 0.162 * Math.max(0, dz - 7.1));
    },
  });
  lineAvenue(ctx);
}

// 行道树位于两列实测车道外侧，地下街入口、过街口、学校出入口、风情港引桥一带留空。
function lineAvenue(ctx) {
  const { collision, surface } = ctx;
  const wide = ctx.zone('LongchengRoad', -571, -50, 1195, 715);
  const near = ctx.zone('LongchengTreePits', -571, -50, 452, 336);
  const sites = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 46; i++) {
      const z = -292 + i * 10.63 + side * 0.787;
      if ([-215, -72, 83, 106, 151, 177].some((k) => Math.abs(k - z) < (k === 106 || k === 151 ? 5.2 : 9.9))) continue;
      const median = -566.273 - 0.0461 * z;
      for (const offset of [14.99, 16.67, 13.18]) {
        const x = median + side * offset;
        if (collision.isPointInsideAnyBuilding(x, z, 2.57) || collision.isPointBlockedByWallSegs(x, z, 2.3)) continue;
        const y = surface(x, z);
        if (Math.abs(y - ctx.mapCtx.sampleHeight(x, z)) > 0.51) continue;
        sites.push({ x, y, z, sx: 1.76 + 0.16 * (i % 3), sy: 1.4 + 0.11 * (i % 4), sz: 1.96 + 0.11 * (i % 3) });
        break;
      }
    }
  }
  plantStreetGarden(ctx, wide, near, 'LongchengBoulevard', sites, { uplight: false, castShadow: false });
}
