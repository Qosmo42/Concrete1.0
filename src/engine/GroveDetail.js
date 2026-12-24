import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

// 限于已知的静态植物原型。树木实例、风动材质、灯光与完整碰撞模型沿用近景。
const CARDS = /^(?:Anime_\w+|River\w+)CutoutCrown$/;
const BLOSSOM = /^BauhiniaCanopy(?:Mid|Blush|Magenta)(?:_Tile_|$)/;
const FOREST = /^(?:PanlongForestCanopy|MaanshanForestCanopy|YufengForest.*(?:Canopy|Blossoms))/;

function prototypeKind(mesh) {
  if (!mesh.isInstancedMesh || !mesh.count || mesh.geometry.index || Array.isArray(mesh.material)) return '';
  const name = mesh.geometry.name;
  if (CARDS.test(name) || BLOSSOM.test(mesh.name)) return 'cards';
  if (name === 'Anime_ForkingTreeTrunk') return 'trunk';
  if (FOREST.test(mesh.name) && !mesh.material.map && !mesh.material.vertexColors) return 'mountain';
  return '';
}

// 每张 2×2 弧面叶片远看只需一个四边形。保持每片的 UV、朝向、外缘和透光间隙，
// 平面略向原拱心回填。2 种叶簇的三角形顶点顺序不同，按 UV 找到各自四角。
function flatLeaves(source) {
  const { position, normal, color, uv } = source.attributes;
  if (!uv || !normal || !color || position.count % 24 !== 0) return null;
  const corners = new Array(4);
  const indices = [];
  const p = new THREE.Vector3(),
    d = new THREE.Vector3();
  const xyz = [],
    colors = [],
    normals = [],
    tex = [];
  for (let i = 0; i < position.count; i += 24) {
    corners.fill(-1);
    let center = -1;
    for (let j = i; j < i + 24; j++) {
      const u = uv.getX(j),
        v = uv.getY(j);
      if (u === 0.5 && v === 0.5) center = j;
      if ((u === 0 || u === 1) && (v === 0 || v === 1)) corners[u + v * 2] = j;
    }
    if (center < 0 || corners.length !== 4 || !corners.every((x) => x >= 0)) return null;
    const start = xyz.length / 3;
    d.fromBufferAttribute(position, center);
    for (const c of corners) d.addScaledVector(p.fromBufferAttribute(position, c), -0.25);
    for (const c of corners) {
      p.fromBufferAttribute(position, c).addScaledVector(d, 0.53);
      xyz.push(p.x, p.y, p.z);
      normals.push(normal.getX(c), normal.getY(c), normal.getZ(c));
      colors.push(color.getX(c), color.getY(c), color.getZ(c));
      tex.push(uv.getX(c), uv.getY(c));
    }
    indices.push(start + 2, start, start + 3, start, start + 1, start + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.setIndex(indices);
  return g;
}

// 保留根部、主干和第一层四向分枝。仅裁去藏在树冠内部的细梢和相接圆柱的端盖。
function bareTrunk(source) {
  if (source.attributes.position.count !== 216 * 3) return null;
  const g = new THREE.BufferGeometry();
  const ids = [];
  let at = 0;
  for (const segments of [7, 7, 5, 5, 5, 5]) {
    for (let i = 0; i < segments * 6; i++) ids.push(at + i);
    at += segments * 12;
  }
  for (const [name, attr] of Object.entries(source.attributes)) {
    const vertices = [];
    for (const i of ids) {
      for (let j = 0; j < attr.itemSize; j++) vertices.push(attr.getComponent(i, j));
    }
    g.setAttribute(name, new THREE.Float32BufferAttribute(vertices, attr.itemSize));
  }
  return g;
}

// 山林原型是互相嵌套的实心树冠。沿三层不同仰角取外缘轮廓，远看只绘制外壳。
function hillside(source) {
  const pos = source.attributes.position;
  const points = new Map();
  const v = new THREE.Vector3();
  for (const vertical of [-1.6, 0.06, 1.25]) {
    for (let j = 0; j < 7; j++) {
      const angle = (j / 7) * Math.PI * 2;
      const d = new THREE.Vector3(Math.sin(angle), vertical, Math.cos(angle));
      let score = -Infinity,
        k = -1;
      for (let i = 0; i < pos.count; i++) {
        const n = v.fromBufferAttribute(pos, i).dot(d);
        if (n > score) {
          k = i;
          score = n;
        }
      }
      if (k >= 0) points.set(k, new THREE.Vector3().fromBufferAttribute(pos, k));
    }
  }
  return points.size > 4 ? new ConvexGeometry([...points.values()]) : null;
}

function makePrototype(source, kind) {
  if (Object.values(source.attributes).some((a) => !a.array?.length)) return null;
  const result = kind === 'cards' ? flatLeaves(source) : kind === 'trunk' ? bareTrunk(source) : hillside(source);
  if (result) {
    result.computeBoundingSphere();
    result.name = (source.name || kind) + '_Distant';
  }
  return result;
}

export function createGroveDetail() {
  const cache = new Map();
  const seen = new WeakSet();
  const entries = [];
  const swaps = [];
  const eye = new THREE.Vector3();
  let count = 0;
  function add(root) {
    root.traverse((mesh) => {
      const kind = prototypeKind(mesh);
      if (!kind || seen.has(mesh)) return;
      seen.add(mesh);
      const source = mesh.geometry;
      if (!cache.has(source)) cache.set(source, makePrototype(source, kind));
      const far = cache.get(source);
      if (!far) return;
      mesh.updateWorldMatrix(true, false);
      if (!mesh.boundingBox) mesh.computeBoundingBox();
      if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      if (mesh.boundingBox.isEmpty()) return;
      // 旧树组部分关闭了视锥判断，静态实例可以用各自包围球参与主相机、阴影和倒影的独立判断。
      mesh.frustumCulled = true;
      const box = mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      entries.push({ mesh, box, source, far, scale: kind === 'mountain' ? 0.35 : 0.204, distant: false });
    });
  }
  function apply(camera, height) {
    if (!camera?.isPerspectiveCamera || !(height > 0)) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const scale = Math.max(890, height * Math.abs(camera.projectionMatrix.elements[5]));
    for (const item of entries) {
      const { mesh, box, source, far } = item;
      if (!mesh.visible || mesh.geometry !== source) continue;
      const distance = scale * item.scale * (item.distant ? 0.875 : 1);
      item.distant = box.distanceToPoint(eye) > distance;
      if (!item.distant) continue;
      swaps.push(item);
      mesh.geometry = far;
    }
    count = swaps.length;
  }
  function restore() {
    for (const { mesh, source } of swaps) mesh.geometry = source;
    swaps.length = 0;
  }
  function dispose() {
    restore();
    for (const geo of cache.values()) geo?.dispose();
    cache.clear();
    entries.length = 0;
  }
  return {
    add,
    apply,
    restore,
    dispose,
    getStats: () => ({ registered: entries.length, far: count, prototypes: cache.size }),
  };
}
