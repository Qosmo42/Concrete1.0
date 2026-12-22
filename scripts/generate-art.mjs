import { mkdir, writeFile } from 'node:fs/promises';

// A projected, shaded tube around a (2, 3) torus knot.
const tau = Math.PI * 2;
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = (a) => mul(a, 1 / Math.hypot(...a));

function center(t) {
  const radius = 1.12 + 0.53 * Math.cos(3 * t);
  return [radius * Math.cos(2 * t), radius * Math.sin(2 * t), 0.53 * Math.sin(3 * t)];
}

function rotate([x, y, z]) {
  let c = Math.cos(0.65), s = Math.sin(0.65);
  [y, z] = [y*c-z*s, y*s+z*c];
  c = Math.cos(-0.42); s = Math.sin(-0.42);
  [x, z] = [x*c+z*s, -x*s+z*c];
  c = Math.cos(-0.25); s = Math.sin(-0.25);
  return [x*c-y*s, x*s+y*c, z];
}

function surface(t, angle) {
  const tangent = unit(sub(center(t + 0.0001), center(t - 0.0001)));
  const normal = unit(cross(tangent, [0, 0, 1]));
  const binormal = unit(cross(tangent, normal));
  const outward = add(mul(normal, Math.cos(angle)), mul(binormal, Math.sin(angle)));
  return { point: rotate(add(center(t), mul(outward, 0.235))), normal: rotate(outward) };
}

const project = ([x, y]) => [250 + x * 94, 190 - y * 94];
const point = (p) => project(p).map((v) => v.toFixed(1)).join(',');
const light = unit([-0.45, 0.65, 0.9]);
const faces = [];
const segments = 220, sides = 16;
for (let i = 0; i < segments; i++) {
  for (let j = 0; j < sides; j++) {
    const t = tau * i / segments, t1 = tau * (i + 1) / segments;
    const a = tau * j / sides, a1 = tau * (j + 1) / sides;
    const vertices = [surface(t, a), surface(t1, a), surface(t1, a1), surface(t, a1)];
    const normal = unit(vertices.reduce((sum, v) => add(sum, v.normal), [0, 0, 0]));
    if (normal[2] < 0.015) continue;
    const shade = Math.max(0, Math.min(1, (dot(normal, light) + 0.35) / 1.35));
    const color = [24 + 35 * shade, 49 + 43 * shade, 176 + 57 * shade].map(Math.round);
    faces.push({
      z: vertices.reduce((sum, v) => sum + v.point[2], 0) / 4,
      points: vertices.map((v) => point(v.point)).join(' '),
      color: `rgb(${color.join(',')})`,
    });
  }
}
faces.sort((a, b) => a.z - b.z);

const grid = [];
for (let x = 26; x < 500; x += 28) grid.push(`M${x} 0V400`);
for (let y = 18; y < 400; y += 28) grid.push(`M0 ${y}H500`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400" fill="none">
<defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#294bdd"/><stop offset="1" stop-color="#203ac0"/></linearGradient></defs>
<path fill="url(#bg)" d="M0 0h500v400H0z"/>
<path d="${grid.join('')}" stroke="#b1c6ff" stroke-opacity=".13" stroke-width=".7"/>
<g stroke="#a8c1ff" stroke-opacity=".26" stroke-width=".8"><circle cx="250" cy="193" r="155" stroke-dasharray="3 5"/><path d="M250 23v13m0 314v13M79 193h13m316 0h13"/></g>
<g stroke="#b4caff" stroke-opacity=".66" stroke-width=".55" stroke-linejoin="round">${faces.map((f) => `<polygon points="${f.points}" fill="${f.color}"/>`).join('')}</g>
</svg>`;
await mkdir(new URL('../public/', import.meta.url), { recursive: true });
await writeFile(new URL('../public/torus-knot.svg', import.meta.url), svg);
