// Scenery around the island: ocean, pier, boats and a distant mainland.
// Purely decorative: none of it encodes data (the README says so).

import * as THREE from 'three';

/** Animated ocean: procedural waves, shallow-water tint and shore foam. */
export function createOcean({ halfX, halfZ, radius, seaY }) {
  const uniforms = {
    uTime: { value: 0 },
    uHalf: { value: new THREE.Vector2(halfX, halfZ) },
    uRadius: { value: radius },
    uDeep: { value: new THREE.Color('#0d3b52') },
    uShallow: { value: new THREE.Color('#2c8c94') },
    uFoam: { value: new THREE.Color('#e8f2f2') },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0.0, envMapIntensity: 1.2 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform vec2 uHalf; uniform float uRadius;
        uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam;
        varying vec3 vSeaWP;
        float sdRoundRect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
        vec2 waveGrad(vec2 p, float t) {
          vec2 g = vec2(0.0);
          vec2 d1 = normalize(vec2(1.0, 0.35)); vec2 d2 = normalize(vec2(-0.6, 1.0)); vec2 d3 = normalize(vec2(0.2, -1.0)); vec2 d4 = normalize(vec2(-1.0, -0.2));
          g += d1 * 0.9 * 0.030 * cos(dot(d1, p) * 0.9 + t * 0.9);
          g += d2 * 1.7 * 0.016 * cos(dot(d2, p) * 1.7 + t * 1.3);
          g += d3 * 3.1 * 0.008 * cos(dot(d3, p) * 3.1 + t * 1.9);
          g += d4 * 5.3 * 0.004 * cos(dot(d4, p) * 5.3 + t * 2.6);
          vec2 q = p * 2.2 + vec2(t * 0.25, -t * 0.18);
          g += (vec2(vnoise(q + vec2(0.1, 0.0)), vnoise(q + vec2(0.0, 0.1))) - vnoise(q)) * 0.25;
          return g;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float shoreD = sdRoundRect(vSeaWP.xz, uHalf, uRadius);
        float shallow = 1.0 - smoothstep(0.0, 7.0, shoreD);
        diffuseColor.rgb = mix(uDeep, uShallow, shallow * 0.85);
        float foamN = vnoise(vSeaWP.xz * 3.0 + vec2(uTime * 0.4, 0.0));
        float foam = (1.0 - smoothstep(0.0, 0.55 + 0.35 * sin(uTime * 0.8 + vSeaWP.x * 0.7), shoreD)) * smoothstep(0.35, 0.75, foamN + 0.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, foam * 0.85);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.6, foam);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float fade = 1.0 - smoothstep(60.0, 260.0, length(vSeaWP.xz - cameraPosition.xz));
          vec2 g = waveGrad(vSeaWP.xz, uTime) * fade;
          vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }`);
  };
  mat.customProgramCacheKey = () => 'isleforge-ocean-v1';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1).rotateX(-Math.PI / 2), mat);
  mesh.position.y = seaY;
  mesh.receiveShadow = true;
  return { mesh, uniforms, material: mat };
}

/** A tapered hull shape (bow towards +x), extruded. */
function hullGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.18); s.lineTo(0.25, -0.18); s.quadraticCurveTo(0.5, -0.1, 0.55, 0);
  s.quadraticCurveTo(0.5, 0.1, 0.25, 0.18); s.lineTo(-0.5, 0.18); s.lineTo(-0.5, -0.18);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.06, 0);
  return g;
}

export class Harbour {
  constructor(scene, { halfX, halfZ, seaY }) {
    this.seaY = seaY;
    const deck = new THREE.MeshStandardMaterial({ color: 0x8a6f55, roughness: 0.9 });
    const pierLen = 5;
    const px = halfX * 0.45; const pz = halfZ + 0.3;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, pierLen).translate(px, seaY + 0.28, pz + pierLen / 2), deck);
    pier.castShadow = pier.receiveShadow = true;
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6), deck, 12);
    for (let i = 0; i < 6; i++) {
      for (const sx of [-0.32, 0.32]) {
        posts.setMatrixAt(i * 2 + (sx > 0 ? 1 : 0), new THREE.Matrix4().makeTranslation(px + sx, seaY + 0.05, pz + 0.5 + i * (pierLen - 0.6) / 5));
      }
    }
    scene.add(pier, posts);

    // Boats: some moored by the pier, some sailing slow loops around the island.
    this.boats = [];
    const moored = [[px + 0.75, pz + 1.6, 0.4], [px - 0.8, pz + 2.6, -0.2], [px + 0.8, pz + 3.8, 0.1]];
    moored.forEach(([x, z, a]) => this.boats.push({ moored: true, x, z, a, s: 1 }));
    for (let i = 0; i < 5; i++) this.boats.push({ moored: false, r: Math.max(halfX, halfZ) + 8 + i * 5.5, speed: 0.000012 * (i % 2 ? 1 : -1) * (1 + i * 0.15), phase: i * 1.7, s: 1.2 + (i % 3) * 0.3 });
    this.hulls = new THREE.InstancedMesh(hullGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 }), this.boats.length);
    this.cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.14, 0.24).translate(-0.08, 0.15, 0), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }), this.boats.length);
    const hullColors = ['#f4f4f0', '#1f3a5f', '#b3261e', '#f4f4f0', '#2b2f36', '#f4f4f0', '#3f6f5e', '#f4f4f0'];
    const c = new THREE.Color();
    this.boats.forEach((b, i) => this.hulls.setColorAt(i, c.set(hullColors[i % hullColors.length])));
    this.hulls.castShadow = this.cabins.castShadow = true;
    this.hulls.frustumCulled = this.cabins.frustumCulled = false;
    scene.add(this.hulls, this.cabins);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.sc = new THREE.Vector3();
    this.update(0, false);
  }

  update(t, animate) {
    const { m, q, e, p, sc } = this;
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      let x; let z; let yaw;
      if (b.moored) { x = b.x; z = b.z; yaw = b.a; } else {
        const ang = b.phase + (animate ? t * b.speed : 0);
        x = Math.cos(ang) * b.r; z = Math.sin(ang) * b.r * 0.7;
        yaw = -ang + (b.speed > 0 ? -Math.PI / 2 : Math.PI / 2);
      }
      const bob = animate ? Math.sin(t * 0.0015 + i) * 0.025 : 0;
      e.set(animate ? Math.sin(t * 0.0011 + i) * 0.04 : 0, yaw, animate ? Math.cos(t * 0.0013 + i) * 0.03 : 0);
      q.setFromEuler(e);
      p.set(x, this.seaY + 0.05 + bob, z);
      sc.setScalar(b.s);
      m.compose(p, q, sc);
      this.hulls.setMatrixAt(i, m);
      this.cabins.setMatrixAt(i, m);
    }
    this.hulls.instanceMatrix.needsUpdate = true;
    this.cabins.instanceMatrix.needsUpdate = true;
  }
}

/** Distant hills and a hazy far skyline on part of the horizon. */
export function createMainland(scene, { seaY }) {
  const inner = 150; const outer = 330;
  const g = new THREE.RingGeometry(inner, outer, 160, 8);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = Math.hypot(v.x, v.z); const a = Math.atan2(v.z, v.x);
    const sa = Math.sin(a + 0.6); const land = Math.min(1, Math.max(0, (sa + 0.2) / 0.6)); // open sea to the west, where the sun sets
    const ridge = Math.sin(a * 7.0) * 0.5 + Math.sin(a * 17.0 + 1.3) * 0.3 + Math.sin(a * 31.0) * 0.15;
    const prof = Math.sin(Math.min(1, (r - inner) / (outer - inner)) * Math.PI);
    v.y = Math.max(-3, (land * (14 + ridge * 9) * prof) - 3 * (1 - land));
    pos.setY(i, v.y + seaY);
  }
  g.computeVertexNormals();
  const hills = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5f7a5a, roughness: 1 }));
  hills.receiveShadow = false;
  scene.add(hills);

  // Far skyline: simple boxes, lit faintly at night through the material's emissive.
  const n = 70;
  const farMat = new THREE.MeshStandardMaterial({ color: 0x7d8a99, roughness: 0.85, emissive: new THREE.Color('#ffcc88'), emissiveIntensity: 0 });
  const far = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), farMat, n);
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const a = -1.95 + rnd() * 0.6; const r = 255 + rnd() * 30;
    const h = 3 + rnd() * rnd() * 16;
    m.makeScale(2 + rnd() * 3, h, 2 + rnd() * 3).setPosition(Math.cos(a) * r, seaY - 0.5, Math.sin(a) * r);
    far.setMatrixAt(i, m);
  }
  far.frustumCulled = false;
  scene.add(far);
  return { hills, far, farMat };
}
