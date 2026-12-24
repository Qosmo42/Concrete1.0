import * as THREE from 'three';
import { createCollector } from '../landmarks/fengqing-port/FengqingKit.js';
import { mergeColoredTriangles } from '../../player/ProceduralAssetUtils.js';
import { addPart } from './PromenadeMaterials.js';
import { streetMaterial } from './StreetLight.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

// 小件按碰撞和材质分桶。每种颜色共用收集器，最终只提交一份有顶点色的网格。
export function streetParts() {
  const byColor = new Map();
  const part = (color) => {
    let col = byColor.get(color);
    if (!col) {
      col = createCollector();
      byColor.set(color, col);
    }
    return col;
  };
  part.geometry = (name) => {
    const geometry = mergeColoredTriangles(byColor, name);
    byColor.clear();
    return geometry;
  };
  part.finish = (parent, name, lib, optics, physics) => {
    const geometry = part.geometry(name);
    if (!geometry) return null;
    return addPart(parent, name, geometry, streetMaterial(lib, { vertex: true, ...optics }), physics);
  };
  return part;
}

export function streetAtlas(w, h, paint) {
  const page = createScaledCanvas2D(w, h);
  if (!page) return null;
  paint(page.ctx);
  const tex = new THREE.CanvasTexture(page.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 4 });
  return tex;
}

// 从人行道正视，四角顺序为左下、右下、右上、左上。向内缩一个逻辑像素防止串色。
export function signs(w, h) {
  const pos = [],
    uv = [],
    ids = [];
  return {
    face([a, b, c, d], [x = 0, y = 0, width = w, height = h] = []) {
      const i = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      ids.push(i, i + 1, i + 2, i, i + 2, i + 3);
      const l = (x + 1) / w,
        r = (x + width - 1) / w,
        top = 1 - (y + 1) / h,
        bottom = 1 - (y + height - 1) / h;
      uv.push(l, bottom, r, bottom, r, top, l, top);
    },
    finish(parent, name, lib, tex, opts) {
      if (!pos.length || !tex) return null;
      const geo = new THREE.BufferGeometry();
      geo.setIndex(ids);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const mat = streetMaterial(lib, {
        side: THREE.DoubleSide,
        day: 0.38,
        fill: 1.24,
        map: tex,
        tint: 0xfff0de,
        ...opts,
      });
      return addPart(parent, name, geo, mat);
    },
  };
}

// 原点取物体落脚点。x 从观者左到右，z 朝向观者。
export function streetFrame(x, y, z, yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const p = (u, v, depth = 0) => [x + c * u + s * depth, y + v, z - s * u + c * depth];
  p.yaw = yaw;
  p.box = (part, u, v, depth, w, h, d, angle = 0) => part.pushBox(...p(u, v, depth), w, h, d, yaw + angle);
  p.face = (u, v, depth, w, h) => [
    p(u - w / 2, v - h / 2, depth),
    p(u + w / 2, v - h / 2, depth),
    p(u + w / 2, v + h / 2, depth),
    p(u - w / 2, v + h / 2, depth),
  ];
  return p;
}

// 纸灯收口、铜箍、压褶灯罩及丝穗。挂点在檐下，最下端低于挂点 1.12 倍尺寸。
export function lantern(parts, bulbs, [x, y, z], scale, color, rings = 8) {
  const band = parts(0x863d26),
    gold = bulbs(0xffcb6a),
    skin = bulbs(color);
  const shell = (col, a, b, r, R) =>
    col.pushCylinder(x, y - b * scale, z, R * scale, r * scale, (b - a) * scale, rings);
  shell(band, 0, 0.14, 0.023, 0.023);
  shell(band, 0.12, 0.19, 0.14, 0.14);
  shell(gold, 0.18, 0.22, 0.148, 0.148);
  shell(skin, 0.22, 0.32, 0.14, 0.268);
  shell(skin, 0.32, 0.59, 0.268, 0.268);
  shell(skin, 0.59, 0.69, 0.268, 0.14);
  shell(gold, 0.69, 0.73, 0.148, 0.148);
  shell(band, 0.73, 0.78, 0.14, 0.12);
  shell(gold, 0.78, 0.87, 0.025, 0.045);
  shell(parts(0xeb4734), 0.87, 1.12, 0.049, 0.072);
}
