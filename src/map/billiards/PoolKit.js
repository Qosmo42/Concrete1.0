import * as THREE from 'three';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';
import { markShared, mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
export {
  boxPart as box,
  cylPart as cyl,
  torusPart as ring,
} from '../landmarks/luobozhou-sunset-bar/LuobozhouBarKit.js';

export const ink = 0x17232c,
  walnut = 0x6f3e30,
  brass = 0xd5a259,
  cream = 0xffebbd;

const palette = {
  fan: { main: 0x934934, light: 0xffc17d, dark: '#602b27', title: 'NAN FENG', tint: '#ffcc88' },
  steel: { main: 0x2d526e, light: 0x91e8eb, dark: '#16324a', title: 'BAI ZHOU', tint: '#bdeefa' },
  deco: { main: 0x573048, light: 0xffdc8e, dark: '#372438', title: 'BEI CHEN', tint: '#ffc77b' },
  wave: { main: 0x304c6b, light: 0xc2acff, dark: '#22324f', title: 'XI DI', tint: '#cbbbff' },
  arcade: { main: 0x246057, light: 0x92dec5, dark: '#133935', title: 'QING YUN', tint: '#9fe0c7' },
};
export const colors = (h) => palette[h.style];
const shared = new Map();
export function prototypeFor(key, make) {
  if (!shared.has(key)) shared.set(key, markShared(make()));
  return shared.get(key);
}

export function finish(kind) {
  return prototypeFor('poolMaterial:' + kind, () => {
    if (kind === 'glass')
      return new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.23,
        color: 0x8be0ed,
        depthWrite: false,
      });
    if (kind === 'lamps') return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') });
    // Soft fill in an enclosed hall, independent of the city's time of day.
    if (kind === 'inside') {
      mat.emissive.set(0xffffff);
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance *= diffuseColor.rgb * (.54 + .20 * max(0., (vec4(normal, 0.) * viewMatrix).y));'
        );
      };
      mat.customProgramCacheKey = () => 'club-interior-1';
    }
    return mat;
  });
}

// The only grid obstacles are the buildings and the entrance display cases.
// Indoor meshes use the same dimensions as the indoor controller's AABBs.
export function mesh(parent, geo, material, name, obstacle = false, placements = null) {
  const m = placements ? new THREE.InstancedMesh(geo, material, placements.length) : new THREE.Mesh(geo, material);
  if (placements) {
    const matrix = new THREE.Matrix4();
    placements.forEach(({ lx, lz }, i) => m.setMatrixAt(i, matrix.makeTranslation(lx, 0, lz)));
  }
  m.name = name;
  m.userData.skipAnimeOutline = true;
  m.userData.obstacle = obstacle; // collision-allow-passthrough: trim belongs to the parent wall or indoor furniture AABB
  parent.add(m);
  return m;
}
export const join = (parts, name) => mergeWithVertexColors(parts, { name });

export function surface(w, h, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

export function letter(c, s, x, y, size, color, max, align = 'center') {
  c.fillStyle = color;
  c.font = '900 ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(s, x, y, max);
}
export function disc(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

// Decals are inset a few millimetres proud of solid frames. One atlas per
// venue, with edge padding so neighbouring UVs cannot bleed across letters.
export function prints(width, height) {
  const vertices = [],
    uv = [],
    indices = [];
  function panel(sx, sy, sw, sh, x, y, z, w, h, yaw = 0) {
    const o = vertices.length / 3;
    const c = (Math.cos(yaw) * w) / 2,
      s = (Math.sin(yaw) * w) / 2;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      vertices.push(x + c * u, y + h * v * 0.5, z - s * u);
      uv.push((sx + (u > 0 ? sw - 1 : 1)) / width, 1 - (sy + (v < 0 ? sh - 1 : 1)) / height);
    }
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    return g;
  }
  return { panel, build };
}
