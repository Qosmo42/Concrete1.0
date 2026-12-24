import * as THREE from 'three';

/**
 * 全城 2F–30F 住宅开窗与幕墙塔楼真 3D 视差室内材质（WindowInteriorMaterial — Anime-Harmonized Parallax Interior Mapping）
 *
 * +0 三角面 / +0 Draw Calls：与新海诚 × 绝区零清透三渲二建筑和谐统一，
 * 为全城实体墙开窗与高层幕墙赋予 8 类温馨居住与办公空间纵深（BAY_W = 3.4, STORY = 3.15, DEPTH = 3.2）：
 *  0) 2700K 暖色客厅（温暖吸顶灯 + 后墙风景挂画 + 沙发剪影 + 窗边半透纱帘）
 *  1) 3400K 温馨书房/卧室（暖金台灯光晕 + 木书架 + 半拉水平百叶帘）
 *  2) 深夜电视客厅（标志性 6500K 靛青冷蓝电视屏光映照后墙与天花）
 *  3) 广西民居防盗网窗台（fwidth 抗锯齿纤细防盗网 + 绿植盆栽剪影 + 室内暖光）
 *  4) 3600K 餐厨暖厅（清爽白砖墙 + 木吊柜 + 橱下柔和暖白灯带）
 *  5) 5200K 现代写字楼层（嵌入式荧光格栅顶灯 + 轻隔断 + 工位微光，高层/冷色幕墙自动加权）
 *  6) 柔和布帘透光暖房（褶皱布帘半拉，2800K 暖光透过织物柔和漫出）
 *  7) 休眠深邃未开灯室（清透深靛暗室 + 建筑级新海诚晴空/晚霞菲涅尔反射，绝不死黑）
 *
 * 顶点属性：position、normal、color（线性玻璃色调）、aBase（建筑基底高度，缺失时安全回退 0.0）。
 * 完整支持：昼/黄昏(~38%)/夜(~56%) 多色温有机开灯与 HDR 微泛光（1.18–1.42）、纯白模（#d6dde4）、
 * Three.js 距离雾、水平天窗保护（零 NaN）与 AnimeOutlinePass 玻璃豁免（isAnimeGlass）。
 */

let _mat = null;

const SKY_PRESETS = Object.freeze({
  day: Object.freeze({
    sky: new THREE.Color(0x74bcf6).convertSRGBToLinear(),
    horizon: new THREE.Color(0xeef7ff).convertSRGBToLinear(),
    sunDir: new THREE.Vector3(0.52, 0.72, 0.46).normalize(),
  }),
  sunset: Object.freeze({
    sky: new THREE.Color(0x6d6cae).convertSRGBToLinear(),
    horizon: new THREE.Color(0xffb076).convertSRGBToLinear(),
    sunDir: new THREE.Vector3(-0.78, 0.24, 0.58).normalize(),
  }),
  night: Object.freeze({
    sky: new THREE.Color(0x112140).convertSRGBToLinear(),
    horizon: new THREE.Color(0x263e6a).convertSRGBToLinear(),
    sunDir: new THREE.Vector3(-0.35, 0.68, -0.64).normalize(),
  }),
});

const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _tmpFogColor = new THREE.Color();

const vertexShader = /* glsl */ `
attribute float aBase;
attribute vec3 color;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vTint;
varying float vBase;
#include <fog_pars_vertex>

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vTint = color;
  vBase = aBase;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
uniform float uNight;
uniform float uSunset;
uniform float uPbrMix;
uniform float uOccupiedWindows;
uniform vec3 uSkyTint;
uniform vec3 uHorizonTint;
uniform vec3 uSunDir;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vTint;
varying float vBase;
#include <fog_pars_fragment>

float h11(float x) { return fract(sin(x * 127.1 + 31.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 lin(vec3 c) { return pow(max(c, vec3(1e-5)), vec3(2.2)); }
float sInv(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }

const float BAY_W = 3.4;
const float STORY = 3.15;
const float DEPTH = 3.2;
const float CEIL_H = 2.84;

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  float vn = max(dot(V, N), 0.06);
  float fres = pow(max(1.0 - vn, 1e-4), 3.0);

  // 水平玻璃保护（天窗/窗盒上下封盖）：杜绝 T = 0 造成 NaN
  vec2 horizN = vec2(N.x, N.z);
  float horizLen = length(horizN);
  if (horizLen < 0.35) {
    vec3 skyR = mix(uHorizonTint, uSkyTint, clamp(V.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 skyGlass = mix(vTint * 0.72, skyR, 0.50 + 0.42 * fres);
    skyGlass *= mix(1.05, 0.36, uNight);
    if (uPbrMix < 0.999) {
      vec3 clayTop = lin(vec3(0.839, 0.867, 0.894));
      skyGlass = mix(clayTop, skyGlass, clamp(uPbrMix, 0.0, 1.0));
    }
    gl_FragColor = vec4(skyGlass, 1.0);
    #include <fog_fragment>
    return;
  }

  vec3 T = vec3(N.z / horizLen, 0.0, -N.x / horizLen);
  float vu = dot(V, T);
  float vy = V.y;

  // 楼层与开间坐标（aBase 缺失时安全默认 0.0）
  float u = dot(vWorld.xz, T.xz);
  float hRel = vWorld.y - vBase;
  float floorIdx = floor(hRel / STORY);
  float hf = hRel - floorIdx * STORY;
  float bayI = floor(u / BAY_W);
  float bx = u - bayI * BAY_W;

  // 抗锯齿导数与远景高频衰减（远景塔楼丝滑无闪烁）
  float px = max(fwidth(u) * 1.15, 1e-4);
  float py = max(fwidth(hRel) * 1.15, 1e-4);
  float detailFade = 1.0 - smoothstep(0.055, 0.22, max(px, py));
  float fineFade = 1.0 - smoothstep(0.025, 0.10, max(px, py));

  // 稳定单间哈希（同一立面同一房格 100% 恒定零接缝）
  float faceId = floor((atan(N.z, N.x) + 3.14159265) * 1.2732);
  float wallSlice = floor(dot(vWorld.xz, N.xz) * 0.18 + 0.371);
  float baseSlice = floor(vBase * 0.5 + 0.37);
  vec2 roomKey = vec2(bayI + faceId * 19.3 + wallSlice * 4.7, floorIdx + baseSlice * 7.3);

  float rArch = h21(roomKey);
  float rLit = h21(roomKey * 1.63 + vec2(17.1, -9.3));
  float rVar = h21(roomKey * 2.37 + vec2(-11.7, 23.9));
  float rTint = h21(roomKey * 3.11 + vec2(5.3, 13.7));

  // 高层冷色玻璃写字楼自动偏向现代办公灯盘
  float coolBias = step(vTint.r * 1.14, vTint.b) * step(0.18, vTint.b);
  bool isOfficeTower = (floorIdx >= 8.0 && coolBias > 0.5) || (floorIdx >= 14.0 && rVar < 0.58);

  int arch = int(floor(rArch * 8.0));
  if (arch > 7) arch = 7;
  if (isOfficeTower && rArch < 0.62) {
    arch = 5;
  } else if (floorIdx <= 6.0 && arch == 5 && rVar < 0.65) {
    arch = 3;
  }

  // 3D 室内盒射线步进求交（BAY_W × CEIL_H × DEPTH）
  float depth = DEPTH * mix(0.88, 1.12, rVar);
  float du = -vu / vn;
  float dh = -vy / vn;
  float hfClamped = clamp(hf, 0.001, CEIL_H - 0.001);
  float tBack = depth;
  float tY = dh > 0.0 ? (CEIL_H - hfClamped) / dh : (dh < 0.0 ? -hfClamped / dh : 1e5);
  float tX = du > 0.0 ? (BAY_W - bx) / du : (du < 0.0 ? -bx / du : 1e5);
  float t = min(tBack, min(max(tY, 0.0), max(tX, 0.0)));

  float hx = clamp(bx + du * t, 0.0, BAY_W);
  float hy = clamp(hfClamped + dh * t, 0.0, CEIL_H);
  float nx = hx / BAY_W;
  float ny = hy / CEIL_H;

  vec3 roomCol = lin(vec3(0.88, 0.86, 0.81));
  float emissiveMask = 0.0;
  vec3 lightKelvin = lin(vec3(1.00, 0.85, 0.62)); // 默认 2700K 暖居家光

  if (arch == 0) {
    // 0) 2700K 温馨客厅：暖米墙 + 挂画 + 沙发剪影 + 吸顶灯
    lightKelvin = lin(vec3(1.00, 0.82, 0.56));
    if (t == tBack) {
      roomCol = lin(vec3(0.94, 0.90, 0.83));
      float frame = step(0.32, nx) * step(nx, 0.68) * step(0.50, ny) * step(ny, 0.78);
      float artInner = step(0.35, nx) * step(nx, 0.65) * step(0.53, ny) * step(ny, 0.75);
      roomCol = mix(roomCol, lin(vec3(0.34, 0.24, 0.16)), frame);
      roomCol = mix(roomCol, mix(lin(vec3(0.46, 0.68, 0.64)), lin(vec3(0.94, 0.80, 0.58)), step(0.64, ny)), artInner);
      float sofa = step(0.16, nx) * step(nx, 0.84) * step(ny, 0.34);
      roomCol = mix(roomCol, lin(vec3(0.38, 0.46, 0.44)), sofa);
    } else if (t == tY && dh > 0.0) {
      roomCol = lin(vec3(0.96, 0.93, 0.87));
      float lamp = sInv(0.05, 0.22, length(vec2(nx - 0.5, t / depth - 0.48)));
      roomCol = mix(roomCol, lin(vec3(1.0, 0.94, 0.78)), lamp);
      emissiveMask = lamp * 1.12;
    } else if (t == tY) {
      roomCol = lin(vec3(0.58, 0.44, 0.32));
    } else {
      roomCol = lin(vec3(0.86, 0.82, 0.76));
    }
  } else if (arch == 1) {
    // 1) 3400K 温馨书房 / 卧室：木书架 + 暖金台灯光晕池 + 半拉百叶帘
    lightKelvin = lin(vec3(1.00, 0.90, 0.70));
    if (t == tBack) {
      roomCol = mix(lin(vec3(0.89, 0.91, 0.87)), lin(vec3(0.95, 0.91, 0.85)), step(0.5, rTint));
      float shelfZone = step(0.08, nx) * step(nx, 0.42) * step(0.14, ny) * step(ny, 0.82);
      float shelfRow = fract((ny - 0.14) / 0.17);
      roomCol = mix(roomCol, lin(vec3(0.46, 0.34, 0.24)), shelfZone * step(shelfRow, 0.18));
      roomCol = mix(roomCol, lin(vec3(0.64, 0.50, 0.40)), shelfZone * step(0.18, shelfRow) * 0.44);
      float deskPool = sInv(0.04, 0.42, length(vec2((nx - 0.72) * 1.4, ny - 0.38)));
      roomCol = mix(roomCol, lin(vec3(1.0, 0.92, 0.70)), deskPool * 0.76);
      emissiveMask = deskPool * 0.84;
    } else if (t == tY && dh > 0.0) {
      roomCol = lin(vec3(0.92, 0.90, 0.86));
      float glow = sInv(0.06, 0.32, length(vec2(nx - 0.52, t / depth - 0.5)));
      emissiveMask = glow * 0.64;
    } else if (t == tY) {
      roomCol = lin(vec3(0.54, 0.42, 0.32));
    } else {
      roomCol = lin(vec3(0.82, 0.80, 0.76));
    }
  } else if (arch == 2) {
    // 2) 深夜电视客厅：标志性 6500K 动漫冰蓝电视屏光
    lightKelvin = lin(vec3(0.56, 0.84, 1.00));
    if (t == tBack) {
      roomCol = lin(vec3(0.46, 0.58, 0.74));
      float tvWash = sInv(0.05, 0.65, length(vec2(nx - 0.5, ny - 0.48)));
      roomCol = mix(roomCol, lin(vec3(0.64, 0.90, 1.00)), tvWash * 0.86);
      float sofaSil = step(0.15, nx) * step(nx, 0.85) * step(ny, 0.32);
      roomCol = mix(roomCol, lin(vec3(0.16, 0.22, 0.34)), sofaSil * 0.74);
      emissiveMask = tvWash * (1.0 - sofaSil * 0.6) * 0.90;
    } else if (t == tY && dh > 0.0) {
      float tvCeil = sInv(0.08, 0.55, length(vec2(nx - 0.5, t / depth - 0.42)));
      roomCol = mix(lin(vec3(0.38, 0.48, 0.66)), lin(vec3(0.60, 0.88, 1.00)), tvCeil * 0.76);
      emissiveMask = tvCeil * 0.74;
    } else if (t == tY) {
      roomCol = lin(vec3(0.30, 0.38, 0.50));
    } else {
      roomCol = lin(vec3(0.38, 0.50, 0.66));
    }
  } else if (arch == 3) {
    // 3) 广西民居防盗网窗台 + 绿植剪影 + 内室暖光
    lightKelvin = lin(vec3(1.00, 0.87, 0.64));
    if (t == tBack) {
      roomCol = lin(vec3(0.93, 0.89, 0.81));
      float innerDoor = step(0.24, nx) * step(nx, 0.76) * step(ny, 0.80);
      roomCol = mix(roomCol, lin(vec3(0.98, 0.93, 0.80)), innerDoor * 0.56);
      emissiveMask = innerDoor * 0.50;
    } else if (t == tY && dh > 0.0) {
      float bulb = sInv(0.04, 0.24, length(vec2(nx - 0.5, t / depth - 0.55)));
      roomCol = mix(lin(vec3(0.90, 0.87, 0.82)), lin(vec3(1.0, 0.94, 0.78)), bulb);
      emissiveMask = bulb * 0.92;
    } else if (t == tY) {
      roomCol = lin(vec3(0.70, 0.66, 0.60));
    } else {
      roomCol = lin(vec3(0.84, 0.81, 0.76));
    }
  } else if (arch == 4) {
    // 4) 3600K 餐厨暖厅：暖白瓷砖 + 吊柜 + 橱下暖白灯带
    lightKelvin = lin(vec3(1.00, 0.94, 0.82));
    if (t == tBack) {
      roomCol = lin(vec3(0.96, 0.95, 0.91));
      float upperCab = step(0.62, ny) * step(ny, 0.92);
      float underStrip = sInv(0.0, 0.06, abs(ny - 0.60));
      float lowerCab = step(ny, 0.34);
      roomCol = mix(roomCol, lin(vec3(0.66, 0.50, 0.36)), upperCab);
      roomCol = mix(roomCol, lin(vec3(0.58, 0.44, 0.32)), lowerCab);
      roomCol = mix(roomCol, lin(vec3(1.0, 0.97, 0.86)), underStrip);
      emissiveMask = underStrip * 1.02;
    } else if (t == tY && dh > 0.0) {
      float strip = sInv(0.03, 0.18, abs(nx - 0.5));
      roomCol = mix(lin(vec3(0.93, 0.92, 0.89)), lin(vec3(1.0, 0.97, 0.90)), strip);
      emissiveMask = strip * 0.94;
    } else if (t == tY) {
      roomCol = lin(vec3(0.78, 0.76, 0.72));
    } else {
      roomCol = lin(vec3(0.88, 0.87, 0.84));
    }
  } else if (arch == 5) {
    // 5) 5200K 现代写字楼：嵌入式 2×2 荧光格栅顶灯 + 轻隔断 + 工位屏光
    lightKelvin = lin(vec3(0.92, 0.97, 1.00));
    if (t == tBack) {
      roomCol = lin(vec3(0.88, 0.91, 0.94));
      float partPanel = step(0.10, nx) * step(nx, 0.90) * step(ny, 0.42);
      float partGrid = step(0.94, fract(nx * 3.0));
      roomCol = mix(roomCol, lin(vec3(0.66, 0.72, 0.78)), partPanel);
      roomCol = mix(roomCol, lin(vec3(0.44, 0.50, 0.58)), partGrid * 0.58);
      float mon = step(0.28, ny) * step(ny, 0.42) * step(0.35, fract(nx * 3.0)) * step(fract(nx * 3.0), 0.65);
      roomCol = mix(roomCol, lin(vec3(0.80, 0.94, 1.0)), mon * 0.62);
      emissiveMask = mon * 0.45;
    } else if (t == tY && dh > 0.0) {
      vec2 grid = abs(fract(vec2(nx * 2.0, t / depth * 2.0)) - 0.5);
      float troffer = step(grid.x, 0.26) * step(grid.y, 0.22);
      roomCol = mix(lin(vec3(0.86, 0.89, 0.92)), lin(vec3(0.98, 1.0, 1.0)), troffer);
      emissiveMask = troffer * 1.15;
    } else if (t == tY) {
      roomCol = lin(vec3(0.58, 0.61, 0.66));
    } else {
      roomCol = lin(vec3(0.80, 0.84, 0.88));
    }
  } else if (arch == 6) {
    // 6) 柔和布帘半透暖房
    lightKelvin = lin(vec3(1.00, 0.85, 0.60));
    roomCol = mix(lin(vec3(0.92, 0.87, 0.78)), lin(vec3(0.97, 0.90, 0.76)), smoothstep(0.15, 0.85, ny));
    emissiveMask = 0.42 * smoothstep(0.2, 0.9, ny);
  } else {
    // 7) 静谧未开灯室（清透深靛，绝非纯黑贴片）
    lightKelvin = lin(vec3(0.74, 0.82, 0.96));
    roomCol = mix(lin(vec3(0.28, 0.33, 0.44)), lin(vec3(0.38, 0.43, 0.54)), step(t, depth * 0.98));
    emissiveMask = 0.0;
  }

  roomCol *= mix(1.02, 0.60, clamp(t / depth, 0.0, 1.0));

  // 前景窗饰：半透纱帘 / 水平百叶帘 / 广西不锈钢防盗网与绿植剪影
  float uNorm = bx / BAY_W;
  float vNorm = clamp(hf / STORY, 0.0, 1.0);
  if (arch == 0 || arch == 6) {
    float drapeSpan = arch == 6 ? mix(0.28, 0.44, rVar) : mix(0.14, 0.22, rVar);
    float inDrape = 1.0 - smoothstep(drapeSpan - 0.03, drapeSpan + 0.02, min(uNorm, 1.0 - uNorm));
    float pleat = 0.5 + 0.5 * sin(bx * 18.0);
    vec3 drapeCol = mix(lin(vec3(0.86, 0.82, 0.76)), lin(vec3(0.95, 0.92, 0.86)), pleat);
    roomCol = mix(roomCol, drapeCol, inDrape * (arch == 6 ? 0.76 : 0.60));
  } else if (arch == 1) {
    float blindDrop = mix(0.54, 0.68, rVar);
    float inBlind = step(blindDrop, vNorm);
    float slats = (0.5 + 0.5 * sin(hf * 6.283185 / 0.065)) * fineFade;
    vec3 blindCol = mix(lin(vec3(0.82, 0.80, 0.74)), lin(vec3(0.95, 0.92, 0.86)), slats);
    roomCol = mix(roomCol, blindCol, inBlind * 0.72);
  } else if (arch == 3) {
    float barX = 1.0 - smoothstep(0.011, 0.011 + px, min(fract(bx / 0.16) * 0.16, 0.16 - fract(bx / 0.16) * 0.16));
    float barY = 1.0 - smoothstep(0.010, 0.010 + py, min(fract(hf / 0.28) * 0.28, 0.28 - fract(hf / 0.28) * 0.28));
    float grille = max(barX, barY) * fineFade * 0.60;
    float potX = mix(0.24, 0.76, rTint);
    float plant = sInv(0.04, 0.11, length(vec2((uNorm - potX) * 1.6, (vNorm - 0.18) * 1.4))) * step(0.08, vNorm) * detailFade;
    roomCol = mix(roomCol, lin(vec3(0.20, 0.34, 0.22)), plant * 0.75);
    roomCol = mix(roomCol, lin(vec3(0.58, 0.62, 0.68)), grille);
    emissiveMask *= (1.0 - grille * 0.72) * (1.0 - plant * 0.8);
  }

  // 昼 / 晚霞 (~38%) / 夜 (~56%) 多色温有机亮灯
  float litRatio = mix(0.0, 0.38, clamp(uSunset * 0.85 + uNight * 0.45, 0.0, 1.0));
  litRatio = max(litRatio, uNight * 0.56) * uOccupiedWindows;
  if (arch == 7) litRatio *= 0.08;
  float isLit = sInv(litRatio - 0.04, litRatio + 0.03, rLit) * smoothstep(0.06, 0.22, max(uNight, uSunset * 0.72));

  // 白昼通透动漫室内漫射 vs 夜晚多色温 HDR 暖/冷亮房（1.18–1.42）
  float dayVisibility = mix(0.50, 0.16, fres);
  vec3 dayInterior = roomCol * dayVisibility * (0.78 + 0.42 * vTint);

  vec3 unlitNight = roomCol * lin(vec3(0.18, 0.26, 0.42)) * 0.60;
  float roomPower = mix(0.94, 1.26, rVar);
  vec3 litNight = roomCol * lightKelvin * roomPower * 1.04 + lightKelvin * emissiveMask * mix(0.52, 0.80, uNight);

  vec3 nightInterior = mix(unlitNight, litNight, isLit);
  float duskBlend = clamp(max(uNight, uSunset * 0.78), 0.0, 1.0);
  vec3 interior = mix(dayInterior, nightInterior, duskBlend);

  // 新海诚清透晴空/晚霞菲涅尔反射 + 干净斜向赛璐璐高光带 + 太阳镜面高光
  vec3 skyRefl = mix(uHorizonTint, uSkyTint, smoothstep(-0.06, 0.52, vy));
  vec3 H = normalize(V + normalize(uSunDir));
  float spec = pow(max(dot(N, H), 1e-4), 44.0) * (1.0 - uNight) * mix(0.36, 0.58, uSunset);
  vec3 specCol = mix(lin(vec3(1.0, 0.99, 0.95)), lin(vec3(1.0, 0.80, 0.56)), uSunset);
  float celSheen = sInv(0.0, 0.12, abs(fract((u + hRel * 0.72) / (BAY_W * 1.6)) - 0.32)) * 0.11 * (1.0 - uNight) * detailFade;

  float dayReflAmt = clamp(0.44 + 0.48 * fres, 0.0, 0.90);
  float sunsetReflAmt = clamp(0.30 + 0.46 * fres, 0.0, 0.78) * mix(1.0, 0.36, isLit);
  float nightReflAmt = clamp(0.12 + 0.34 * fres, 0.0, 0.52) * mix(1.0, 0.14, isLit);

  float reflAmt = mix(dayReflAmt, sunsetReflAmt, uSunset * (1.0 - uNight * 0.6));
  reflAmt = mix(reflAmt, nightReflAmt, uNight);
  vec3 reflColor = skyRefl * mix(1.14, 0.52, uNight) + specCol * spec + uHorizonTint * celSheen;
  vec3 tintedRefl = mix(reflColor, reflColor * (0.74 + 0.48 * vTint), 0.28);

  vec3 col = mix(interior, tintedRefl, reflAmt);

  // 深色隔热窗的镀膜、上层挑板的遮光，以及每户窗帘的深浅。沿用原有房间
  // 哈希，侧面也能读到同一排楼层。入夜后仍由室内灯和世界时钟控制。
  float film = 1. - smoothstep(.086,.234,vTint.b);
  float shade = smoothstep(1.76,3.13,hf);
  float curtain = (rVar-.46) * (1.-smoothstep(.62,1.7,max(px,py)));
  vec3 smoke = vec3(.393,.46,.502) + .34*curtain - .108*shade;
  col *= mix(vec3(1.), smoke, (1.-duskBlend)*(.165+.741*film));

  // 纤细动漫铝框窗棂（适配实体墙开窗与幕墙塔楼，绝不吞没小型住宅开窗，远景无闪烁）
  float subPane = BAY_W / 3.0;
  float pf = fract(u / subPane) * subPane;
  float subMull = (1.0 - smoothstep(0.020, 0.020 + px, min(pf, subPane - pf))) * detailFade;
  float bayMull = (1.0 - smoothstep(0.040, 0.040 + px, min(bx, BAY_W - bx))) * (0.35 + 0.65 * detailFade);
  float spandrel = max(
    1.0 - smoothstep(0.11, 0.11 + py, hf),
    1.0 - smoothstep(0.09, 0.09 + py, STORY - hf)
  );
  float transom = (1.0 - smoothstep(0.020, 0.020 + py, abs(hf - 2.34))) * detailFade;
  float frame = clamp(max(max(subMull, bayMull), max(spandrel, transom)), 0.0, 1.0);

  vec3 frameCol = mix(lin(vec3(0.22, 0.26, 0.34)), vTint * 0.40, 0.32) * mix(1.0, 0.42, uNight);
  col = mix(col, frameCol, frame);

  // 纯白模模式（uPbrMix = 0）：平滑退回干净博物馆级建筑白模玻璃（#d6dde4）
  if (uPbrMix < 0.999) {
    float clayShade = 0.86 + 0.14 * clamp(dot(N, normalize(vec3(0.45, 0.72, 0.52))), -0.4, 1.0);
    vec3 clayGlass = lin(vec3(0.839, 0.867, 0.894)) * clayShade;
    clayGlass = mix(clayGlass, lin(vec3(0.72, 0.75, 0.79)), max(spandrel * 0.48, bayMull * 0.26));
    col = mix(clayGlass, col, clamp(uPbrMix, 0.0, 1.0));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}
`;

export function getUpperWindowInteriorMaterial(lib) {
  const m = makeWindowInteriorMaterial();
  const occupancy = lib?.pbrUniforms?.uOccupiedWindows;
  if (occupancy) m.uniforms.uOccupiedWindows = occupancy;
  return m;
}

function makeWindowInteriorMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNight: { value: 0 },
        uOccupiedWindows: { value: 1 },
        uSunset: { value: 0 },
        uPbrMix: { value: 1.0 },
        uSkyTint: { value: SKY_PRESETS.day.sky.clone() },
        uHorizonTint: { value: SKY_PRESETS.day.horizon.clone() },
        uSunDir: { value: SKY_PRESETS.day.sunDir.clone() },
      },
    ]),
    vertexShader,
    fragmentShader,
    fog: true,
  });
  _mat.name = 'UpperWindowInterior';
  _mat.extensions = { derivatives: true };
  _mat.userData.shared = true;
  _mat.userData.isAnimeGlass = true;
  return _mat;
}

export function setUpperWindowTimeOfDay(tod) {
  const m = getUpperWindowInteriorMaterial();
  if (typeof tod === 'number' && Number.isFinite(tod)) {
    const n = THREE.MathUtils.clamp(tod, 0, 1);
    const sunset = Math.sin(n * Math.PI);
    m.uniforms.uNight.value = n;
    m.uniforms.uSunset.value = sunset;
    if (n < 0.5) {
      const k = n * 2.0;
      m.uniforms.uSkyTint.value.lerpColors(SKY_PRESETS.day.sky, SKY_PRESETS.sunset.sky, k);
      m.uniforms.uHorizonTint.value.lerpColors(SKY_PRESETS.day.horizon, SKY_PRESETS.sunset.horizon, k);
      m.uniforms.uSunDir.value.lerpVectors(SKY_PRESETS.day.sunDir, SKY_PRESETS.sunset.sunDir, k).normalize();
    } else {
      const k = (n - 0.5) * 2.0;
      m.uniforms.uSkyTint.value.lerpColors(SKY_PRESETS.sunset.sky, SKY_PRESETS.night.sky, k);
      m.uniforms.uHorizonTint.value.lerpColors(SKY_PRESETS.sunset.horizon, SKY_PRESETS.night.horizon, k);
      m.uniforms.uSunDir.value.lerpVectors(SKY_PRESETS.sunset.sunDir, SKY_PRESETS.night.sunDir, k).normalize();
    }
    return;
  }
  const key = typeof tod === 'string' ? tod.trim().toLowerCase() : 'day';
  if (key === 'night' || key === 'midnight') {
    m.uniforms.uNight.value = 1.0;
    m.uniforms.uSunset.value = 0.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.night.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.night.horizon);
    m.uniforms.uSunDir.value.copy(SKY_PRESETS.night.sunDir);
  } else if (key === 'sunset' || key === 'dusk' || key === 'evening' || key === 'dawn' || key === 'sunrise') {
    m.uniforms.uNight.value = 0.42;
    m.uniforms.uSunset.value = 1.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.sunset.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.sunset.horizon);
    m.uniforms.uSunDir.value.copy(SKY_PRESETS.sunset.sunDir);
  } else {
    m.uniforms.uNight.value = 0.0;
    m.uniforms.uSunset.value = 0.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.day.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.day.horizon);
    m.uniforms.uSunDir.value.copy(SKY_PRESETS.day.sunDir);
  }
}

export function setUpperWindowAtmosphere(atmo) {
  if (!atmo || typeof atmo !== 'object') return;
  const m = getUpperWindowInteriorMaterial();
  const pos = Number.isFinite(atmo.palettePosition)
    ? THREE.MathUtils.clamp(atmo.palettePosition, 0, 2)
    : atmo.discreteTod === 'night'
      ? 2.0
      : atmo.discreteTod === 'sunset'
        ? 1.0
        : 0.0;

  const sunset = Math.max(0, 1.0 - Math.abs(pos - 1.0));
  const night = Number.isFinite(atmo.nightGlow)
    ? THREE.MathUtils.clamp(atmo.nightGlow, 0, 1)
    : pos <= 1.0
      ? pos * 0.42
      : 0.42 + (pos - 1.0) * 0.58;

  m.uniforms.uNight.value = night;
  m.uniforms.uSunset.value = sunset;

  if (pos < 1.0) {
    _tmpColorA.lerpColors(SKY_PRESETS.day.sky, SKY_PRESETS.sunset.sky, pos);
    _tmpColorB.lerpColors(SKY_PRESETS.day.horizon, SKY_PRESETS.sunset.horizon, pos);
  } else {
    const k = pos - 1.0;
    _tmpColorA.lerpColors(SKY_PRESETS.sunset.sky, SKY_PRESETS.night.sky, k);
    _tmpColorB.lerpColors(SKY_PRESETS.sunset.horizon, SKY_PRESETS.night.horizon, k);
  }

  const cloud = THREE.MathUtils.clamp(Number(atmo.cloudCover) || 0, 0, 1);
  if (cloud > 0.05 && Number.isFinite(atmo.fogColor)) {
    _tmpFogColor.setHex(atmo.fogColor);
    _tmpColorA.lerp(_tmpFogColor, cloud * 0.48);
    _tmpColorB.lerp(_tmpFogColor, cloud * 0.58);
  }
  m.uniforms.uSkyTint.value.copy(_tmpColorA);
  m.uniforms.uHorizonTint.value.copy(_tmpColorB);

  const sd = atmo.sunDir;
  if (sd) {
    if (sd.isVector3) {
      m.uniforms.uSunDir.value.copy(sd).normalize();
    } else if (Array.isArray(sd) && sd.length >= 3) {
      m.uniforms.uSunDir.value.set(sd[0], sd[1], sd[2]).normalize();
    } else if (Number.isFinite(sd.x) && Number.isFinite(sd.y) && Number.isFinite(sd.z)) {
      m.uniforms.uSunDir.value.set(sd.x, sd.y, sd.z).normalize();
    }
  }
}

export function setUpperWindowPbrMix(mix) {
  const m = getUpperWindowInteriorMaterial();
  m.uniforms.uPbrMix.value = THREE.MathUtils.clamp(Number.isFinite(mix) ? mix : 1.0, 0, 1);
}
