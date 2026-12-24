import * as THREE from 'three';
import { markShared } from './ProceduralAssetUtils.js';
import { Relief } from './VehicleDetails.js';
import { bikePlateCodes as plates } from './VehiclePlates.js';

// A single small atlas on the existing paint pass for the five road bikes.
// The lower left corner stays white for parts with no decal coordinates.
let artwork;
export function applyBikeAtlas(material) {
  if (material.map || typeof document === 'undefined') return;
  if (!artwork) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 512, 512);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    Object.values(plates).forEach((id, i) => {
      const x = 12 + (i % 3) * 166,
        y = 12 + Math.floor(i / 3) * 116;
      g.fillStyle = '#edb63c';
      g.fillRect(x, y, 148, 96);
      g.strokeStyle = '#262b32';
      g.lineWidth = 3;
      g.strokeRect(x + 4, y + 4, 140, 88);
      g.fillStyle = '#212735';
      g.font = 'bold 32px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText('桂 B', x + 74, y + 26);
      g.font = '900 40px "Arial Narrow",monospace';
      g.fillText(id, x + 74, y + 66, 128);
      for (const k of [20, 128]) {
        g.beginPath();
        g.arc(x + k, y + 20, 4, 0, Math.PI * 2);
        g.fill();
      }
    });
    for (let i = 0; i < 3; i++) {
      const x = 86 + 166 * i,
        y = 325;
      g.fillStyle = '#242c38';
      g.beginPath();
      g.arc(x, y, 75, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = i === 1 ? '#ddd0a7' : '#131c29';
      g.beginPath();
      g.arc(x, y, 69, 0, Math.PI * 2);
      g.fill();
      const ink = i === 1 ? '#253749' : '#d4ebf5';
      for (let k = 0; k <= 30; k++) {
        const a = (0.776 + k * 0.049) * Math.PI;
        g.lineWidth = k % 3 === 0 ? 4 : 1.8;
        g.strokeStyle = k > 24 ? '#d45139' : ink;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * 63, y + Math.sin(a) * 63);
        g.lineTo(x + Math.cos(a) * (k % 3 === 0 ? 50 : 57), y + Math.sin(a) * (k % 3 === 0 ? 50 : 57));
        g.stroke();
      }
      g.fillStyle = ink;
      g.font = 'bold 18px sans-serif';
      g.fillText(i === 2 ? 'RPM' : 'km/h', x, y + 29);
      g.lineWidth = 5;
      g.strokeStyle = '#f65941';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 45, y + 27);
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
    }
    artwork = markShared(new THREE.CanvasTexture(canvas));
    artwork.name = 'LiuzhouMotorcycleDecals';
    artwork.colorSpace = THREE.SRGBColorSpace;
    artwork.anisotropy = 4;
  }
  material.map = artwork;
  material.needsUpdate = true;
}

function detail(entries, geo, x, y, w, h) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + w * uv.getX(i)) / 512, 1 - (y + h * (1 - uv.getY(i))) / 512);
  entries.push({ geo, color: 0xffffff, keepUv: true, nearOnly: true });
}

export function bikePlate(entries, id, y, z, tilt = 0.21) {
  const i = Object.keys(plates).indexOf(id);
  const holder = new THREE.BoxGeometry(0.191, 0.131, 0.013);
  holder.rotateX(tilt).translate(0, y, z);
  entries.push({ geo: holder, color: 0x232b35, keepAtDistance: true });
  const sign = new THREE.PlaneGeometry(0.178, 0.116);
  sign.rotateY(Math.PI).translate(0, 0, -0.0075).rotateX(tilt).translate(0, y, z);
  detail(entries, sign, 13 + (i % 3) * 166, 13 + Math.floor(i / 3) * 116, 146, 94);
}

export function bikeGauge(entries, kind, x, y, z, r, tilt) {
  const dial = new THREE.CircleGeometry(r, 12);
  dial.rotateY(Math.PI).rotateX(tilt).translate(x, y, z);
  detail(entries, dial, 12 + kind * 166, 251, 148, 148);
}

export function roundLamp(entries, y, z, r) {
  const g = new Relief();
  g.turn(
    3,
    0,
    y,
    z,
    [
      [r * 1.21, -0.031, 0x344254],
      [r * 1.16, -0.002, 0xabb2bc],
      [r * 1.04, 0.003, 0xf6efd9],
      [r * 0.95, 0.0035, 0x293542],
    ],
    14,
  );
  g.strip(
    [
      [-0.71 * r, y + 0.42 * r, z + 0.004],
      [0, y + 0.62 * r, z + 0.004],
      [0.56 * r, y + 0.51 * r, z + 0.004],
    ],
    [0, 0.007, 0],
    0xe0ede9,
    3,
  );
  for (let i = -2; i <= 2; i++)
    g.strip(
      [
        [r * i * 0.291, y - 0.59 * r, z + 0.004],
        [r * i * 0.291, y + 0.397 * r, z + 0.004],
      ],
      [0.0026, 0, 0],
      0x606e7d,
      3,
    );
  g.strip(
    [
      [-r * 0.84, y - 0.28 * r, z + 0.004],
      [r * 0.84, y - 0.28 * r, z + 0.004],
    ],
    [0, 0.005, 0],
    0x394657,
    3,
  );
  entries.push({ geo: g.geometry(), nearOnly: true });
}

export function motorcycleMirrors(entries, x, y, z, r) {
  const g = new Relief();
  for (const s of [-1, 1]) {
    g.turn(
      -3,
      s * x,
      y,
      z,
      [
        [r, 0.002, 0x394656],
        [r * 0.88, 0.005, 0xbec8cc],
        [0, 0.006, 0x758e9e],
      ],
      10,
    );
    g.bezel(s * x, y + 0.34 * r, z - 0.007, r * 0.99, 0.006, 0.002, 0xd6e9ec, -1);
  }
  entries.push({ geo: g.geometry(), nearOnly: true });
}

// Little alternating bands on the upright imply a coil without a full tube.
export function shockWinding(g, x, y, z, rise, travel, r, color, n = 7) {
  const sign = Math.sign(x),
    outer = x + sign * r;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    g.strip(
      [
        [outer, y + t * rise, z + travel * t - r],
        [outer, y + t * rise + (rise / n) * 0.38, z + travel * t + r],
      ],
      [0, 0.009, 0],
      color,
      sign,
    );
  }
}
