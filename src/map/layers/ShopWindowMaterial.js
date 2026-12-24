import * as THREE from 'three';

/**
 * 1F 临街底商橱窗真 3D 视差室内材质（ShopWindowMaterial — Anime-Harmonized Parallax Interior Mapping）
 *
 * 零新增三角面 / 零新增 Draw Calls：干净通透的新海诚 × 绝区零风格 8 类柳州临街商铺纵深（按 ~5.2m 开间互质步进哈希，杜绝连排重复）：
 *  1) 柳州螺蛳粉堂食明档（暖木墙 + 红灯箱菜单 + 不锈钢煮粉蒸汽台，2800K 暖琥珀）
 *  2) 冰渣豆花 / 糖水甜品室（奶油格纹瓷砖 + 粉彩杯瓶 + 暖白吧台，3400K 奶油暖光）
 *  3) 24H 便利店（亮白冷柜饮料墙 + 多彩零食货架 + 收银台，5200K 深夜长明）
 *  4) 鲜果超市果蔬档（木质斜架 + 鲜橙/翠绿/绯红果筐陈列 + 绿牌价签，3800K 清爽鲜活光）
 *  5) 江畔烘焙咖啡吧（暖橡木吧台 + 金色玻璃面包柜 + 吊灯，2950K 烘焙暖金）
 *  6) 书屋 / 潮玩文具馆（胡桃木满墙书架 + 暖画廊吊灯，2900K 温柔书房光）
 *  7) 康民大药房（清透薄荷白灯带 + 绿十字标识 + 整齐药柜 + 咨询台，4800K 澄净薄荷光）
 *  8) 数码手机体验馆 / 半拉金属卷帘门（清爽浅灰体验展台与发光屏幕，约 10% 叠加半拉波纹卷帘门）
 *
 * 顶点属性：position、normal、color（线性玻璃色调）、aBase（这段玻璃底边高度）。
 * 支持昼夜连续变化（setShopWindowTimeOfDay / setShopWindowAtmosphere）、白膜纯素模（setShopWindowPbrMix）、
 * 距离雾（Three.js fog chunks）、HDR 微泛光（1.15–1.35）与 AnimeOutlinePass 玻璃豁免（isAnimeGlass）。
 */

let _mat = null;

const SKY_PRESETS = Object.freeze({
  day: Object.freeze({
    sky: new THREE.Color(0x7cc0f6).convertSRGBToLinear(),
    horizon: new THREE.Color(0xedf7ff).convertSRGBToLinear(),
  }),
  sunset: Object.freeze({
    sky: new THREE.Color(0x7674b8).convertSRGBToLinear(),
    horizon: new THREE.Color(0xffb478).convertSRGBToLinear(),
  }),
  night: Object.freeze({
    sky: new THREE.Color(0x132444).convertSRGBToLinear(),
    horizon: new THREE.Color(0x28406b).convertSRGBToLinear(),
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
uniform vec3 uSkyTint;
uniform vec3 uHorizonTint;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vTint;
varying float vBase;
#include <fog_pars_fragment>

float h11(float x) { return fract(sin(x * 127.1 + 19.19) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 lin(vec3 c) { return pow(max(c, vec3(1e-5)), vec3(2.2)); }
float sInv(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }

const float BAY_W = 5.2;
const float PANE = 1.30;
const float STORY = 3.6;
const float CEIL = 3.05;

vec3 drinkPalette(float r) {
  float k = floor(r * 7.0);
  if (k < 1.0) return lin(vec3(0.94, 0.38, 0.36)); // 冰红茶/汽水红
  if (k < 2.0) return lin(vec3(0.28, 0.70, 0.96)); // 运动饮料蓝
  if (k < 3.0) return lin(vec3(0.58, 0.88, 0.38)); // 青柠苏打绿
  if (k < 4.0) return lin(vec3(0.98, 0.80, 0.32)); // 橙汁/柠茶黄
  if (k < 5.0) return lin(vec3(0.97, 0.96, 0.93)); // 椰奶/矿泉水白
  if (k < 6.0) return lin(vec3(0.86, 0.60, 0.86)); // 芋泥/葡萄紫
  return lin(vec3(0.96, 0.68, 0.46));              // 蜜桃乌龙橙
}

vec3 fruitPalette(float r) {
  float k = floor(r * 5.0);
  if (k < 1.0) return lin(vec3(0.98, 0.56, 0.14)); // 砂糖橘/鲜橙
  if (k < 2.0) return lin(vec3(0.26, 0.74, 0.34)); // 翠绿青苹果/西瓜
  if (k < 3.0) return lin(vec3(0.92, 0.24, 0.28)); // 绯红荔枝/草莓
  if (k < 4.0) return lin(vec3(0.98, 0.84, 0.26)); // 香蕉/金芒黄
  return lin(vec3(0.62, 0.32, 0.68));              // 巨峰紫葡萄
}

vec3 bookPalette(float r) {
  float k = floor(r * 6.0);
  if (k < 1.0) return lin(vec3(0.72, 0.30, 0.26)); // 砖红精装
  if (k < 2.0) return lin(vec3(0.24, 0.48, 0.52)); // 黛青封面
  if (k < 3.0) return lin(vec3(0.86, 0.68, 0.38)); // 暖芥末黄
  if (k < 4.0) return lin(vec3(0.94, 0.90, 0.82)); // 米白书脊
  if (k < 5.0) return lin(vec3(0.28, 0.36, 0.52)); // 靛蓝典籍
  return lin(vec3(0.48, 0.60, 0.46));              // 鼠尾草绿
}

// 8 类柳州开放商铺的墙面细节（x: 沿墙坐标米，y: 离地高度米，isBack: 是否后墙）
vec3 renderShopWall(int shopType, float x, float y, float s1, float s2, float salt, float isBack, out float emissiveBoost) {
  emissiveBoost = 0.0;

  if (shopType == 0) {
    // 1) 柳州螺蛳粉堂食明档：暖木护墙板 + 暖奶油白墙 + 发光红底金字招牌灯箱菜单
    vec3 creamWall = lin(vec3(0.96, 0.92, 0.84));
    vec3 timber = lin(vec3(0.60, 0.41, 0.26));
    float plankLine = sInv(0.0, 0.06, abs(fract(x / 0.22) - 0.5));
    vec3 col = mix(creamWall, timber * mix(1.0, 0.88, plankLine), step(y, 1.08));
    col = mix(col, lin(vec3(0.40, 0.26, 0.16)), step(1.04, y) * step(y, 1.12));

    if (isBack > 0.5) {
      float mu = fract(x / 3.4);
      float inMenu = step(0.10, mu) * step(mu, 0.90) * step(1.56, y) * step(y, 2.38);
      float inHeader = inMenu * step(2.14, y);
      float inBody = inMenu * step(y, 2.14);
      float colSep = step(0.92, fract(mu * 5.0));
      float textLine = step(0.42, fract((y - 1.56) / 0.14)) * step(0.18, fract(mu * 15.0));
      vec3 menuCol = lin(vec3(0.99, 0.95, 0.84));
      menuCol = mix(menuCol, lin(vec3(0.42, 0.22, 0.14)), textLine * 0.52);
      menuCol = mix(menuCol, lin(vec3(0.78, 0.22, 0.18)), inHeader);
      menuCol = mix(menuCol, lin(vec3(0.99, 0.86, 0.44)), inHeader * step(0.35, fract(mu * 10.0)) * step(2.20, y) * step(y, 2.32));
      menuCol = mix(menuCol, lin(vec3(0.34, 0.20, 0.14)), colSep * inBody * 0.48);
      col = mix(col, menuCol, inMenu);
      emissiveBoost = inMenu * mix(0.66, 0.36, inHeader);
    } else {
      float poster = step(1.38, y) * step(y, 2.12) * step(0.25, fract(x / 1.9)) * step(fract(x / 1.9), 0.72);
      col = mix(col, lin(vec3(0.88, 0.38, 0.28)), poster);
      col = mix(col, lin(vec3(0.98, 0.94, 0.82)), poster * step(1.48, y) * step(y, 2.02) * step(0.32, fract(x / 1.9)) * step(fract(x / 1.9), 0.65));
    }
    return col;
  }

  if (shopType == 1) {
    // 2) 冰渣豆花 / 糖水甜品室：奶油格纹瓷砖 + 背光饮品灯条 + 粉彩杯瓶展示架
    vec2 tileUV = vec2(x / 0.24, y / 0.12);
    float grout = max(
      sInv(0.0, 0.07, min(fract(tileUV.x), 1.0 - fract(tileUV.x))),
      sInv(0.0, 0.09, min(fract(tileUV.y), 1.0 - fract(tileUV.y)))
    );
    vec3 tileBase = mix(lin(vec3(0.98, 0.95, 0.90)), lin(vec3(0.91, 0.96, 0.93)), step(0.5, s1));
    vec3 col = mix(tileBase, tileBase * 0.88, grout);

    float menuBand = step(1.78, y) * step(y, 2.26) * step(0.08, fract(x / 3.8)) * step(fract(x / 3.8), 0.92);
    float menuDot = menuBand * step(0.35, fract(x / 0.32)) * step(1.90, y) * step(y, 2.14);
    vec3 menuTone = mix(lin(vec3(0.99, 0.97, 0.92)), drinkPalette(h11(floor(x / 0.32) + salt)), menuDot * 0.62);
    col = mix(col, menuTone, menuBand * isBack);
    emissiveBoost = menuBand * isBack * 0.58;

    float shelfZone = step(0.92, y) * step(y, 1.66);
    float row = floor((y - 0.92) / 0.37);
    float inRow = fract((y - 0.92) / 0.37);
    float plank = shelfZone * step(inRow, 0.11);
    float ci = floor(x / 0.20);
    float fx = fract(x / 0.20);
    float r = h21(vec2(ci + salt, row + s2 * 19.0));
    float cup = shelfZone * step(0.18, fx) * step(fx, 0.82) * step(0.11, inRow) * step(inRow, mix(0.45, 0.78, r)) * step(0.22, r);
    col = mix(col, lin(vec3(0.78, 0.62, 0.46)), plank);
    col = mix(col, mix(drinkPalette(r), lin(vec3(0.98, 0.96, 0.92)), 0.30), cup);
    return col;
  }

  if (shopType == 2) {
    // 3) 24H 便利店：明亮冷白背光饮料玻璃冰柜墙 + 五彩饮品罐 + 品牌色带
    vec3 col = lin(vec3(0.95, 0.97, 0.99));
    float coolerZone = step(0.30, y) * step(y, 2.34);
    float doorF = fract(x / 0.86);
    float doorFrame = coolerZone * (step(doorF, 0.055) + step(0.945, doorF));
    float row = floor((y - 0.30) / 0.34);
    float inRow = fract((y - 0.30) / 0.34);
    float shelf = coolerZone * step(inRow, 0.09);
    float ci = floor(x / 0.14);
    float fx = fract(x / 0.14);
    float r = h21(vec2(ci + salt, row * 3.7 + s1 * 23.0));
    float bottleH = mix(0.42, 0.82, h21(vec2(ci * 1.9, row + s2 * 13.0)));
    float bottle = coolerZone * step(0.14, fx) * step(fx, 0.86) * step(0.09, inRow) * step(inRow, bottleH) * step(0.14, r);
    col = mix(col, lin(vec3(0.94, 0.98, 1.0)), coolerZone);
    col = mix(col, drinkPalette(r), bottle * 0.90);
    col = mix(col, lin(vec3(0.86, 0.90, 0.92)), shelf);
    float topStripe = step(2.34, y) * step(y, 2.52);
    vec3 brandCol = s2 < 0.33 ? lin(vec3(0.16, 0.74, 0.46)) : (s2 < 0.66 ? lin(vec3(0.96, 0.50, 0.16)) : lin(vec3(0.18, 0.58, 0.92)));
    col = mix(col, brandCol, topStripe);
    col = mix(col, lin(vec3(0.24, 0.28, 0.34)), clamp(doorFrame, 0.0, 1.0));
    emissiveBoost = coolerZone * (1.0 - clamp(doorFrame, 0.0, 1.0)) * 0.54 + topStripe * 0.36;
    return col;
  }

  if (shopType == 3) {
    // 4) 鲜果超市果蔬档：暖松木斜架 + 鲜橙/翠绿/绯红满筐鲜果陈列 + 清爽绿底价签横带
    vec3 col = lin(vec3(0.94, 0.96, 0.90));
    float header = step(2.12, y) * step(y, 2.52);
    col = mix(col, lin(vec3(0.18, 0.58, 0.30)), header);
    float priceTag = header * step(0.22, fract(x / 0.75)) * step(fract(x / 0.75), 0.78) * step(2.22, y) * step(y, 2.42);
    col = mix(col, lin(vec3(0.98, 0.92, 0.56)), priceTag * 0.85);

    float rackZone = step(0.28, y) * step(y, 1.98);
    float row = floor((y - 0.28) / 0.42);
    float inRow = fract((y - 0.28) / 0.42);
    float ci = floor(x / 0.56);
    float fx = fract(x / 0.56);
    float woodRail = rackZone * max(step(inRow, 0.14), max(step(fx, 0.07), step(0.93, fx)));
    float fr = h21(vec2(ci + salt, row * 4.1 + s2 * 17.0));
    float fruitPile = rackZone * step(0.08, fx) * step(fx, 0.92) * step(0.14, inRow) * step(inRow, 0.82);
    float mound = 0.85 + 0.15 * sin(fx * 18.0 + row * 5.0);
    col = mix(col, fruitPalette(fr) * mound, fruitPile);
    col = mix(col, lin(vec3(0.64, 0.44, 0.24)), woodRail);
    emissiveBoost = header * 0.38 + rackZone * 0.16;
    return col;
  }

  if (shopType == 4) {
    // 5) 江畔烘焙咖啡吧：暖橡木格栅墙 + 暖黑菜单板 + 金色面包烘烤展示柜
    vec3 oak = lin(vec3(0.62, 0.44, 0.28));
    vec3 col = lin(vec3(0.95, 0.91, 0.84));
    float slat = step(0.55, fract(x / 0.14)) * step(y, 1.65);
    col = mix(col, oak, slat * 0.55);

    if (isBack > 0.5) {
      float board = step(1.62, y) * step(y, 2.40) * step(0.12, fract(x / 3.6)) * step(fract(x / 3.6), 0.88);
      float chalk = board * step(0.45, fract((y - 1.62) / 0.16)) * step(0.20, fract(x / 0.28));
      col = mix(col, lin(vec3(0.16, 0.18, 0.20)), board);
      col = mix(col, lin(vec3(0.98, 0.93, 0.78)), chalk * 0.65);

      // 金色玻璃面包柜
      float pastryCase = step(0.42, y) * step(y, 1.44) * step(0.08, fract(x / 2.4)) * step(fract(x / 2.4), 0.92);
      float pRow = floor((y - 0.42) / 0.34);
      float pIn = fract((y - 0.42) / 0.34);
      float loaf = pastryCase * step(0.16, fract(x / 0.26)) * step(fract(x / 0.26), 0.84) * step(0.14, pIn) * step(pIn, 0.66);
      float pGlow = pastryCase * smoothstep(0.68, 0.96, pIn);
      col = mix(col, lin(vec3(0.96, 0.84, 0.62)), pastryCase * 0.45);
      col = mix(col, lin(vec3(0.82, 0.52, 0.20)), loaf);
      col = mix(col, lin(vec3(1.0, 0.90, 0.60)), pGlow * 0.65);
      emissiveBoost = pastryCase * 0.48 + board * 0.12;
    }
    return col;
  }

  if (shopType == 5) {
    // 6) 书屋 / 潮玩文具馆：胡桃木满墙书格 + 丰富书脊色彩 + 书架内嵌柔光
    vec3 walnut = lin(vec3(0.38, 0.26, 0.18));
    vec3 col = lin(vec3(0.92, 0.88, 0.80));
    float caseZone = step(0.24, y) * step(y, 2.58);
    float row = floor((y - 0.24) / 0.39);
    float inRow = fract((y - 0.24) / 0.39);
    float cubbyX = fract(x / 0.92);
    float woodGrid = caseZone * max(step(inRow, 0.10), max(step(cubbyX, 0.05), step(0.95, cubbyX)));
    float bi = floor(x / 0.075);
    float bx = fract(x / 0.075);
    float br = h21(vec2(bi + salt, row * 5.3 + s1 * 17.0));
    float bh = mix(0.46, 0.84, h21(vec2(bi * 2.1, row + s2 * 7.0)));
    float book = caseZone * step(0.12, bx) * step(bx, 0.90) * step(0.10, inRow) * step(inRow, bh) * step(0.18, br);
    col = mix(col, lin(vec3(0.30, 0.22, 0.16)), caseZone);
    col = mix(col, bookPalette(br), book * 0.90);
    float shelfGlow = caseZone * smoothstep(0.76, 0.98, inRow) * (1.0 - woodGrid);
    col = mix(col, lin(vec3(1.0, 0.88, 0.64)), shelfGlow * 0.46);
    col = mix(col, walnut, woodGrid);
    emissiveBoost = shelfGlow * 0.42;
    return col;
  }

  if (shopType == 6) {
    // 7) 康民大药房：清透薄荷白顶灯带 + 整齐白绿药柜格 + 绿十字发光徽章
    vec3 col = lin(vec3(0.94, 0.98, 0.96));
    float header = step(2.18, y) * step(y, 2.58);
    col = mix(col, lin(vec3(0.14, 0.68, 0.50)), header);
    // 绿白十字标志
    float hx = fract(x / 2.2) - 0.5;
    float hy = (y - 2.38);
    float crossMark = header * max(
      step(abs(hx), 0.04) * step(abs(hy), 0.11),
      step(abs(hx), 0.11) * step(abs(hy), 0.04)
    );
    col = mix(col, lin(vec3(0.98, 1.0, 0.98)), crossMark);

    float cabZone = step(0.32, y) * step(y, 2.10);
    float row = floor((y - 0.32) / 0.26);
    float inRow = fract((y - 0.32) / 0.26);
    float ci = floor(x / 0.22);
    float fx = fract(x / 0.22);
    float grid = cabZone * max(step(inRow, 0.08), step(fx, 0.08));
    float mr = h21(vec2(ci + salt, row * 2.9 + s1 * 11.0));
    vec3 boxCol = mr < 0.35 ? lin(vec3(0.76, 0.94, 0.88)) : (mr < 0.70 ? lin(vec3(0.96, 0.98, 0.99)) : lin(vec3(0.84, 0.92, 0.98)));
    col = mix(col, boxCol, cabZone * (1.0 - grid));
    col = mix(col, lin(vec3(0.70, 0.82, 0.78)), grid);
    emissiveBoost = header * 0.56 + cabZone * 0.24;
    return col;
  }

  // 8) 数码手机体验馆：清爽浅灰极简科技壁面 + 发光展示大屏与数码灯带
  vec3 col = lin(vec3(0.90, 0.92, 0.95));
  float screenX = fract(x / 1.85);
  float inScreen = step(0.14, screenX) * step(screenX, 0.86) * step(0.92, y) * step(y, 2.24);
  float screenBorder = inScreen * max(
    max(step(screenX, 0.17), step(0.83, screenX)),
    max(step(y, 0.96), step(2.19, y))
  );
  vec3 screenGlow = mix(lin(vec3(0.24, 0.74, 0.98)), lin(vec3(0.76, 0.94, 0.36)), smoothstep(0.96, 2.18, y));
  col = mix(col, screenGlow, inScreen);
  col = mix(col, lin(vec3(0.14, 0.17, 0.22)), screenBorder);
  float lightBar = step(2.42, y) * step(y, 2.52);
  col = mix(col, lin(vec3(0.92, 0.97, 1.0)), lightBar);
  emissiveBoost = inScreen * (1.0 - screenBorder) * 0.62 + lightBar * 0.70;
  return col;
}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);

  // 水平面保护（杜绝 N 垂直时 T = 0 造成 NaN）
  vec2 horizN = vec2(N.x, N.z);
  float horizLen = length(horizN);
  if (horizLen < 0.35) {
    float fz = pow(max(1.0 - max(dot(V, N), 0.05), 1e-4), 3.0);
    vec3 fallbackGlass = mix(lin(vec3(0.84, 0.87, 0.90)), mix(uSkyTint, uHorizonTint, fz), uPbrMix);
    gl_FragColor = vec4(fallbackGlass, 1.0);
    #include <fog_fragment>
    return;
  }

  vec3 T = vec3(N.z / horizLen, 0.0, -N.x / horizLen);
  float vn = max(dot(V, N), 0.06);
  float vu = dot(V, T);
  float vy = V.y;

  float u = dot(vWorld.xz, T.xz);
  float h = max(vWorld.y - vBase, 0.0);
  float story = floor(h / STORY);
  float hf = h - story * STORY;
  float bayI = floor(u / BAY_W);
  float bx = u - bayI * BAY_W;

  // 按单间 ~5.2m 开间 + 墙面法线 + 建筑位置哈希，并用互质步进（mod 8, stride 3）保证相邻铺面绝不连排重复！
  float faceId = floor((atan(N.z, N.x) + 3.14159265) * 1.2732);
  float wallSlice = floor(dot(vWorld.xz, N.xz) * 0.24 + 0.371);
  float bldgBase = floor(vBase * 0.5 + 0.37);
  vec2 wallKey = vec2(faceId * 17.3 + wallSlice * 5.3, story + bldgBase * 7.1);
  vec2 bayKey = vec2(bayI + faceId * 17.3 + wallSlice * 3.1, story + bldgBase * 5.7);
  float seed = h21(bayKey);
  float seed2 = h21(bayKey * 1.73 + vec2(11.3, -7.1));
  float seed3 = h21(bayKey * 2.41 + vec2(-5.9, 13.7));

  float wallOffset = floor(h21(wallKey) * 8.0);
  float groupJitter = floor(h21(vec2(floor(bayI / 8.0) * 13.7 + wallSlice, faceId + bldgBase)) * 3.0);
  float typeIdx = mod(wallOffset + bayI * 3.0 + groupJitter, 8.0);
  int shopType = int(floor(typeIdx + 0.01));
  if (shopType < 0) shopType = 0;
  if (shopType > 7) shopType = 7;

  // 视线步进求交
  float depth = mix(3.3, 5.2, seed2);
  float du = -vu / vn;
  float dh = -vy / vn;
  float tBack = depth;
  float tY = dh > 0.0 ? (CEIL - hf) / dh : (dh < 0.0 ? -hf / dh : 1e5);
  float tX = du > 0.0 ? (BAY_W - bx) / du : (du < 0.0 ? -bx / du : 1e5);
  float t = min(tBack, min(max(tY, 0.0), max(tX, 0.0)));

  float hx = bx + du * t;
  float hy = hf + dh * t;
  vec3 col = vec3(0.0);
  float emissiveBoost = 0.0;

  if (t == tBack) {
    col = renderShopWall(shopType, hx, hy, seed2, seed3, bayI * 13.0, 1.0, emissiveBoost);
  } else if (t == tY && dh > 0.0) {
    vec3 ceilBase = (shopType == 2 || shopType == 6 || shopType == 7)
      ? lin(vec3(0.96, 0.98, 1.0))
      : lin(vec3(0.92, 0.89, 0.84));
    if (shopType == 0 || shopType == 4 || shopType == 5) {
      vec2 lampGrid = fract(vec2(hx / 1.35, t / 1.45)) - 0.5;
      float orb = sInv(0.06, 0.24, length(lampGrid));
      vec3 lampCol = shopType == 0 ? lin(vec3(1.0, 0.85, 0.50)) : lin(vec3(1.0, 0.90, 0.64));
      col = mix(ceilBase, lampCol, orb);
      emissiveBoost = orb * 0.95;
    } else if (shopType == 2 || shopType == 6 || shopType == 7) {
      float strip = sInv(0.02, 0.14, abs(fract(t / 1.15) - 0.5) - 0.14);
      col = mix(ceilBase, lin(vec3(0.97, 0.99, 1.0)), strip);
      emissiveBoost = strip * 0.92;
    } else {
      vec2 spotGrid = fract(vec2(hx / 1.25, t / 1.25)) - 0.5;
      float spot = sInv(0.05, 0.18, length(spotGrid));
      col = mix(ceilBase, lin(vec3(1.0, 0.96, 0.86)), spot);
      emissiveBoost = spot * 0.82;
    }
  } else if (t == tY) {
    if (shopType == 0 || shopType == 4 || shopType == 5) {
      float plank = mod(floor(hx / 0.24) + floor(t / 1.2), 2.0);
      col = mix(lin(vec3(0.58, 0.43, 0.30)), lin(vec3(0.66, 0.50, 0.36)), plank);
    } else {
      vec2 tile = vec2(hx, t) / 0.58;
      float chk = mod(floor(tile.x) + floor(tile.y), 2.0);
      col = mix(lin(vec3(0.78, 0.76, 0.72)), lin(vec3(0.88, 0.86, 0.82)), chk);
    }
  } else {
    col = renderShopWall(shopType, t, hy, seed2, seed3, bayI * 13.0 + (du > 0.0 ? 5.0 : 9.0), 0.0, emissiveBoost);
    col *= 0.90;
  }

  // 中景：明档台 / 糖水吧台 / 收银台 / 果蔬中岛 / 咖啡烘焙吧 / 药房咨询台 / 数码体验桌
  float tm = mix(1.32, 1.75, seed3);
  if (t > tm) {
    float mx = bx + du * tm;
    float my = hf + dh * tm;
    float counterW = mix(1.8, 3.0, seed2);
    float centerX = BAY_W * mix(0.36, 0.64, seed3);
    float onCounter = step(abs(mx - centerX), counterW * 0.5) * step(my, 0.98);
    if (onCounter > 0.5) {
      float topSlab = step(0.88, my);
      float ledStrip = step(0.82, my) * step(my, 0.87);
      vec3 bodyCol;
      vec3 topCol;
      if (shopType == 0) {
        bodyCol = lin(vec3(0.68, 0.50, 0.34));
        topCol = lin(vec3(0.84, 0.87, 0.90));
      } else if (shopType == 1) {
        bodyCol = lin(vec3(0.95, 0.92, 0.86));
        topCol = lin(vec3(0.99, 0.98, 0.96));
      } else if (shopType == 2) {
        bodyCol = lin(vec3(0.90, 0.94, 0.92));
        topCol = lin(vec3(0.97, 0.98, 0.99));
      } else if (shopType == 3) {
        bodyCol = lin(vec3(0.62, 0.44, 0.25));
        topCol = fruitPalette(h11(floor(mx * 2.5) + bayI * 13.0 + seed2 * 7.0));
      } else if (shopType == 4) {
        bodyCol = lin(vec3(0.58, 0.40, 0.24));
        topCol = lin(vec3(0.96, 0.92, 0.84));
      } else if (shopType == 5) {
        bodyCol = lin(vec3(0.42, 0.29, 0.20));
        topCol = lin(vec3(0.64, 0.48, 0.34));
      } else if (shopType == 6) {
        bodyCol = lin(vec3(0.86, 0.96, 0.92));
        topCol = lin(vec3(0.98, 1.0, 0.99));
      } else {
        bodyCol = lin(vec3(0.84, 0.86, 0.90));
        topCol = lin(vec3(0.95, 0.97, 0.99));
      }
      col = mix(bodyCol, topCol, topSlab);
      if (shopType == 1 || shopType == 4 || shopType == 6 || shopType == 7) {
        vec3 stripCol = shopType == 6 ? lin(vec3(0.32, 0.94, 0.72)) : (shopType == 7 ? lin(vec3(0.44, 0.86, 1.0)) : lin(vec3(1.0, 0.92, 0.70)));
        col = mix(col, stripCol, ledStrip);
        emissiveBoost = ledStrip * 0.58;
      } else {
        emissiveBoost = 0.0;
      }
      t = tm;
    } else if (shopType == 0 && step(abs(mx - centerX), counterW * 0.42) > 0.5 && my > 0.98 && my < 1.55) {
      float steam = sInv(1.02, 1.55, my) * (0.5 + 0.5 * sin(mx * 6.0 + my * 4.0)) * 0.14;
      col += lin(vec3(1.0, 0.93, 0.80)) * steam;
    }
  }

  col *= mix(1.02, 0.66, clamp(t / depth, 0.0, 1.0));

  vec3 kelvinTint;
  if (shopType == 0) kelvinTint = lin(vec3(1.00, 0.88, 0.70));
  else if (shopType == 1) kelvinTint = lin(vec3(1.00, 0.93, 0.82));
  else if (shopType == 2) kelvinTint = lin(vec3(0.95, 0.98, 1.00));
  else if (shopType == 3) kelvinTint = lin(vec3(0.99, 0.97, 0.90));
  else if (shopType == 4) kelvinTint = lin(vec3(1.00, 0.90, 0.74));
  else if (shopType == 5) kelvinTint = lin(vec3(1.00, 0.89, 0.72));
  else if (shopType == 6) kelvinTint = lin(vec3(0.94, 1.00, 0.97));
  else kelvinTint = lin(vec3(0.95, 0.97, 1.00));

  float openThreshold = (shopType == 2 || shopType == 6) ? 0.04 : 0.16;
  float isOpen = smoothstep(openThreshold - 0.04, openThreshold + 0.08, seed3);
  float duskNight = clamp(max(uNight, uSunset * 0.68), 0.0, 1.0);
  float nightBright = mix(0.20, (shopType == 2 || shopType == 6) ? 1.18 : 1.08, isOpen);
  float interiorGain = mix(1.04, nightBright, duskNight);

  float hdrFactor = mix(0.14, 0.58 * isOpen, duskNight);
  col = col * kelvinTint * interiorGain + col * kelvinTint * emissiveBoost * hdrFactor;

  // 约 10% 铺面拉着半开金属卷帘门（带真实波纹压条与锁梁）
  float shutterRand = h21(bayKey * 3.17 + vec2(23.1, 7.9));
  float hasShutter = step(0.90, shutterRand);
  float fullShut = step(0.965, shutterRand);
  float shutterBottom = mix(1.32, 0.0, fullShut);
  float shutter = hasShutter * step(shutterBottom, hf);
  float slat = 0.5 + 0.5 * sin(hf * 6.283185 / 0.085);
  float lockBar = sInv(0.0, 0.06, abs(hf - shutterBottom - 0.05));
  vec3 shutterPaint = shutterRand > 0.94 ? lin(vec3(0.70, 0.74, 0.78)) : lin(vec3(0.78, 0.77, 0.73));
  vec3 shutterCol = shutterPaint * mix(0.86, 1.02, slat);
  shutterCol = mix(shutterCol, lin(vec3(0.32, 0.36, 0.40)), lockBar * 0.70);
  vec3 shutterLit = shutterCol * mix(vec3(0.98), lin(vec3(0.32, 0.30, 0.28)) + lin(vec3(0.15, 0.11, 0.07)) * (1.0 - smoothstep(0.0, 2.2, hf)), uNight);
  col = mix(col, shutterLit, shutter);

  // 清透动漫菲涅尔天空/晚霞反射 + 干净斜向赛璐璐玻璃高光带
  float fres = pow(max(1.0 - vn, 1e-4), 3.0);
  vec3 skyRefl = mix(uHorizonTint, uSkyTint, smoothstep(-0.08, 0.52, vy));
  float openGlass = 1.0 - shutter;
  float reflAmt = mix(0.24 + 0.56 * fres, 0.05 + 0.22 * fres, uNight) * openGlass;
  reflAmt = mix(reflAmt, 0.15 + 0.42 * fres, uSunset * (1.0 - uNight) * 0.55) * openGlass;
  col = mix(col, skyRefl * mix(1.06, 0.26, uNight), clamp(reflAmt, 0.0, 0.80));

  float celBand = sInv(0.0, 0.14, abs(fract((u + h * 0.65) / (PANE * 2.0)) - 0.34)) * 0.11 * (1.0 - uNight) * openGlass;
  col += mix(uHorizonTint, lin(vec3(1.0, 0.99, 0.96)), 0.55) * celBand;
  col = mix(col, col * (0.76 + 0.44 * vTint), 0.16 * openGlass);

  // 利落深炭铝窗框（fwidth 抗锯齿，远景柔化零闪烁）
  float px = max(fwidth(u) * 1.15, 1e-4);
  float py = max(fwidth(h) * 1.15, 1e-4);
  float detailFade = 1.0 - smoothstep(0.08, 0.26, max(px, py));
  float pf = fract(u / PANE) * PANE;
  float mull = (1.0 - smoothstep(0.030, 0.030 + px, min(pf, PANE - pf))) * detailFade;
  float wallMull = 1.0 - smoothstep(0.062, 0.062 + px, min(bx, BAY_W - bx));
  float transom = (1.0 - smoothstep(0.032, 0.032 + py, abs(hf - 2.48))) * detailFade;
  float kick = 1.0 - smoothstep(0.12, 0.12 + py, hf);
  float frame = clamp(max(max(mull, wallMull), max(transom, kick)), 0.0, 1.0);
  vec3 frameCol = lin(vec3(0.18, 0.20, 0.25)) * mix(1.0, 0.48, uNight);
  col = mix(col, frameCol, frame);

  // 纯白模模式（uPbrMix = 0）
  if (uPbrMix < 0.999) {
    float clayShade = 0.86 + 0.14 * clamp(dot(N, normalize(vec3(0.45, 0.72, 0.52))), -0.4, 1.0);
    vec3 clayGlass = lin(vec3(0.839, 0.867, 0.894)) * clayShade;
    clayGlass = mix(clayGlass, lin(vec3(0.68, 0.71, 0.75)), frame * 0.45);
    col = mix(clayGlass, col, clamp(uPbrMix, 0.0, 1.0));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}
`;

export function getShopWindowMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNight: { value: 0 },
        uSunset: { value: 0 },
        uPbrMix: { value: 1.0 },
        uSkyTint: { value: SKY_PRESETS.day.sky.clone() },
        uHorizonTint: { value: SKY_PRESETS.day.horizon.clone() },
      },
    ]),
    vertexShader,
    fragmentShader,
    fog: true,
  });
  _mat.name = 'ShopWindowInterior';
  _mat.extensions = { derivatives: true };
  _mat.userData.shared = true;
  _mat.userData.isAnimeGlass = true;
  return _mat;
}

export function setShopWindowTimeOfDay(tod) {
  const m = getShopWindowMaterial();
  if (typeof tod === 'number' && Number.isFinite(tod)) {
    const n = THREE.MathUtils.clamp(tod, 0, 1);
    const sunset = Math.sin(n * Math.PI);
    m.uniforms.uNight.value = n;
    m.uniforms.uSunset.value = sunset;
    if (n < 0.5) {
      const k = n * 2.0;
      m.uniforms.uSkyTint.value.lerpColors(SKY_PRESETS.day.sky, SKY_PRESETS.sunset.sky, k);
      m.uniforms.uHorizonTint.value.lerpColors(SKY_PRESETS.day.horizon, SKY_PRESETS.sunset.horizon, k);
    } else {
      const k = (n - 0.5) * 2.0;
      m.uniforms.uSkyTint.value.lerpColors(SKY_PRESETS.sunset.sky, SKY_PRESETS.night.sky, k);
      m.uniforms.uHorizonTint.value.lerpColors(SKY_PRESETS.sunset.horizon, SKY_PRESETS.night.horizon, k);
    }
    return;
  }
  const key = typeof tod === 'string' ? tod.trim().toLowerCase() : 'day';
  if (key === 'night' || key === 'midnight') {
    m.uniforms.uNight.value = 1.0;
    m.uniforms.uSunset.value = 0.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.night.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.night.horizon);
  } else if (key === 'sunset' || key === 'dusk' || key === 'evening' || key === 'dawn' || key === 'sunrise') {
    m.uniforms.uNight.value = 0.46;
    m.uniforms.uSunset.value = 1.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.sunset.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.sunset.horizon);
  } else {
    m.uniforms.uNight.value = 0.0;
    m.uniforms.uSunset.value = 0.0;
    m.uniforms.uSkyTint.value.copy(SKY_PRESETS.day.sky);
    m.uniforms.uHorizonTint.value.copy(SKY_PRESETS.day.horizon);
  }
}

export function setShopWindowAtmosphere(atmo) {
  if (!atmo || typeof atmo !== 'object') return;
  const m = getShopWindowMaterial();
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
      ? pos * 0.45
      : 0.45 + (pos - 1.0) * 0.55;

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
    _tmpColorA.lerp(_tmpFogColor, cloud * 0.45);
    _tmpColorB.lerp(_tmpFogColor, cloud * 0.55);
  }
  m.uniforms.uSkyTint.value.copy(_tmpColorA);
  m.uniforms.uHorizonTint.value.copy(_tmpColorB);
}

export function setShopWindowPbrMix(mix) {
  const m = getShopWindowMaterial();
  m.uniforms.uPbrMix.value = THREE.MathUtils.clamp(Number.isFinite(mix) ? mix : 1.0, 0, 1);
}
