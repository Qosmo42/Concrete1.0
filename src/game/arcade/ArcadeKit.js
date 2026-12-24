import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import { mergeWithVertexColors, getOrCreateCached, markShared } from '../../player/ProceduralAssetUtils.js';

export const ink = 0x243441, deep = 0x172735, steel = 0x4a626c, cream = 0xffe5be, paper = 0xfff3d7;
export const teal = 0x217567, mint = 0x75edc2, coral = 0xe05b3b, sun = 0xffb34c, wood = 0xad7046;
export const plum = 0x873e4c, aqua = 0x368699;
export const PI = Math.PI, half = PI * 0.5;
export const yRot = angle => [0, angle, 0];
const cache = new Map();
const unit = (id, fn) => getOrCreateCached(cache, id, fn);
const up = new THREE.Vector3(0, 1, 0);

function paint() {
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap:getAnimeToonGradient('crisp3'),
    emissive: 0xffefd5, emissiveIntensity: 0.54 });
  // 室内保留赛璐璐明暗面，常亮部分也按物件颜色调制，避免黑夜丢失层次。
  mat.customProgramCacheKey = () => 'mixc-house-v1';
  mat.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
  };
  return markShared(mat);
}

function parts() {
  const list = [];
  function add(geo, color, x, y, z, scale, rot) {
    list.push({ geo, color, pos:[x, y, z], scale, rot });
  }
  function box(c, x, y, z, w, h, d, rot) {
    add(unit('box', () => new THREE.BoxGeometry()), c, x, y, z, [w,h,d], rot);
  }
  function rounded(c, x, y, z, w, h, d, radius = 0.08, rot) {
    add(unit('round:' + [w,h,d,radius], () => new RoundedBoxGeometry(w,h,d,1,radius)), c, x,y,z,1,rot);
  }
  function cyl(c, x,y,z, r,h, rot = null, sides = 12, top = 1) {
    add(unit('c:' + [top, sides], () => new THREE.CylinderGeometry(top, 1, 1, sides)), c, x,y,z,[r,h,r],rot);
  }
  function ring(c, x,y,z, r,tube, rot, span = PI*2, steps = 28) {
    add(unit('o:' + [r,tube,span,steps], () => new THREE.TorusGeometry(r,tube,6,steps,span)), c,x,y,z,1,rot);
  }
  function rail(c, x1,y1,z1, x2,y2,z2, r, sides=6) {
    const vec = new THREE.Vector3(x2-x1,y2-y1,z2-z1);
    const len = vec.length();
    const rot = new THREE.Quaternion().setFromUnitVectors(up, vec.normalize());
    cyl(c,(x1+x2)*0.5,(y1+y2)*0.5,(z1+z2)*0.5,r,len,rot,sides);
  }
  function mesh(name, mat, solid) {
    if (!list.length) return null;
    const m = new THREE.Mesh(mergeWithVertexColors(list,{name}), mat);
    m.name = name;
    if (solid) {
      m.userData.obstacle = true;
      m.userData.isThinBarrier = true;
    } else {
      m.userData.obstacle = false; // collision-allow-passthrough: floor markings, recessed lettering or overhead trim
    }
    m.userData.skipPlanarReflection = true;
    return m;
  }
  return { box, rounded, cyl, ring, rail, add, mesh };
}

export function newBatch() {
  const solid = parts(), trim = parts(), lit = parts();
  function finish(parent, name) {
    const mat = unit('paint', paint);
    const bright = unit('lit', () => new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false }));
    for (const m of [solid.mesh(name + 'Frames',mat,true),trim.mesh(name + 'Detail',mat,false),lit.mesh(name + 'Light',bright,false)]) {
      if (m) parent.add(m);
    }
  }
  return { solid, trim, lit, finish };
}

export function textureMaterial(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map:t, toneMapped:false });
}

export function print(g, text, x, y, size, color, width, align='center') {
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.font = '900 ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  g.fillText(text,x,y,width);
}

// 大小字分别在同一张图上排版，沿着顶棚、机台与桌边分布的所有灯箱只画一次。
export function placards(parent, name, columns = 4, rows = 12, scale = 1) {
  const canvas = document.createElement('canvas');
  const width = 512 * columns, height = 160 * rows;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  const slots = new Map(), prints = [];
  let map;
  function paintSlot(i, draw) {
    g.save();
    g.translate(i % columns * 512, Math.floor(i / columns) * 160);
    g.beginPath(); g.rect(0,0,512,160); g.clip();
    draw(g);
    g.restore();
    if (map) map.needsUpdate = true;
  }
  function face(key, x, y, z, w, h, rotation, draw) {
    if (!slots.has(key)) {
      const i = slots.size;
      if (i >= columns * rows) throw new Error('Arcade print atlas is full');
      const u = i % columns, v = Math.floor(i / columns);
      paintSlot(i,draw);
      const geo = new THREE.PlaneGeometry(1,1), uv = geo.attributes.uv;
      for (let n=0;n<uv.count;n++) uv.setXY(n,(u*512 + 3 + uv.getX(n)*506)/width,
        1-(v*160 + 3 + (1-uv.getY(n))*154)/height);
      slots.set(key,geo);
    }
    prints.push({ geo:slots.get(key), keepUv:true, pos:[x,y,z], scale:[w,h,1], rot:rotation });
  }
  function label(text, sub, accent, x,y,z,w,h,yaw=0) {
    face([text, sub, accent].join('|'), x,y,z,w,h,yRot(yaw), ctx => {
      ctx.fillStyle = '#172935'; ctx.fillRect(0,0,512,160);
      ctx.lineWidth=3; ctx.strokeStyle = accent; ctx.strokeRect(10,10,492,140);
      for (const u of [24,478]) {
        ctx.fillStyle=accent; ctx.fillRect(u,52,10,56);
      }
      print(ctx,text,256,sub ? 63 : 82,sub ? 64 : 91,'#fff4df',404);
      if (sub) print(ctx,sub,256,121,27,accent,424);
    });
  }
  function finish() {
    const m = new THREE.Mesh(mergeWithVertexColors(prints, { name }), textureMaterial(canvas));
    map = m.material.map;
    for (const geo of slots.values()) geo.dispose();
    m.name = name;
    m.userData.obstacle = false; // collision-allow-passthrough: graphics on solid cabinets and overhead signs
    parent.add(m);
  }
  return { face, label, finish, paintSlot };
}
