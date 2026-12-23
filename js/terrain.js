// Real terrain (AWS Terrain Tiles, LINZ DEM for NZ) draped with Esri World Imagery, built in the browser at load time.
import * as THREE from 'three';
import { GEO } from './sunstudy.js';

const D2R = Math.PI / 180;
const KX = 111319.5 * Math.cos(GEO.lat * D2R), KY = 111132.9;
export const toENU = (lat, lon) => [(lon - GEO.lon) * KX, (lat - GEO.lat) * KY];
const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2y = (lat, z) => { const r = lat * D2R; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
const x2lon = (x, z) => x / 2 ** z * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / 2 ** z; return Math.atan(Math.sinh(n)) / D2R; };

function loadImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = url; });
}
const DEM = z => (x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const IMG = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

async function demTile(z, x, y) {
  const im = await loadImage(DEM(z)(x, y));
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return h;
}

export async function buildTerrain(scene, { radiusKm = 22, onProgress = () => {}, renderer } = {}) {
  const z = 12, group = new THREE.Group(); group.name = 'terrain'; scene.add(group);
  const x0 = Math.floor(lon2x(GEO.lon - radiusKm * 1000 / KX, z)), x1 = Math.floor(lon2x(GEO.lon + radiusKm * 1000 / KX, z));
  const y0 = Math.floor(lat2y(GEO.lat + radiusKm * 1000 / KY, z)), y1 = Math.floor(lat2y(GEO.lat - radiusKm * 1000 / KY, z));
  const tiles = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) tiles.push([x, y]);
  // site elevation in the DEM, so the model's ground sits at y = 0
  const tx = lon2x(GEO.lon, z), ty = lat2y(GEO.lat, z);
  const siteTile = await demTile(z, Math.floor(tx), Math.floor(ty));
  const h0 = siteTile[Math.floor((ty % 1) * 256) * 256 + Math.floor((tx % 1) * 256)];
  const R = 6371008.8, k = 0.13;
  const sampler = { tiles: new Map(), h0 };
  let done = 0;
  const N = 64;
  await Promise.all(tiles.map(async ([x, y]) => {
    try {
      const h = await demTile(z, x, y); sampler.tiles.set(x + '/' + y, h);
      const pos = new Float32Array((N + 1) * (N + 1) * 3), uv = new Float32Array((N + 1) * (N + 1) * 2);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const fx = i / N, fy = j / N;
        const lon = x2lon(x + fx, z), lat = y2lat(y + fy, z);
        const [e, n] = toENU(lat, lon); const dist = Math.hypot(e, n);
        const px = Math.min(255, Math.round(fx * 255)), py = Math.min(255, Math.round(fy * 255));
        let hh = h[py * 256 + px] - h0;
        // flatten the immediate neighbourhood to the surveyed ground level
        const f = THREE.MathUtils.smoothstep(dist, 160, 450); hh = hh * f - 0.35 * (1 - f);
        hh -= dist * dist * (1 - k) / (2 * R);
        const o = (j * (N + 1) + i);
        pos[o * 3] = e; pos[o * 3 + 1] = hh; pos[o * 3 + 2] = -n; uv[o * 2] = fx; uv[o * 2 + 1] = 1 - fy;
      }
      const g = new THREE.PlaneGeometry(1, 1, N, N);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ color: '#8a8f7a', roughness: 1, metalness: 0 });
      const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = false; group.add(mesh);
      // imagery: 2x2 tiles at z+1
      const c = document.createElement('canvas'); c.width = c.height = 512; const cg = c.getContext('2d');
      await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([a, b]) => {
        try { const im = await loadImage(IMG(z + 1, 2 * x + a, 2 * y + b)); cg.drawImage(im, a * 256, b * 256); } catch (e) { }
      }));
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
      mat.map = t; mat.color.set('#ffffff'); mat.needsUpdate = true;
    } catch (e) { console.warn('terrain tile failed', x, y, e); }
    onProgress(++done / tiles.length);
  }));
  return { group, sampler, h0 };
}

// High-resolution imagery for the street around the house (flat, ~520 m square)
export async function buildNearGround(scene, renderer, { z = 18, halfM = 260 } = {}) {
  const group = new THREE.Group(); group.name = 'nearGround'; scene.add(group);
  const xa = Math.floor(lon2x(GEO.lon - halfM / KX, z)), xb = Math.floor(lon2x(GEO.lon + halfM / KX, z));
  const ya = Math.floor(lat2y(GEO.lat + halfM / KY, z)), yb = Math.floor(lat2y(GEO.lat - halfM / KY, z));
  const jobs = [];
  for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) jobs.push((async () => {
    try {
      const im = await loadImage(IMG(z, x, y));
      const t = new THREE.Texture(im); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const [e0, n0] = toENU(y2lat(y, z), x2lon(x, z)), [e1, n1] = toENU(y2lat(y + 1, z), x2lon(x + 1, z));
      const g = new THREE.PlaneGeometry(e1 - e0, n0 - n1); g.rotateX(-Math.PI / 2); g.translate((e0 + e1) / 2, -0.03, -(n0 + n1) / 2);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
      m.receiveShadow = true; group.add(m);
    } catch (e) { }
  })());
  await Promise.all(jobs);
  return group;
}

export function peakPositions(peaks, sampler) {
  return peaks.map(p => {
    const [e, n] = toENU(p.lat, p.lon); const d = Math.hypot(e, n);
    const y = (p.ele - 353.6) - d * d * 0.87 / (2 * 6371008.8);
    const brg = (Math.atan2(e, n) / D2R + 360) % 360;
    const elevAngle = Math.atan2(y - 1.2, d) / D2R;
    return { ...p, pos: new THREE.Vector3(e, y, -n), dist: d, brg, elevAngle };
  });
}
