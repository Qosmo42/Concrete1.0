import { addSeat } from '../RestSpots.js';
import * as THREE from 'three';
import { streetParts, streetFrame } from './StreetKit.js';
import { addCanopyUplight, mountRealisticTreeGroves } from './RealisticFoliageHelper.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { addPart } from './PromenadeMaterials.js';

// 树根、池边及石板分开。树下的柔和接触阴影在关实时阴影的画质档位仍保留。
export function shadePatches(parent, lib, sites, name) {
  if (!sites.length) return;
  const positions = [],
    uv = [],
    tints = [],
    indices = [];
  for (const { x, y, z, r, depth = r, alpha = 0.26, yaw = 0, slope = 0, crossSlope = 0 } of sites) {
    const frame = streetFrame(x, y, z, yaw),
      base = positions.length / 3;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(...frame(u * r, u * r * slope + v * depth * crossSlope, v * depth));
      tints.push(alpha);
      uv.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('strength', new THREE.Float32BufferAttribute(tints, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { night: lib.pbrUniforms.uNightFactor },
    vertexShader: `
      attribute float strength;
      varying vec2 vUv;varying float opacity;
      void main(){
        vUv=uv;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        opacity=strength*(1.-smoothstep(240.,610.,-eye.z));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 vUv;varying float opacity;
      uniform float night;
      void main(){
        float r=dot(vUv,vUv);
        float dapples=sin(41.*vUv.x-7.*vUv.y)*cos(33.*vUv.y)+.36*cos(54.*vUv.x+105.*vUv.y);
        float gain=opacity*(1.-smoothstep(.01,1.,r+.049*dapples))*(1.-.34*night);
        gain*=1.-smoothstep(.12,.61,r)*.22*smoothstep(.32,.87,dapples);
        gl_FragColor=vec4(.012,.019,.031,gain);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = addPart(parent, name, geo, mat);
  mesh.renderOrder = 1;
  mesh.receiveShadow = false;
}

// 高大行道树只给树干和树池设碰撞。花与叶分批，交错种植以免沿街机械重复。
export function plantStreetGarden(
  { lib, surface },
  wide,
  near,
  name,
  sites,
  { uplight = true, castShadow = true, shadeTarget = wide } = {}
) {
  const grove = [],
    shades = [],
    pots = streetParts(),
    flowers = [],
    seats = streetParts();
  for (const [i, site] of sites.entries()) {
    const { x, z, scale = 1, rim = 0, bench = false } = site;
    const y = site.y ?? surface(x, z);
    const sx = site.sx ?? scale,
      sy = site.sy ?? scale,
      sz = site.sz ?? scale;
    const h = site.raise ?? (rim > 0 ? 0.394 : 0);
    grove.push({
      x,
      y: y + h - 0.074,
      z,
      sx,
      sy,
      sz,
      rotY: i * 2.318 + z * 0.07,
      species: site.species || (i % 3 ? 'banyan' : 'camphor'),
    });
    shades.push({
      x,
      y: y + (site.bias ?? 0.043),
      z,
      r: 2.71 * sx,
      depth: 2.59 * sz,
      alpha: site.shade ?? 0.31,
      slope: site.slope || 0,
      crossSlope: site.crossSlope || 0,
    });
    if (!rim) continue;
    const count = rim > 2 ? 24 : 12;
    const stone = site.stone ?? 0xcfb69b;
    pots(stone).pushCylinder(x, y - 0.42, z, rim, rim, 0.382 + h, count);
    pots(0x785446).pushCylinder(x, y + h - 0.064, z, rim * 1.015, rim * 1.025, 0.064, count);
    pots(0xffeccb).pushCylinder(x, y + h, z, rim * 1.025, rim * 1.056, 0.082, count);
    seats(0x47362b).pushCylinder(x, y + h + 0.082, z, rim - 0.103, rim - 0.103, 0.023, count);
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2,
        p = streetFrame(x, y, z, a);
      const [bx, by, bz] = p(0, h + 0.104, rim * 0.77);
      flowers.push({
        x: bx,
        y: by,
        z: bz,
        yaw: a + z,
        scale: 0.583 + 0.31 * Math.min(2, rim),
        h: 0.662 + 0.156 * (j % 3),
      });
      if (!bench) continue;
      addSeat(near, ...p(0, 0.487, rim + 0.273), a, '树下长凳');
      p.box(pots(0x443a37), 0, 0.23, rim + 0.22, 0.112, 0.411, 0.37);
      for (let k = 0; k < 4; k++) {
        const d = rim + 0.069 + 0.119 * k;
        p.box(seats(k % 2 ? 0x945034 : 0xb3663e), 0, 0.445, d, 2 * d * Math.sin(Math.PI / count) - 0.01, 0.083, 0.113);
      }
    }
  }
  const trees = mountRealisticTreeGroves(wide, grove, {
    prefix: name,
    materialLib: lib,
    trunkObstacle: true,
    trunkExtraObstacle: false,
    castShadow,
  });
  if (uplight) addCanopyUplight(trees, lib);
  else for (const tree of [trees.trunkMesh, ...trees.crownMeshes]) if (tree) tree.frustumCulled = true;
  pots.finish(wide, name + 'Stone', lib, { fill: 0.34 }, { obstacle: true, thin: true, shadow: true });
  seats.finish(near, name + 'Slats', lib, { day: 0.26, fill: 0.5 }, { obstacle: true, thin: true, shadow: true });
  shadePatches(shadeTarget, lib, shades, name + 'CanopyShade');
  mountFlowerSprays(near, lib, flowers, name + 'Flowers', 0.27);
}

// 同一座公园的林下花簇、投影与远景林冠分别裁剪。
export function shadedGrove(ctx, wide, near, name, trees) {
  const sample = (x, z) => ctx.mapCtx.sampleHeight(x, z);
  const flowers = [];
  for (const t of trees) {
    const { x, z } = t;
    const h = ctx.surface(x, z);
    t.slope = (sample(x + 4, z) - sample(x - 4, z)) / 8;
    t.crossSlope = (sample(x, z + 4) - sample(x, z - 4)) / 8;
    t.bias = Math.min(0.341, Math.max(0.094, h - t.y + 0.068));
    t.shade = 0.516;
    if (Math.cos(x - z * 1.2) > 0.22 && Math.abs(h - sample(x, z)) < 0.122) {
      for (let j = 0; j < 5; j++) {
        const a = j * 1.144 + x * 0.7,
          rad = 0.995 + 0.212 * Math.cos(a * 2.31);
        const px = x + Math.cos(a) * rad,
          pz = z + Math.sin(a) * rad;
        flowers.push({
          x: px,
          y: sample(px, pz) + 0.034,
          z: pz,
          scale: 1.95 + 0.364 * Math.cos(x + j),
          h: 0.721 + 0.12 * Math.sin(z + j),
          yaw: a,
        });
      }
    }
  }
  mountFlowerSprays(near, ctx.lib, flowers, name + 'RootLayer', 0.13);
  plantStreetGarden(ctx, wide, near, name, trees, { uplight: false, castShadow: false, shadeTarget: near });
}
