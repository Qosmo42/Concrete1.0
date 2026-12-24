import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief, distantAxles, steelWheel, shadeFromSill, windowSeal } from './VehicleDetails.js';
import { box, cylinder, rod, quad, decal, shell as cabShell, assembleTwoSeatCar } from './ShopTruckModel.js';
import { markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

// Game-scale dimensions, +Z points to the front of the cab.
const dims = Object.freeze({
  length: 4.56,
  width: 1.61,
  height: 1.91,
  wheelBase: 2.79,
  track: 1.37,
  wheelR: 0.295,
  radius: 0.93,
});
const layout = {
  mirrorWheels: true,
  name: 'LiujiangFlowerTruck',
  hinge: [0, 0.782, -2.22],
  openAngle: -1.65,
  axles: [1.44, -1.35],
  wheel: [0.36, 1.055, 1.52],
  seatY: 0.61,
  seatZ: 1.15,
  lightY: 0.84,
};
const mint = 0x90b9a1,
  deepMint = 0x577e6e,
  ivory = 0xf1e7cf,
  ink = 0x344448,
  steel = 0x9daba5;
const rootGreen = 0x426d50,
  leafGreen = 0x779952,
  rubber = 0x32363b;
const labels = {
  shop: [12, 12, 670, 170],
  plate: [12, 200, 346, 96],
  instruments: [380, 202, 412, 149],
  tag: [12, 325, 266, 105],
};
let cached;

function lettering() {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  function panel([x, y, w, h], bg, draw) {
    g.save();
    g.translate(x, y);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(w, h);
    g.restore();
  }
  function text(str, x, y, size, col, face = 'serif') {
    g.fillStyle = col;
    g.font = 'bold ' + size + 'px ' + face;
    g.fillText(str, x, y);
  }
  panel(labels.shop, '#eee4c8', (w, h) => {
    g.strokeStyle = '#416756';
    g.lineWidth = 3;
    g.strokeRect(7, 7, w - 14, h - 14);
    g.save();
    g.translate(102, 87);
    g.rotate(-0.28);
    g.strokeStyle = '#496f52';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, 50);
    g.lineTo(0, -14);
    g.stroke();
    g.fillStyle = '#6d8959';
    g.beginPath();
    g.ellipse(-13, 18, 16, 7, 0.43, 0, 2 * Math.PI);
    g.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      g.fillStyle = i % 2 ? '#ce747c' : '#dc9493';
      g.beginPath();
      g.ellipse(Math.sin(a) * 19, -21 + Math.cos(a) * 17, 12, 18, -a, 0, 2 * Math.PI);
      g.fill();
    }
    g.fillStyle = '#e1a654';
    g.beginPath();
    g.arc(0, -21, 9, 0, 2 * Math.PI);
    g.fill();
    g.restore();
    text('柳 江 花 铺', 390, 72, 79, '#34594b');
    text('LIUJIANG   •   FLORIST', 389, 132, 24, '#8d6557', 'sans-serif');
  });
  panel(labels.plate, '#325779', (w, h) => text(modelPlates.flowertruck, w / 2, h / 2, 52, '#f3edd7', 'sans-serif'));
  panel(labels.tag, '#f1e7d3', (w, h) => text('今日鲜花', w / 2, h / 2, 50, '#455d4d'));
  panel(labels.instruments, '#263938', (w, h) => {
    for (const cx of [w * 0.27, w * 0.73]) {
      for (let i = 0; i < 11; i++) {
        const a = (0.81 + i * 0.14) * Math.PI;
        g.strokeStyle = '#e9dfc4';
        g.lineWidth = i % 2 ? 2 : 4;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * 45, 77 + Math.sin(a) * 45);
        g.lineTo(cx + Math.cos(a) * 54, 77 + Math.sin(a) * 54);
        g.stroke();
      }
    }
    g.strokeStyle = '#e8ad73';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(w * 0.73, 77);
    g.lineTo(w * 0.73 + 26, 45);
    g.stroke();
    text('km/h', w * 0.27, 105, 18, '#e3dac1', 'sans-serif');
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function facetedGeometry(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.computeVertexNormals();
  return g;
}
// A folded blade catches the light differently on each side of its midrib.
function leaf(parts, x, y, z, angle, length, width, color = leafGreen) {
  const tip = [x + length * Math.cos(angle), y + length * 0.62, z + length * Math.sin(angle)];
  const mid = [(x + tip[0]) * 0.5, y + length * 0.51, (z + tip[2]) * 0.5];
  const left = [mid[0] - width * Math.sin(angle), mid[1] - 0.023, mid[2] + width * Math.cos(angle)];
  const right = [mid[0] + width * Math.sin(angle), mid[1] - 0.023, mid[2] - width * Math.cos(angle)];
  const base = [x, y, z];
  const faces = [base, left, mid, left, tip, mid, mid, tip, right, mid, right, base];
  parts.push({ geo: facetedGeometry(faces), color });
}
// Petals share a small cupped centre, with a scalloped rim and a visible reverse.
function bloom(parts, x, y, z, r, angle, palette, petals) {
  const outward = new THREE.Vector3(Math.cos(angle), 0.72 + Math.abs(Math.sin(angle * 2)), Math.sin(angle)).normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), outward);
  const geoAt = (points, color) => parts.push({ geo: facetedGeometry(points), color, pos: [x, y, z], rot: rotation });
  const point = (a, d, h) => [Math.cos(a) * d, Math.sin(a) * d, h];
  const faces = [[], []],
    centre = [];
  for (let n = 0; n < petals; n++) {
    const a = (n * Math.PI * 2) / petals,
      b = Math.PI / petals;
    const root = point(a, 0.2 * r, 0),
      l = point(a - b * 0.9, 0.76 * r, 0.13 * r),
      tip = point(a, r, 0.27 * r),
      rr = point(a + b * 0.9, 0.76 * r, 0.13 * r);
    faces[n % 2].push(root, l, tip, root, tip, rr);
    centre.push([0, 0, 0.16 * r], point(a, 0.3 * r, 0.09 * r), point(a + 2 * b, 0.3 * r, 0.09 * r));
  }
  geoAt(faces[0], palette[0]);
  geoAt(faces[1], palette[1]);
  geoAt(centre, palette[2]);
}

function fillBucket(parts, middle, { x, z, base, height, flowers, type, phase }) {
  const bucketTop = base + 0.34;
  cylinder(parts, 0x829b92, x, base + 0.16, z, 0.162, 0.112, 0.32, null, 10);
  cylinder(parts, 0xb6c2b2, x, bucketTop - 0.01, z, 0.169, 0.162, 0.032, null, 10);
  cylinder(parts, rootGreen, x, bucketTop + 0.003, z, 0.148, 0.148, 0.006, null, 10);
  // Folded kraft-paper collars and a ribbon knotted against the pail.
  const wrap=new Relief();
  const paper=type==='sun'?0xe5b267:type==='peach'?0xf4cdc6:type==='spike'?0xc7b4ce:0xebe4cb;
  const ribbon=type==='sun'||type==='white'?0xa85252:0xf3e6c8;
  const edge=(a,r,y)=>[x+r*Math.sin(a),y,z+r*Math.cos(a)];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4+phase,b=a+Math.PI/4;
    const axis=Math.abs(Math.sin(a+.393))>.707?Math.sign(Math.sin(a+.393)):3*Math.sign(Math.cos(a+.393));
    wrap.face([edge(a,.114,bucketTop),edge(b,.114,bucketTop),edge(b,.165,bucketTop+.086+(i%2)*.038),
      edge(a,.165,bucketTop+.124-(i%2)*.038)],paper,axis,[.49,.58,1.1,.89]);
  }
  wrap.turn(2,x,base+.219,z,[[.153,0,ribbon],[.156,.025,ribbon]],10);
  wrap.bezel(x,base+.232,z-.155,.086,.032,.012,ribbon,-1);
  wrap.bezel(x,base+.232,z-.159,.022,.036,.007,0xb8885e,-1);
  parts.push({geo:wrap.geometry()});
  // A loose spiral of backing foliage and folded sleeves between the flowers and pail.
  for (let n = 0; n < 13; n++) {
    const a = phase + n * 2.4;
    const t = (n % 5) / 5;
    leaf(
      parts,
      x + 0.047 * Math.cos(a),
      bucketTop + 0.03 + t * 0.12,
      z + 0.047 * Math.sin(a),
      a,
      0.15 + t * 0.082,
      0.044 + t * 0.019,
      [0x688567, 0x849f78, 0x528367][n % 3],
    );
  }
  if (type === 'peach' || type === 'white') {
    for (let i = 0; i < 8; i++) {
      const a = phase + (i * Math.PI) / 4,
        b = a + Math.PI / 4;
      const rim = (angle, index) => [
        x + 0.17 * Math.cos(angle),
        bucketTop + 0.115 + 0.055 * Math.cos((index * Math.PI) / 2),
        z + 0.17 * Math.sin(angle),
      ];
      const point = (angle) => [x + 0.092 * Math.cos(angle), bucketTop - 0.025, z + 0.092 * Math.sin(angle)];
      parts.push({ geo: quad([point(a), point(b), rim(b, i + 1), rim(a, i)]), color: i % 3 ? 0xd7b58b : 0xe8cca4 });
    }
  }
  const palette =
    type === 'sun'
      ? [0xf1b638, 0xfad362, 0x664834]
      : type === 'peach'
        ? [0xe78485, 0xf2ac9d, 0xe6ba64]
        : [0xefe5cf, 0xfff4df, 0xd5a348];
  for (let i = 0; i < flowers; i++) {
    const a = i * 2.4 + phase,
      spread = 0.085 + Math.sqrt(i / flowers) * 0.175;
    const px = x + Math.cos(a) * spread,
      pz = z + Math.sin(a) * spread;
    const top = bucketTop + height * (0.66 + 0.34 * (1 - i / flowers)) + 0.035 * Math.sin(i * 3 + phase);
    rod(parts, rootGreen, [x + 0.033 * Math.cos(a), bucketTop, z + 0.033 * Math.sin(a)], [px, top, pz], 0.007);
    for (let j = 1; j <= 2; j++) {
      const t = 0.23 + j * 0.19;
      leaf(
        parts,
        x + (px - x) * t,
        bucketTop + (top - bucketTop) * t,
        z + (pz - z) * t,
        a + j * 1.9,
        0.141 + j * 0.016,
        0.043,
      );
    }
    if (type === 'spike') {
      for (let k = 0; k < 4; k++) {
        const t = k / 4,
          rad = 0.038 * (1 - t * 0.67);
        parts.push({
          geo: new THREE.OctahedronGeometry(rad, 0),
          color: k % 2 ? 0xb19bcf : 0x907aad,
          pos: [px + Math.sin(k * 2) * 0.011, top - 0.12 + t * 0.18, pz + Math.cos(k * 2) * 0.011],
          scale: [1, 1.32, 1],
        });
      }
    } else
      bloom(
        parts,
        px,
        top,
        pz,
        type === 'sun' ? 0.135 : type === 'peach' ? 0.108 : 0.083,
        a,
        palette,
        type === 'sun' ? 8 : 6,
      );
    if (i % 2 === 0)
      middle.push({
        geo: new THREE.IcosahedronGeometry(type === 'spike' ? 0.064 : 0.098, 0),
        color: type === 'spike' ? 0xa68cbf : palette[0],
        pos: [px, top, pz],
        scale: [1, type === 'spike' ? 1.7 : 0.66, 1],
      });
  }
  // A single tapered mass spans the stand, pot and distant foliage.
  const crown=bucketTop+height*.85;
  cylinder(middle, rootGreen, x, (crown+.79)/2, z, .185, .116, crown-.79, null, 6);
}

function buildPrototype() {
  const shell = [],
    cab = [],
    cargo = [],
    glass = [],
    signs = [],
    lamps = [],
    door = [],
    wheel = [],
    steering = [],
    middle = [];
  const build = (parts) => markShared(mergeWithVertexColors(parts));
  const deck = 0.783;
  // Cab-over nose, arch cut out of each door skin, and a real rear cab window.
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-2.19, 0.44);
  for (let n = 0; n <= 12; n++) {
    const a = (n * Math.PI) / 12;
    sideProfile.lineTo(-1.44 - 0.331 * Math.cos(a), 0.31 + 0.331 * Math.sin(a));
  }
  sideProfile.lineTo(-0.48, 0.36);
  sideProfile.lineTo(-0.43, 1.12);
  sideProfile.lineTo(-1.97, 1.13);
  sideProfile.lineTo(-2.2, 0.92);
  sideProfile.closePath();
  for (const s of [-1, 1]) {
    const x = s * 0.755;
    const panel = new THREE.ExtrudeGeometry(sideProfile, { depth: 0.044, bevelEnabled: false }).rotateY(Math.PI / 2);
    shell.push({ geo: panel, color: mint, pos: [x - 0.022, 0, 0] });
    box(shell, deepMint, x, 0.75, 1.26, 0.058, 0.035, 1.59);
    box(shell, ink, x, 1.128, 1.22, 0.057, 0.041, 1.48);
    box(shell, ivory, x, 1.49, 0.476, 0.09, 0.755, 0.12, 0.12);
    rod(shell, ivory, [x, 1.12, 1.97], [s * 0.7, 1.834, 1.61], 0.049);
    box(shell, ink, s * 0.783, 1.013, 0.686, 0.029, 0.037, 0.142, 0.15);
    box(shell, deepMint, s * 0.78, 0.887, 0.573, 0.012, 0.33, 0.014);
    rod(shell, ink, [x, 1.18, 1.78], [s * 0.873, 1.24, 1.75], 0.018);
    box(shell, deepMint, s * 0.89, 1.26, 1.74, 0.12, 0.16, 0.098, 0.23);
    box(shell, 0xb2c3bd, s * 0.89, 1.26, 1.685, 0.096, 0.12, 0.008);
    glass.push({
      geo: quad([
        [x, 1.15, 0.51],
        [x, 1.15, 1.95],
        [s * 0.7, 1.82, 1.6],
        [s * 0.7, 1.82, 0.51],
      ]),
    });
    box(shell, ink, s * 0.56, 0.876, 2.182, 0.326, 0.156, 0.047, 0.19);
    box(lamps, 0xffe6bd, s * 0.554, 0.888, 2.211, 0.218, 0.103, 0.022, 0.18);
    box(lamps, 0xe2933b, s * 0.691, 0.874, 2.207, 0.043, 0.087, 0.024);
    // Drop sides, rim rail, ribs and corner latches.
    box(shell, mint, s * 0.79, 0.974, -0.897, 0.052, 0.367, 2.61, 0);
    box(shell, deepMint, s * 0.79, 1.165, -0.897, 0.061, 0.034, 2.62);
    for (const z of [-2.12, -1.53, -0.85, -0.17, 0.33]) box(shell, deepMint, s * 0.822, 0.966, z, 0.021, 0.318, 0.024);
    for (const z of [-2.13, 0.33]) box(shell, steel, s * 0.837, 1.09, z, 0.019, 0.066, 0.076);
    box(shell, ink, s * 0.68, 0.657, -1.35, 0.184, 0.068, 0.39);
    box(shell, ink, s * 0.68, 0.32, -1.696, 0.163, 0.247, 0.023);
    box(cab, 0x7b9185, s * 0.724, 0.89, 1.24, 0.043, 0.33, 0.82);
    box(cab, ivory, s * 0.689, 0.929, 1.3, 0.064, 0.042, 0.33);
    decal(signs, labels.shop, s * 0.838, 0.978, -0.978, 1.09, 0.266, (s * Math.PI) / 2);
    box(shell, ink, s * 0.574, 0.543, -2.22, 0.29, 0.128, 0.05);
    box(lamps, 0xad493b, s * 0.526, 0.55, -2.249, 0.134, 0.08, 0.018);
    box(lamps, 0xe2933b, s * 0.64, 0.55, -2.249, 0.067, 0.08, 0.018);
  }
  box(shell, ink, 0, 0.41, -0.02, 1.18, 0.14, 4.31);
  box(shell, deepMint, 0, 0.51, 1.29, 1.18, 0.085, 1.65);
  box(shell, mint, 0, 0.775, 2.055, 1.51, 0.47, 0.25, 0.15);
  box(shell, mint, 0, 1.036, 2.06, 1.52, 0.098, 0.36, 0.21, [0.17, 0, 0]);
  box(shell, ivory, 0, 0.558, 2.157, 1.53, 0.14, 0.16, 0.25);
  box(shell, ink, 0, 0.859, 2.186, 0.73, 0.159, 0.02);
  for (const y of [0.818, 0.865, 0.912]) box(shell, steel, 0, y, 2.2, 0.69, 0.008, 0.009);
  for (const s of [-1, 1]) box(shell, 0xae423f, s * 0.052, 0.888, 2.218, 0.12, 0.036, 0.017, 0, [0, 0, s * 0.31]);
  box(shell, ivory, 0, 1.867, 1.046, 1.54, 0.1, 1.28, 0.34);
  box(shell, mint, 0, 0.877, 0.463, 1.5, 0.69, 0.062);
  box(shell, ivory, 0, 1.762, 0.463, 1.49, 0.13, 0.065);
  for (const x of [-0.658, 0.658]) box(shell, ivory, x, 1.469, 0.463, 0.19, 0.478, 0.062);
  glass.push({
    geo: quad([
      [-0.567, 1.21, 0.461],
      [0.567, 1.21, 0.461],
      [0.567, 1.7, 0.461],
      [-0.567, 1.7, 0.461],
    ]),
  });
  glass.push({
    geo: quad([
      [-0.732, 1.124, 1.99],
      [0.732, 1.124, 1.99],
      [0.7, 1.819, 1.616],
      [-0.7, 1.819, 1.616],
    ]),
  });
  for (const x of [-0.36, 0.33]) box(shell, ink, x, 1.154, 1.987, 0.43, 0.013, 0.015, 0, [0, 0, 0.08]);
  // Low open bed and slatted florist's platform.
  box(shell, deepMint, 0, 0.731, -0.904, 1.61, 0.088, 2.68);
  for (let i = 0; i < 8; i++)
    box(shell, i % 2 ? 0xb89a73 : 0xc3a37e, (i - 3.5) * 0.187, deck, -0.897, 0.177, 0.025, 2.59);
  box(shell, mint, 0, 0.968, 0.395, 1.58, 0.36, 0.065);
  box(shell, ink, 0, 0.485, -2.218, 1.4, 0.084, 0.084);
  box(door, mint, 0, 0.18, 0, 1.54, 0.36, 0.049, 0.12);
  box(door, deepMint, 0, 0.359, 0, 1.55, 0.032, 0.057);
  for (const x of [-0.69, -0.29, 0.29, 0.69]) box(door, deepMint, x, 0.178, -0.029, 0.035, 0.302, 0.016);
  for (const x of [-0.48, 0.48]) cylinder(shell, steel, x, 0.786, -2.224, 0.023, 0.023, 0.14, [0, 0, Math.PI / 2], 8);
  decal(signs, labels.plate, 0, 0.551, 2.241, 0.39, 0.109, 0);
  decal(signs, labels.plate, 0, 0.516, -2.265, 0.37, 0.105, Math.PI);

  // A two-seat cab with a visible dash, steering column and a canvas florist's apron.
  for (const x of [-0.36, 0.36]) {
    box(cab, 0x6c8177, x, 0.601, 1.14, 0.49, 0.143, 0.49, 0.23);
    box(cab, 0x6c8177, x, 0.884, 0.919, 0.46, 0.46, 0.117, 0.21, [-0.1, 0, 0]);
    box(cab, 0xa7b5a5, x, 0.909, 0.983, 0.36, 0.33, 0.032, 0.14, [-0.1, 0, 0]);
    box(cab, 0x799084, x, 1.173, 0.89, 0.244, 0.145, 0.107, 0.17);
  }
  box(cab, ink, 0, 1.037, 1.835, 1.44, 0.185, 0.376, 0.14);
  box(cab, 0xb9c3ac, 0, 1.016, 1.648, 1.34, 0.052, 0.02);
  box(cab, ink, 0.36, 1.186, 1.79, 0.43, 0.142, 0.145, 0.16);
  decal(signs, labels.instruments, 0.36, 1.188, 1.714, 0.373, 0.123, Math.PI);
  for (const x of [-0.57, -0.11, 0.056, 0.61]) {
    box(cab, ink, x, 1.009, 1.632, 0.116, 0.038, 0.015);
    box(cab, steel, x, 1.01, 1.623, 0.087, 0.006, 0.005);
  }
  box(cab, ink, 0, 0.623, 1.34, 0.16, 0.096, 0.28, 0.18);
  rod(cab, ink, [0, 0.66, 1.38], [0, 0.804, 1.3], 0.017);
  cylinder(cab, deepMint, 0, 0.817, 1.3, 0.03, 0.036, 0.044);
  rod(cab, ink, [0.36, 1.01, 1.67], [0.36, 1.055, 1.52], 0.03);
  steering.push({ geo: new THREE.TorusGeometry(0.161, 0.018, 5, 20), color: ink });
  box(steering, deepMint, 0, -0.013, 0, 0.286, 0.028, 0.019);
  box(steering, ink, 0, -0.018, -0.008, 0.124, 0.072, 0.039, 0.15);
  rod(cab, ink, [0, 1.82, 1.6], [0, 1.716, 1.573], 0.011);
  box(cab, ink, 0, 1.71, 1.569, 0.194, 0.062, 0.033, 0.19);
  box(cab, steel, 0, 1.71, 1.55, 0.168, 0.042, 0.006);
  box(cab, 0xb68868, -0.47, 0.71, 1.13, 0.26, 0.039, 0.19, 0, [0, -0.18, 0]);
  box(cab, ivory, -0.47, 0.733, 1.13, 0.034, 0.009, 0.18, 0, [0, -0.18, 0]);

  // Tall sunflowers behind the cab, coral and ivory bouquets at the tail.
  const arrangements = [
    [-0.42, 0.05, 0.27, 0.67, 6, 'sun'],
    [0.34, -0.04, 0.2, 0.66, 7, 'spike'],
    [-0.36, -0.68, 0.13, 0.46, 7, 'peach'],
    [0.4, -0.76, 0.14, 0.47, 7, 'white'],
    [-0.46, -1.42, 0, 0.36, 6, 'white'],
    [0.12, -1.6, 0, 0.39, 7, 'peach'],
    [0.47, -1.27, 0, 0.42, 6, 'spike'],
  ];
  for (const [x, z, rise, height, count, type] of arrangements) {
    const base = deck + 0.02 + rise;
    if (rise) {
      box(cargo, 0xac805e, x, deck + rise / 2, z, 0.38, rise, 0.39);
      box(cargo, 0xdec3a0, x, base - 0.026, z, 0.4, 0.031, 0.4);
    }
    fillBucket(cargo, middle, { x, z, base, height, flowers: count, type, phase: z * 6.7 + x });
  }
  for (const x of [-0.66, 0.66]) {
    box(cargo, 0x876a4c, x, 0.846, -0.84, 0.048, 0.102, 2.16);
    for (const z of [-1.7, -0.82, 0.15]) box(cargo, steel, x, 0.898, z, 0.062, 0.012, 0.036);
  }
  rod(cargo, 0x896b4d, [-0.49, 0.82, -1.8], [-0.49, 1.35, -1.79], 0.011);
  box(cargo, ivory, -0.49, 1.34, -1.79, 0.26, 0.114, 0.025);
  decal(signs, labels.tag, -0.49, 1.34, -1.807, 0.24, 0.097, Math.PI);
  wheel.push(...steelWheel(dims.wheelR, 0.166, 0xdcd6bd, deepMint, 5));
  const trim = new Relief(),
    latches = new Relief();
  windowSeal(trim, [0.732, 1.124, 1.99], [0.7, 1.819, 1.616], 1, { wiper: false });
  windowSeal(trim, [0.567, 1.21, 0.461], [0.567, 1.7, 0.461], -1, { demister: false, wiper: false });
  trim.surround(0, 0.551, 2.239, 0.438, 0.149, 0.021, 0.017, -0.003, 0x333732);
  trim.surround(0, 0.516, -2.265, 0.413, 0.135, 0.024, 0.016, -0.004, 0x282d34, -1);
  trim.bezel(0, 0.68, 2.212, 0.854, 0.075, 0.031, 0x293338);
  trim.bezel(0, 0.68, 2.214, 0.765, 0.012, 0.004, 0x758278);
  trim.bezel(0, 1.021, 2.162, 1.29, 0.012, 0.004, 0x3d6256);
  for (const side of [-1, 1]) {
    const p = (x, y, z) => [side * x, y, z];
    // Rolled steel rear fender, with its own lip around the tyre.
    const arc = Array.from({ length: 11 }, (_, i) => {
      const a = (i - 5) * 0.248;
      return p(0.781, 0.295 + 0.366 * Math.cos(a), -1.35 + 0.366 * Math.sin(a));
    });
    trim.strip(arc, [-0.192 * side, 0, 0], ink, 2);
    trim.strip(arc, [0, -0.044, 0], ink, side);
    trim.strip(arc.slice(1, -1), [0, -0.009, 0], 0x768987, side);
    trim.wheelWell(side, 0.591, 0.308, 1.44, 0.341);
    trim.surround(side * 0.554, 0.888, 2.215, 0.272, 0.146, 0.021, 0.016, 0.007, 0xc7c5a3);
    trim.surround(side * 0.554, 0.888, 2.224, 0.242, 0.117, 0.015, 0.011, -0.002, 0x28323a);
    for (let i = -3; i <= 3; i++) trim.bezel(side * 0.554 + i * 0.026, 0.883, 2.228, 0.004, 0.077, 0.001, 0x93a398);
    trim.bezel(side * 0.548, 0.862, 2.229, 0.2, 0.007, 0.002, 0x7a7d71);
    trim.bezel(side * 0.573, 0.55, -2.249, 0.231, 0.012, 0.004, 0x312c2f, -1);
    trim.bezel(side * 0.581, 0.57, -2.259, 0.184, 0.006, 0.002, 0xff8a6c, -1);
    trim.surround(side * 0.57, 0.55, -2.25, 0.258, 0.117, 0.017, 0.016, 0.009, 0x4c5552, -1);
    trim.bezel(side * 0.585, 0.545, 2.222, 0.146, 0.047, 0.016, 0x54685f);
    trim.bezel(side * 0.585, 0.545, 2.226, 0.112, 0.025, 0.009, 0xd2c89f);
    trim.strip([p(0.792, 0.971, 2.08), p(0.792, 0.989, 0.526)], [0, 0.011, 0], 0x55786b, side);
    trim.strip([p(0.793, 1.101, 1.974), p(0.793, 1.099, 0.519)], [0, -0.018, 0], 0x35544b, side);
    trim.strip([p(0.793, 0.63, 0.549), p(0.793, 0.634, 1.064)], [0, -0.014, 0], 0xd1d7b3, side);
    for (const z of [-2.12, -1.528, -0.163, 0.313]) {
      trim.turn(
        side,
        0.839 * side,
        1.084,
        z,
        [
          [0.018, 0, 0x2c443d],
          [0, 0.004, 0xc4c6b8],
        ],
        7,
      );
      trim.strip([p(0.838, 0.824, z), p(0.838, 0.901, z)], [0, 0, 0.022], 0x3b594f, side);
    }
    for (let j = 0; j < 3; j++)
      trim.strip(
        [p(0.819, 0.847 + j * 0.113, -2.11), p(0.819, 0.847 + j * 0.113, -1.563)],
        [0, -0.015, 0],
        0x65927d,
        side,
      );
    latches.bezel(side * 0.691, 0.304, -0.052, 0.092, 0.09, 0.015, 0x42504e, -1);
    latches.bezel(side * 0.691, 0.305, -0.054, 0.075, 0.026, 0.008, 0xb5bdab, -1);
    latches.bezel(side * 0.495, 0.163, -0.031, 0.177, 0.058, 0.011, 0x7d342b, -1);
    latches.bezel(side * 0.495, 0.17, -0.034, 0.138, 0.025, 0.006, 0xf37b62, -1);
  }
  for (let j = 0; j < 3; j++) latches.bezel(0, 0.092 + 0.077 * j, -0.028, 1.251, 0.018, 0.008, 0x749e89, -1);
  shell.push({ geo: trim.geometry() });
  door.push({ geo: latches.geometry() });
  box(middle, mint, 0, 0.758, 1.302, 1.51, 0.65, 1.796);
  cabShell(middle, 0x748c88, [
    [0.429, 0.717, 1.062, 1.811],
    [1.656, 0.719, 1.067, 1.835],
    [2.116, 0.722, 1.066, 1.134],
  ]);
  box(middle, ivory, 0, 1.867, 1.046, 1.54, 0.1, 1.28, 0.25);
  box(middle, deepMint, 0, 0.75, -0.9, 1.6, 0.14, 2.65);
  for (const s of [-1, 1]) {
    box(middle, mint, s * 0.79, 0.974, -0.897, 0.052, 0.367, 2.61);
  }
  box(middle, ink, 0, 0.533, -0.886, 1.26, 0.302, 2.704);
  for (const side of [-1, 1]) {
    box(middle, mint, side * 0.719, 1.43, 0.456, 0.066, 0.799, 0.064);
    box(middle, mint, side * 0.721, 1.45, 1.89, 0.065, 0.898, 0.06, 0, [-0.587, 0, 0]);
  }
  const far = distantAxles(dims, layout.axles, 0.15, rubber, ivory);
  far.bezel(0, 0.85, 2.221, 0.81, 0.134, 0.019, ink);
  far.bezel(0, 0.53, 2.222, 1.32, 0.143, 0.036, ink);
  far.bezel(0, 0.56, -2.24, 0.39, 0.11, 0.012, 0x375184, -1);
  middle.push({ geo: far.geometry() });
  const needle = build([
    {
      geo: facetedGeometry([
        [0, -0.002, 0],
        [0, 0.002, 0],
        [0.041, 0, 0],
      ]),
      color: 0xf1a878,
    },
  ]);
  return {
    needle,
    body: shadeFromSill(build([...shell, ...cab]),.28,1.116,.51),
    cargo: build(cargo),
    middle: build(middle),
    glass: build(glass),
    signs: build(signs),
    hatch: build(door),
    lamps: build(lamps),
    wheel: build(wheel),
    steering: build(steering),
    paint: markShared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
    flowers: markShared(
      new THREE.MeshToonMaterial({
        vertexColors: true,
        gradientMap: getAnimeToonGradient('crisp3'),
        side: THREE.DoubleSide,
      }),
    ),
    glazing: markShared(
      new THREE.MeshBasicMaterial({
        color: 0xa4c5c5,
        transparent: true,
        opacity: 0.15,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    lettering: markShared(new THREE.MeshBasicMaterial({ map: lettering() })),
  };
}

export function createFlowerTruck(materials, { isRemote = false } = {}) {
  cached ??= buildPrototype();
  const truck = assembleTwoSeatCar(cached, dims, layout, isRemote);
  const needle = new THREE.Mesh(cached.needle, cached.paint);
  needle.name = 'SpeedometerNeedle';
  needle.position.set(0.446, 1.186, 1.711);
  truck.lod0Group.add(needle);
  const updateTruck = truck.update;
  truck.update = (dt, state = {}) => {
    updateTruck(dt, state);
    const kmh = Math.min(100, Math.abs(state.speed || 0) * 3.6);
    needle.rotation.z = Math.PI * (-0.19 + kmh * 0.014);
  };
  truck.update(0);
  return truck;
}
