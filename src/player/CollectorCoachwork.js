// Shared construction jigs for the garage coupes. Each body is lofted from its own measured-in-metres stations.
import * as THREE from 'three';
import { Relief, roadWheel } from './VehicleDetails.js';
import { assembleCompactCar, box, cylinder, decal, quad, rod, shell } from './ShopTruckModel.js';
import { createBlobShadow, markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

export const charcoal = 0x252b31,
  rubber = 0x30323a,
  chrome = 0xc4cbd0,
  alloy = 0x909da8;
export const merged = (parts) => markShared(mergeWithVertexColors(parts));
const numberPlate = [0, 0, 464, 112],
  badge = [470, 0, 548, 112],
  cluster = [0, 126, 680, 200],
  stripe = [690, 126, 328, 188];
const prototypes = new Map();

function paintAtlas(c) {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  function fill(r, col) {
    g.fillStyle = col;
    g.fillRect(...r);
  }
  function text(s, x, y, font, col) {
    g.fillStyle = col;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font;
    g.fillText(s, x, y);
  }
  fill(numberPlate, c.electric ? '#c7e6bd' : '#294c77');
  g.strokeStyle = c.electric ? '#427359' : '#d9e6e6';
  g.lineWidth = 4;
  g.strokeRect(6, 6, 452, 100);
  text(c.plate, 232, 58, 'bold 69px sans-serif', c.electric ? '#243a33' : '#f7f0dd');
  fill(badge, '#263039');
  text(c.wordmark, 744, 60, 'italic bold 55px sans-serif', '#f1e8d2');
  fill(stripe, c.decalBG ?? '#303b44');
  text(c.sideMark, 854, 210, 'italic bold 63px sans-serif', c.decalInk ?? '#e8ddca');
  text(c.sideSmall, 854, 269, 'bold 28px sans-serif', c.decalInk ?? '#e8ddca');
  fill(cluster, '#232a30');
  if (c.digital) {
    text('N     |     POWER', 340, 176, 'bold 32px monospace', '#b0e9db');
    for (let i = 0; i < 18; i++) {
      g.fillStyle = i > 14 ? '#ed8467' : '#65cfbd';
      g.fillRect(52 + i * 32, 226 - i * 1.6, 24, 13 + i * 1.6);
    }
    text('H₂   READY', 152, 292, '23px monospace', '#c6d0c0');
    text('km/h', 540, 291, '23px monospace', '#c6d0c0');
  } else {
    for (const [i, cx] of [115, 340, 565].entries()) {
      g.beginPath();
      g.arc(cx, 226, 82, 0, Math.PI * 2);
      g.strokeStyle = c.gaugeRim ?? '#bdc5b7';
      g.lineWidth = 6;
      g.stroke();
      for (let j = 0; j <= 12; j++) {
        const a = ((j - 6) * Math.PI) / 9;
        g.strokeStyle = j > 10 ? '#ef906c' : '#f7ead4';
        g.lineWidth = j % 2 ? 2 : 4;
        g.beginPath();
        g.moveTo(cx + 73 * Math.sin(a), 226 - 73 * Math.cos(a));
        g.lineTo(cx + 62 * Math.sin(a), 226 - 62 * Math.cos(a));
        g.stroke();
        if (!(j % 3))
          text(
            String(j * (i === 1 ? 15 : 0.5)),
            cx + 48 * Math.sin(a),
            226 - 48 * Math.cos(a),
            'bold 17px sans-serif',
            '#e3d9c5',
          );
      }
      if (i !== 1) {
        const a = i === 0 ? -0.7 : 0.58;
        g.strokeStyle = '#ff975f';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(cx, 226);
        g.lineTo(cx + 55 * Math.sin(a), 226 - 55 * Math.cos(a));
        g.stroke();
      }
      text(['RPM', 'km/h', 'TEMP'][i], cx, 265, '14px sans-serif', '#ded9c9');
    }
  }
  g.fillStyle = '#ff995f';
  g.fillRect(0, 332, 24, 12);
  for (let i = 0; i < 10; i++) {
    g.fillStyle = '#232a30';
    g.fillRect(i * 96, 352, 96, 144);
    text(String(i), i * 96 + 48, 426, 'bold 110px monospace', '#d8ffee');
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function panel(parts, color, points) {
  // Exterior and cockpit see opposite faces of the thin, folded metal.
  parts.push({ geo: quad(points), color }, { geo: quad([...points].reverse()), color });
}
function sectionAt(stations, z) {
  const i = stations.findIndex((s) => s[0] >= z);
  if (i <= 0) return i === 0 ? stations[0] : stations.at(-1);
  const a = stations[i - 1],
    b = stations[i],
    t = (z - a[0]) / (b[0] - a[0]);
  return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function buildSkin(p, c) {
  const { stations, axles, radius, cabin } = c,
    [tail, rt, ft, nose] = cabin;
  const ends = [stations[0][0], stations.at(-1)[0]];
  const zs = new Set([...stations.map((s) => s[0]), tail, nose, ...(c.doorRange ?? [])]);
  const clearance = radius + 0.033;
  const skin = new Relief();
  for (const z of axles)
    for (let j = 0; j <= 16; j++) zs.add(z + clearance * Math.sin(-Math.PI / 2 + (j * Math.PI) / 16));
  const slices = [...zs]
    .sort((a, b) => a - b)
    .map((z) => {
      const [, w, y] = sectionAt(stations, z);
      const dist = Math.min(...axles.map((az) => Math.abs(z - az)));
      const base =
        !c.open && dist < clearance - 1e-7
          ? radius + Math.sqrt(Math.max(0, clearance * clearance - dist * dist))
          : c.sill;
      const archLift = c.archLift ?? 0.025;
      const bulge = archLift * Math.max(0, 1 - dist / (clearance * 1.9));
      const shoulder = Math.max(base + 0.045, y - (c.rollDown ?? 0.06) + bulge);
      const bridge = c.doorRange && z >= c.doorRange[1] && z <= nose;
      const topY = bridge ? Math.max(y, c.belt - 0.042) : y;
      return { z, w, y: topY, base, shoulder: Math.max(shoulder, topY - 0.052) };
    });
  for (let i = 1; i < slices.length; i++) {
    const a = slices[i - 1],
      b = slices[i],
      mid = (a.z + b.z) / 2;
    for (const side of [-1, 1]) {
      const outer = (q) => [side * q.w, q.shoulder, q.z],
        bottom = (q) => [side * (q.w - 0.023), q.base, q.z];
      const inside = (q) => [side * (q.w - c.shoulder), Math.max(q.y, q.base + 0.029), q.z];
      const ridge = (q) => [side * (q.w - c.shoulder * 0.4), q.shoulder * 0.42 + q.y * 0.58 + 0.013, q.z];
      const crease = (q) => [side * (q.w + 0.006), q.base + (q.shoulder - q.base) * 0.52, q.z];
      if (!c.doorRange || mid < c.doorRange[0] || mid > c.doorRange[1]) {
        // Cabin liner, floor and wheel wells already close the inside. Single
        // outward faces leave room for an actual rolled lip and belt crease.
        const lower = (q) => [side * (q.w - 0.014), q.base + 0.023, q.z];
        const flank = c.flank ?? c.color;
        skin.face([bottom(a), bottom(b), lower(b), lower(a)], flank, side, [0.37, 0.37, 0.62, 0.62]);
        skin.face([lower(a), lower(b), crease(b), crease(a)], flank, side, [0.55, 0.55, 0.96, 0.96]);
        skin.face([crease(a), crease(b), outer(b), outer(a)], c.color, side, [0.82, 0.82, 1.08, 1.08]);
        skin.face([outer(a), outer(b), ridge(b), ridge(a)], c.color, 2, [0.86, 0.86, 1.22, 1.22]);
        skin.face([ridge(a), ridge(b), inside(b), inside(a)], c.highlight ?? c.color, 2, [1.08, 1.08, 0.9, 0.9]);
      }
      if ((mid < tail && !c.hatch) || mid > nose) {
        panel(p.body, c.color, [
          inside(a),
          inside(b),
          [0, b.y + (c.crown ?? 0.022), b.z],
          [0, a.y + (c.crown ?? 0.022), a.z],
        ]);
      }
      if (!c.open && mid > tail && mid < nose) {
        // Close the old gap between the swept outer shoulder and the sill
        // of the glasshouse. Keep the opening clear on scissor-door cars.
        if (!c.doorRange || mid < c.doorRange[0] || mid > c.doorRange[1]) {
          const belt = (q) => [side * (c.windowBase - 0.009), c.belt - 0.004, q.z];
          skin.face([inside(a), inside(b), belt(b), belt(a)], c.color, 2);
        }
      }
      if (a.base > c.sill + 0.02 || b.base > c.sill + 0.02) {
        panel(p.body, charcoal, [
          bottom(a),
          bottom(b),
          [side * (b.w - 0.2), b.base, b.z],
          [side * (a.w - 0.2), a.base, a.z],
        ]);
      }
    }
  }
  if (!c.open)
    for (const sign of [-1, 1])
      for (const axle of axles) {
        const x = sign * (c.track / 2 - (c.tireWidth ?? 0.19) * 0.64);
        const liner = [[x, c.sill, axle - clearance]];
        for (let i = 0; i <= 16; i++) {
          const a = (Math.PI * i) / 16;
          liner.push([x, radius + clearance * Math.sin(a), axle - clearance * Math.cos(a)]);
        }
        liner.push([x, c.sill, axle + clearance]);
        skin.face(liner, 0x131923, sign);
      }
  p.body.push({ geo: skin.geometry() });
  for (const z of ends) {
    const [, w, y] = sectionAt(stations, z);
    const top = c.hatch && z < 0 ? 0.475 : y;
    box(p.body, c.color, 0, (c.sill + top) / 2, z - (z > 0 ? 0.017 : -0.017), w * 1.94, top - c.sill, 0.046, 0.1);
  }
  // Interior floor and bulkheads are independent of the hood. No solid block passes through the occupants.
  const floor = c.floor ?? 0.17;
  if (c.hatch) box(p.body, charcoal, 0, 0.463, -1.3, 1.36, 0.055, 0.72);
  box(p.body, charcoal, 0, floor, (tail + nose) / 2, c.open ? 0.96 : c.width - 0.3, 0.065, nose - tail + 0.05);
  for (const z of c.hatch ? [nose] : [tail, nose]) {
    const [, w, y] = sectionAt(stations, z);
    box(p.body, charcoal, 0, (floor + y) / 2, z, 2 * w - 0.22, y - floor, 0.07);
  }
  for (const s of [-1, 1]) {
    const z = (tail + nose) / 2;
    if (!c.doorRange && !c.open)
      box(
        p.body,
        c.trim ?? charcoal,
        s * (c.width / 2 - 0.14),
        (floor + c.belt) / 2,
        z,
        0.05,
        c.belt - floor,
        nose - tail - 0.12,
      );
    if (!c.open)
      box(
        p.body,
        c.color,
        s * (c.width / 2 - 0.071),
        c.sill,
        (axles[0]+axles[1])/2,
        0.14,
        0.09,
        Math.min(nose - tail, axles[0] - axles[1] - 2 * clearance - .018),
      );
  }
  // Keep the arch cut-outs in the distance model. A solid sill used to
  // obscure the top two thirds of the tyres at the LOD boundary.
  const midSkin=new Relief();
  const keys=new Set(stations.map(([z])=>z));
  if(!c.open) for(const z of axles)for(let j=0;j<=16;j+=2)
    keys.add(z+clearance*Math.sin(-Math.PI/2+j*Math.PI/16));
  const contour=slices.filter(q=>keys.has(q.z));
  for(let k=1;k<contour.length;k++){
    const a=contour[k-1],b=contour[k];
    for(const side of [-1,1]){
      const foot=q=>[side*q.w,q.base,q.z];
      const lip=q=>[side*q.w,Math.max(q.y-.047,q.base+.044),q.z];
      const roof=q=>[side*(q.w-.083),Math.max(q.y,q.base+.055),q.z];
      midSkin.face([foot(a),foot(b),lip(b),lip(a)],c.flank??c.color,side,[.47,.47,1.1,1.1]);
      midSkin.face([lip(a),lip(b),roof(b),roof(a)],c.color,2,[.93,.93,1.2,1.2]);
    }
    const top=q=>Math.max(q.y,q.base+.055);
    midSkin.face([[-a.w+.083,top(a),a.z],[a.w-.083,top(a),a.z],[b.w-.083,top(b),b.z],[-b.w+.083,top(b),b.z]],c.color,2);
  }
  for(const sign of [-1,1]){
    const {z,w,y}=sign>0?contour.at(-1):contour[0];
    midSkin.face([[-w,c.sill,z],[w,c.sill,z],[w,y-.047,z],[w-.083,y,z],[-w+.083,y,z],[-w,y-.047,z]],c.color,sign*3,[.56,.56,1,1,1,1]);
  }
  p.mid.push({geo:midSkin.geometry()});
  if (!c.open)
    shell(p.mid, c.windowColor ?? 0x597487, [
      [tail, c.windowBase, c.belt, c.belt + 0.06],
      [rt, c.roofW, c.belt, c.height - 0.06],
      [ft, c.roofW, c.belt, c.height - 0.06],
      [nose, c.windowBase, c.belt, c.belt + 0.06],
    ]);
}

function buildCab(p, c) {
  const [tail, rt, ft, nose] = c.cabin,
    y = c.belt,
    roofY = c.height - 0.045;
  const rw = c.roofW,
    w = c.windowBase;
  const point = (s, h, z, width) => [s * width, h, z];
  const glazed = (points) => p.glass.push({ geo: quad(points) });
  const head = c.open ? c.screenY : roofY;
  const seals = new Relief();
  // The wipers and edge seals sit on the glass plane with a 3 mm standoff.
  function windowRim(z0, z1, sign) {
    const at = (t, k) => [k * (w + (rw - w) * t), y + (head - y) * t, z0 + (z1 - z0) * t + 0.003 * sign];
    for (const [t, u] of [
      [0, 0.064],
      [0.952, 1],
    ])
      seals.face([at(t, -1), at(t, 1), at(u, 1), at(u, -1)], 0x222c37, sign * 3);
    for (const s of [-1, 1])
      seals.face([at(0.055, s * 0.955), at(0.055, s), at(0.97, s), at(0.97, s * 0.955)], 0x1d2936, sign * 3);
    if (sign === -1)
      for (let i = 1; i < 7; i++)
        seals.face(
          [at(i / 8, -0.918), at(i / 8, 0.918), at(i / 8 + 0.005, 0.918), at(i / 8 + 0.005, -0.918)],
          0x7c776c,
          -3,
        );
  }
  windowRim(nose, ft, 1);
  if (!c.open)
    for (const s of [-1, 1]) {
      const wiper = (t, u) => [w * (u + s * 0.42), y + (head - y) * t, nose + (ft - nose) * t + 0.009];
      seals.strip([wiper(0.033, -0.32), wiper(0.084, 0.14), wiper(0.081, 0.35)], [0, 0.012, 0], 0x17202c, 3);
    }
  if (!c.open && !c.hatch) windowRim(tail, rt, -1);
  if (!c.open) {
    const [, half, height] = sectionAt(c.stations, nose);
    const wid = half - c.shoulder;
    seals.face(
      [
        [-wid, height - 0.023, nose + 0.002],
        [wid, height - 0.023, nose + 0.002],
        [w, y + 0.004, nose],
        [-w, y + 0.004, nose],
      ],
      charcoal,
      3,
    );
  }
  glazed([
    [-w, y, nose],
    [w, y, nose],
    [rw, head, ft],
    [-rw, head, ft],
  ]);
  for (const s of [-1, 1])
    rod(p.body, c.open ? chrome : c.color, point(s, y, nose, w), point(s, head, ft, rw), c.open ? 0.019 : 0.032);
  rod(p.body, c.open ? chrome : charcoal, [-rw, head, ft], [rw, head, ft], c.open ? 0.016 : 0.025);
  if (!c.open) {
    const roof = [
      [rt - 0.03, rw * 0.95, roofY - 0.025, roofY + 0.012],
      [rt + 0.09, rw, roofY - 0.009, c.height],
      [ft - 0.08, rw, roofY - 0.009, c.height],
      [ft + 0.025, rw * 0.98, roofY - 0.025, roofY + 0.014],
    ];
    shell(p.body, c.color, roof);
    shell(p.mid, c.color, roof);
    if (!c.hatch) {
      glazed([
        [w, y, tail],
        [-w, y, tail],
        [-rw, roofY, rt],
        [rw, roofY, rt],
      ]);
      for (const s of [-1, 1]) rod(p.body, c.color, point(s, y, tail, w), point(s, roofY, rt, rw), c.cPillar ?? 0.045);
    }
    if (!c.doorRange)
      for (const s of [-1, 1]) {
        const sail = c.sail ?? 0.21,
          lowZ = tail + sail,
          highZ = rt + (c.sailTop ?? 0.09);
        panel(p.body, c.color, [
          point(s, y, tail, w),
          point(s, y, lowZ, w + 0.003),
          point(s, roofY, highZ, rw + 0.008),
          point(s, roofY, rt, rw),
        ]);
        rod(p.body, charcoal, point(s, y, lowZ, w + 0.009), point(s, roofY, highZ, rw + 0.012), 0.014);
        rod(p.body, c.color, point(s, roofY, rt, rw), point(s, roofY, ft, rw), 0.026);
        const pane = [point(s, y, tail, w), point(s, y, nose, w), point(s, roofY, ft, rw), point(s, roofY, rt, rw)];
        glazed(s > 0 ? pane.reverse() : pane);
        const post = c.postZ ?? rt + 0.21;
        rod(p.body, charcoal, point(s, y, post, w), point(s, roofY, post, rw), 0.022);
        rod(p.body, c.windowTrim ?? charcoal, point(s, y, tail, w), point(s, y, nose, w), 0.014);
        const zf = nose - 0.1,
          zr = c.doorRear ?? post - 0.02;
        const seam = [
          [zf, y - 0.013],
          [zf + 0.04, y - 0.18],
          [zf - 0.035, c.sill + 0.17],
          [zf - 0.1, c.sill + 0.135],
          [zr + 0.11, c.sill + 0.135],
          [zr, c.sill + 0.24],
          [zr - 0.015, y - 0.035],
        ];
        // Split the line at the panel fold so that neither half sinks
        // through the curving door at glancing angles.
        const path = [];
        for(let i=0;i<seam.length;i++) {
          const [z,h]=seam[i];
          if(i) {
            const [pz,ph]=seam[i-1];
            const divisions=Math.max(1,Math.ceil(Math.hypot(z-pz,h-ph)/.15));
            for(let j=1;j<divisions;j++) path.push([pz+(z-pz)*j/divisions,ph+(h-ph)*j/divisions]);
          }
          path.push([z,h]);
        }
        const line=path.map(([z,h])=>{
          const [,sw,sy]=sectionAt(c.stations,z);
          const t=THREE.MathUtils.clamp((h-c.sill)/(sy-(c.rollDown??.06)-c.sill),0,1);
          return [s*(sw+.009-(t<.52?.02*(1-t/.52):.006*(t-.52)/.48)),h,z];
        });
        for(let i=1;i<line.length;i++){
          const a=line[i-1],b=line[i];
          const offset=Math.abs(a[2]-b[2])>Math.abs(a[1]-b[1])?[0,.006,0]:[0,0,.006];
          seals.strip([a,b],offset,c.seam??charcoal,s);
        }
        const hx = sectionAt(c.stations, zr + 0.14)[1] + 0.01;
        box(p.body, charcoal, s * hx, y - 0.095, zr + 0.14, 0.016, 0.035, 0.116, 0.15);
        box(p.body, c.color, s * (hx + 0.009), y - 0.09, zr + 0.14, 0.013, 0.014, 0.083);
      }
  }
  p.body.push({ geo: seals.geometry() });
  const mirrorX = c.open ? w + 0.028 : c.width / 2;
  for (const s of [-1, 1]) {
    rod(p.body, charcoal, [s * w, y + 0.015, nose - 0.06], [s * (mirrorX + 0.026), y + 0.095, nose - 0.21], 0.022);
    box(p.body, c.mirrorColor ?? c.color, s * (mirrorX + 0.048), y + 0.104, nose - 0.24, 0.13, 0.09, 0.125, 0.3);
    box(p.body, alloy, s * (mirrorX + 0.048), y + 0.106, nose - 0.306, 0.106, 0.06, 0.012);

    rod(p.body, charcoal, [s * w * 0.25, y + 0.018, nose + 0.018], [s * w * 0.78, y + 0.065, nose - 0.035], 0.011);
  }
}

function cockpit(p, c) {
  const stitch = new Relief();
  const trim = c.trim ?? charcoal,
    fabric = c.seatColor ?? 0x424b53,
    seatX = c.seatX;
  for (const [y, z] of c.rows)
    for (const s of [-1, 1]) {
      const x = seatX * s;
      box(p.body, fabric, x, y, z, 0.43, 0.105, 0.424, 0.25);
      box(p.body, fabric, x, y + 0.245, z - 0.183, 0.427, 0.46, 0.104, 0.22, [-0.2, 0, 0]);
      box(p.body, c.insert ?? trim, x, y + 0.245, z - 0.124, 0.272, 0.304, 0.028, 0.15, [-0.2, 0, 0]);
      for (const b of [-1, 1]) box(p.body, fabric, x + b * 0.179, y + 0.077, z - 0.012, 0.07, 0.086, 0.34, 0.2);
      for (const d of [-1, 1]) {
        const piping = c.thread ?? (c.open ? 0xb78352 : 0x8b9397);
        const px = x + d * 0.129;
        stitch.strip(
          [
            [px, y + 0.092, z - 0.081],
            [px, y + 0.391, z - 0.142],
          ],
          [0.007, 0, 0],
          piping,
          3,
        );
        stitch.strip(
          [
            [px, y + 0.056, z - 0.096],
            [px, y + 0.056, z + 0.19],
          ],
          [0.006, 0, 0],
          piping,
          2,
        );
        if (!c.lowBack) box(p.body, alloy, x + d * 0.063, y + 0.475, z - 0.222, 0.013, 0.068, 0.013);
      }
      if (!c.lowBack) box(p.body, fabric, x, y + 0.525, z - 0.227, 0.219, 0.139, 0.094, 0.26);
    }
  p.body.push({ geo: stitch.geometry() });
  const [x, wy, wz] = c.wheel,
    dashZ = wz + 0.275;
  box(p.body, trim, 0, wy - 0.028, dashZ + 0.076, c.open ? 1.02 : c.width - 0.3, 0.126, 0.255, 0.23);
  if (!c.open) {
    for (const vx of [-0.38, -0.105, 0.061]) {
      box(p.body, charcoal, vx, wy + 0.014, dashZ - 0.056, 0.12, 0.041, 0.014, 0.12);
      for (let j = 0; j < 2; j++) box(p.body, alloy, vx, wy + 0.005 + j * 0.013, dashZ - 0.066, 0.098, 0.004, 0.005);
    }
    box(p.body, charcoal, -0.04, wy - 0.109, dashZ - 0.049, 0.268, 0.08, 0.02, 0.15);
    box(p.body, 0x617d79, -0.044, wy - 0.099, dashZ - 0.061, 0.161, 0.031, 0.007);
  }
  if (c.open) {
    // Three metal-rimmed instruments sit directly in the wood, with a separate circular face on each bezel.
    box(p.body, trim, 0, wy + 0.113, dashZ + 0.039, 1.01, 0.2, 0.145, 0.26);
    for (const [i, atlasX] of [115, 340, 565].entries()) {
      const dialX = x + (1 - i) * 0.111;
      cylinder(p.body, chrome, dialX, wy + 0.141, dashZ - 0.041, 0.052, 0.052, 0.022, [Math.PI / 2, 0, 0], 16);
      const face = new THREE.CircleGeometry(0.047, 20);
      const uv = face.attributes.uv;
      for (let j = 0; j < uv.count; j++)
        uv.setXY(j, (atlasX + (uv.getX(j) - 0.5) * 163) / 1024, 1 - (226 - (uv.getY(j) - 0.5) * 163) / 512);
      p.signs.push({ geo: face, keepUv: true, pos: [dialX, wy + 0.141, dashZ - 0.054], rot: [0, Math.PI, 0] });
    }
  } else {
    box(p.body, trim, x, wy + 0.139, dashZ, 0.466, 0.164, 0.098, 0.22);
    decal(p.signs, cluster, x, wy + 0.141, dashZ - 0.051, 0.437, 0.134, Math.PI);
  }
  box(p.body, trim, 0, c.rows[0][0] + 0.02, c.rows[0][1] + 0.12, 0.174, 0.126, 0.67, 0.19);
  rod(p.body, chrome, [0, c.rows[0][0] + 0.085, wz - 0.19], [0, c.rows[0][0] + 0.232, wz - 0.23], 0.011);
  box(p.body, c.knob ?? charcoal, 0, c.rows[0][0] + 0.242, wz - 0.23, 0.052, 0.055, 0.055, 0.3);
  if (!c.open)
    for (let i = 0; i < 3; i++) box(p.body, alloy, -0.08 + i * 0.08, wy + 0.018, dashZ - 0.065, 0.042, 0.021, 0.016);
  rod(p.body, charcoal, [x, wy - 0.09, wz + 0.2], [x, wy, wz], 0.028);
  p.steering.push({ geo: new THREE.TorusGeometry(0.163, 0.015, 6, 22), color: c.rim ?? charcoal });
  for (const a of [-1.7, 1.7, Math.PI])
    rod(p.steering, alloy, [0, 0, 0], [0.151 * Math.sin(a), 0.151 * Math.cos(a), 0], 0.011);
  box(p.steering, trim, 0, 0, 0, 0.102, 0.064, 0.038, 0.24);
}

function runningGear(p, c) {
  const r = c.radius,
    wr = c.tireWidth ?? 0.19;
  p.wheel.push({
    geo: roadWheel(r, wr, {
      spokes: c.spokes,
      rim: c.rimColor ?? chrome,
      cap: c.hub ?? 0x334254,
      spoke: Math.min(0.19, (c.spokeWidth ?? 0.037) / r),
      ...c.wheelStyle,
    }),
  });
  if (!c.open) {
    for (const sign of [-1, 1])
      for (const z of c.axles) {
        // Callipers stay on the upright as the wheel turns.
        box(
          p.body,
          c.caliper ?? 0x70403a,
          sign * (c.track * 0.5 + wr * 0.345),
          r * 1.12,
          z - r * 0.48,
          wr * 0.13,
          r * 0.37,
          r * 0.17,
          0,
          [-0.23, 0, 0],
        );
      }
  }
  const hubs = new Relief();
  for (const s of [-1, 1]) {
    for (const z of c.axles) {
      if (!c.open)
        hubs.turn(
          s,
          s * (c.track * 0.5 - wr * 0.55),
          r,
          z,
          [
            [r + 0.043, 0, 0x141821],
            [0, 0, 0x12171c],
          ],
          10,
        );
      hubs.turn(
        s,
        s * c.track * 0.5,
        r,
        z,
        [
          [r, -wr * 0.46, rubber],
          [r, wr * 0.46, rubber],
          [r * 0.708, wr * 0.49, 0x171d27],
          [r * 0.639, wr * 0.5, c.rimColor ?? alloy],
          [0, wr * 0.51, 0x404b56],
        ],
        12,
      );
    }
    if (!c.open) {
      const [tail, rt, ft, nose] = c.cabin;
      const lower = [s * (c.windowBase + 0.006), c.belt, tail];
      const upper = [s * (c.roofW + 0.012), c.height - 0.05, rt];
      hubs.face(
        [lower, [s * (c.windowBase + 0.006), c.belt, nose], [s * (c.roofW + 0.012), c.height - 0.05, ft], upper],
        0x414f61,
        s,
        [0.6, 0.6, 1.3, 1.3],
      );
      hubs.strip(
        [lower, upper].map(([x, y, z]) => [x + s * 0.006, y, z]),
        [0, 0, c.sail ?? 0.155],
        c.color,
        s,
      );
      hubs.strip(
        [
          [s * (c.windowBase + 0.007), c.belt, nose],
          [s * (c.roofW + 0.014), c.height - 0.05, ft],
        ],
        [0, 0, -0.059],
        c.color,
        s,
      );
    }
  }
  p.mid.push({ geo: hubs.geometry() });
}
export function plates(p, c, frontY, rearY) {
  const front = c.stations.at(-1)[0],
    rear = c.stations[0][0];
  decal(p.signs, numberPlate, c.frontPlateX ?? 0, frontY, front + (c.plateDepth?.[0] ?? 0.025), 0.393, 0.096, 0);
  decal(p.signs, numberPlate, 0, rearY, rear - (c.plateDepth?.[1] ?? 0.03), 0.393, 0.096, Math.PI);
  const plate = c.electric ? 0x9aca9b : 0x364971;
  const pair = new Relief();
  pair.bezel(c.frontPlateX ?? 0, frontY, front + (c.plateDepth?.[0] ?? 0.025), 0.385, 0.091, 0.006, plate);
  pair.bezel(0, rearY, rear - (c.plateDepth?.[1] ?? 0.03), 0.385, 0.091, 0.006, plate, -1);
  p.mid.push({ geo: pair.geometry() });
}
export function emblem(p, c, z, y, w = 0.27) {
  decal(p.signs, badge, 0, y, z, w, w * 0.201, z > 0 ? 0 : Math.PI);
}
export function sideBadge(p, c, x, y, z, width = 0.33) {
  for (const s of [-1, 1]) decal(p.signs, stripe, s * x, y, z, width, width * 0.3, (s * Math.PI) / 2);
}
export function spoiler(p, c, z, y, width, wingColor, postY) {
  for (const s of [-1, 1])
    box(p.body, c.color, s * width * 0.3, (postY + y) / 2, z, 0.082, y - postY, 0.15, 0.12, [-0.2, 0, 0]);
  box(p.body, wingColor, 0, y, z, width, 0.054, 0.26, 0.22, [-0.07, 0, 0]);
}
export function lampDisc(parts, x, y, z, r, color, depth = 0.035) {
  cylinder(parts, color, x, y, z, r, r, depth, [Math.PI / 2, 0, 0], 16);
}
export function grille(parts, x, y, z, w, h, rows = 3) {
  box(parts, charcoal, x, y, z, w, h, 0.034, 0.1);
  for (let i = 1; i <= rows; i++)
    box(parts, 0x495156, x, y - h / 2 + (i * h) / (rows + 1), z + Math.sign(z) * 0.021, w * 0.95, 0.011, 0.012);
}

export function makeCollectorCar(c, detail, animate, options = {}) {
  if (!prototypes.has(c)) {
    const p = { body: [], glass: [], lamps: [], signs: [], steering: [], wheel: [], mid: [] };
    buildSkin(p, c);
    buildCab(p, c);
    cockpit(p, c);
    runningGear(p, c);
    const extras = detail(p, c) ?? {};
    const [gx, gy, gz] = c.wheel;
    const signsGeo = (() => {
      if (c.digital) {
        for (let i = 0; i < 3; i++)
          decal(p.signs, [0, 352, 96, 144], gx + 0.024 - i * 0.024, gy + 0.099, gz + 0.221, 0.024, 0.038, Math.PI);
      } else {
        decal(p.signs, [0, 332, 24, 12], gx, gy + 0.161, gz + 0.216, 0.005, 0.043, Math.PI);
      }
      const g = merged(p.signs);
      const count = g.attributes.position.count;
      const slot = new Float32Array(count);
      if (c.digital) {
        for (let i = 0; i < 12; i++) {
          const idx = count - 12 + i;
          if (idx >= 0) slot[idx] = Math.floor(i / 4) + 1;
        }
      } else {
        for (let idx = Math.max(0, count - 4); idx < count; idx++) slot[idx] = 1;
      }
      g.setAttribute('aDashSlot', new THREE.BufferAttribute(slot, 1));
      return g;
    })();
    prototypes.set(c, {
      body: merged(p.body),
      glass: merged(p.glass),
      signs: signsGeo,
      lamps: merged(p.lamps),
      steering: merged(p.steering),
      wheel: merged(p.wheel),
      middle: merged(p.mid),
      ...extras,
      paint: markShared(
        new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') }),
      ),
      glazing: markShared(
        new THREE.MeshBasicMaterial({
          color: c.windowColor ?? 0x9fbcd0,
          transparent: true,
          opacity: c.open ? 0.12 : 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
      lettering: markShared(new THREE.MeshBasicMaterial({ map: paintAtlas(c) })),
    });
  }
  const p = prototypes.get(c),
    dim = {
      length: c.stations.at(-1)[0] - c.stations[0][0],
      width: c.width,
      height: c.height,
      track: c.track,
      wheelR: c.radius,
      radius: c.width * 0.46,
      wheelBase: c.axles[0] - c.axles[1],
      frontAxleZ: c.axles[0],
      driverPitch: c.driverPitch ?? 0.27,
    };
  const car = assembleCompactCar(
    p,
    dim,
    {
      name: c.id,
      axles: c.axles,
      mirrorWheels: true,
      seatRows: c.rows,
      seatX: c.seatX,
      wheel: c.wheel,
      lightY: c.belt - 0.1,
    },
    !!options.isRemote,
  );
  for (const seat of car.seats) {
    seat.occupantPitch = c.recline ?? 0;
    seat.occupantOffsetY += c.seatAdjust ?? 0;
    seat.gripYaw = 0.13;
  }
  const shadow = createBlobShadow(c.width * 0.55, dim.length * 0.5, 0.42);
  shadow.userData.keepWorldLayer = true;
  shadow.visible = false;
  car.group.getObjectByName(c.id + 'Middle').add(shadow);
  const origSetLod = car.setLod;
  car.setLOD = car.setLod = (level) => {
    origSetLod(level);
    shadow.visible = car.getLod() === 1;
  };
  if (!options.isRemote) animateSpeedometer(car, p, c);
  animate?.(car, p, c);
  return car;
}

function animateSpeedometer(car, p, c) {
  // Animate digital digits or analog needle via shader uniforms so p.signs stays 100% shared across instances.
  const signs = car.lod0Group.getObjectByName('Lettering');
  if (!signs) return;
  const mat = p.lettering.clone();
  if (mat.userData) {
    mat.userData = { ...mat.userData };
    delete mat.userData.__lzShared;
  }
  const uDigits = { value: new THREE.Vector3(0, 0, 0) };
  const uNeedleAngle = { value: (-120 * Math.PI) / 180 };
  const cx = c.wheel[0],
    cy = c.wheel[1] + 0.141;
  mat.customProgramCacheKey = () => (c.digital ? 'collector-dash-digital-v1' : 'collector-dash-needle-v1');
  mat.onBeforeCompile = (shader) => {
    if (c.digital) {
      shader.uniforms.uDigits = uDigits;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDashSlot;\nuniform vec3 uDigits;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          #ifdef USE_MAP
          if (aDashSlot > 0.5) {
            float dOff = aDashSlot < 1.5 ? uDigits.x : (aDashSlot < 2.5 ? uDigits.y : uDigits.z);
            vMapUv.x += dOff * (96.0 / 1024.0);
          }
          #endif`,
        );
    } else {
      shader.uniforms.uNeedleAngle = uNeedleAngle;
      shader.uniforms.uNeedleCenter = { value: new THREE.Vector2(cx, cy) };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aDashSlot;\nuniform float uNeedleAngle;\nuniform vec2 uNeedleCenter;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          if (aDashSlot > 0.5) {
            vec2 dxy = transformed.xy - uNeedleCenter;
            float ca = cos(uNeedleAngle);
            float sa = sin(uNeedleAngle);
            transformed.x = uNeedleCenter.x + ca * dxy.x - sa * dxy.y;
            transformed.y = uNeedleCenter.y + sa * dxy.x + ca * dxy.y;
          }`,
        );
    }
  };
  signs.material = mat;
  const update = car.update;
  let last = -1;
  car.update = (dt, state = {}) => {
    update(dt, state);
    const speed = Math.round(Math.abs(state.speed ?? 0) * 3.6);
    if (speed === last) return;
    last = speed;
    if (c.digital) {
      const digits = String(Math.min(999, speed)).padStart(3, '0');
      uDigits.value.set(Number(digits[0]), Number(digits[1]), Number(digits[2]));
    } else {
      uNeedleAngle.value = ((-120 + (240 * Math.min(180, speed)) / 180) * Math.PI) / 180;
    }
  };
  car.update(0);
}
