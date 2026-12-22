import {
  CustomBlending, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  DynamicDrawUsage, PlaneGeometry, ShaderMaterial, type DataTexture, type Vector3,
} from 'three';
import { HAZE_GLSL } from '../gfx/lighting';

export const enum Kind { Smoke = 0, Fire = 1, Glow = 2, Ring = 3, Spark = 4 }

export interface ParticleSpec {
  kind: Kind;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size0: number; size1: number;
  color: readonly [number, number, number];
  alpha?: number;
  drag?: number;
  gravity?: number;
}

const CAPACITY = 4096;
const STRIDE = 20;

/**
 * Stateless GPU particles in a ring buffer: spawn parameters are written once and
 * the vertex shader evaluates motion analytically, so live particles cost no CPU.
 */
export class Particles {
  readonly mesh: Mesh;
  time = 0;
  private data = new Float32Array(CAPACITY * STRIDE);
  private buffer: InstancedInterleavedBuffer;
  private head = 0;
  private dirty = 0;
  private uTime = { value: 0 };

  constructor(atlas: DataTexture) {
    const g = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(2, 2);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(DynamicDrawUsage);
    for (let i = 0; i < 5; i++) g.setAttribute(`a${i}`, new InterleavedBufferAttribute(this.buffer, 4, i * 4));
    g.instanceCount = CAPACITY;
    this.clear();

    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uTime: this.uTime, uAtlas: { value: atlas } },
      vertexShader: /* glsl */ `
        attribute vec4 a0, a1, a2, a3, a4;
        uniform float uTime;
        varying vec2 vQ; varying vec4 vCol; varying vec4 vP; flat varying vec4 vHz; varying vec2 vLit;
        ${HAZE_GLSL}
        void main() {
          float age = uTime - a0.w, t = age / max(a1.w, 1e-4);
          if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float k = max(a4.x, 1e-3), e = exp(-k * age);
          vec3 p = a0.xyz + a1.xyz * (1.0 - e) / k;
          vec3 vel = a1.xyz * e;
          float kind = a4.z;
          if (kind < 3.5) p += vec3(5.0, 0.0, 0.8) * max(0.0, age - 0.3) * (1.0 - e) * step(kind, 1.5);
          float fall = k > 0.6 ? (age - (1.0 - e) / k) / k : 0.5 * age * age;
          p.y += a4.y * fall;
          vel.y += a4.y * (k > 0.6 ? (1.0 - e) / k : age);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float grow = 1.0 - pow(1.0 - t, 2.6);
          float size = mix(a2.x, a2.y, grow);
          vQ = position.xy;
          float c = cos(a2.z + a2.w * age), s = sin(a2.z + a2.w * age);
          if (kind > 3.5) {
            vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
            vec3 tail = mv.xyz - vv * min(0.035, age);
            vec3 along = mv.xyz - tail;
            vec3 side = normalize(cross(along, mv.xyz) + vec3(1e-5));
            float w = max(size, -mv.z * 0.0011);
            mv.xyz = mix(tail, mv.xyz, position.y * 0.5 + 0.5) + side * position.x * w + normalize(along + 1e-5) * position.y * w;
          } else {
            mv.xy += mat2(c, s, -s, c) * position.xy * size;
          }
          vCol = a3; vP = vec4(t, kind, a4.w, age);
          // Sun direction in the particle's own rotated quad space, for directional smoke shading
          vec2 sunV = (viewMatrix * vec4(SUN_DIR, 0.0)).xy;
          vLit = mat2(c, -s, s, c) * sunV;
          vHz = hazeAmount(p - cameraPosition, cameraPosition.y); // per particle: smooth enough, and far cheaper
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        varying vec2 vQ; varying vec4 vCol; varying vec4 vP; flat varying vec4 vHz; varying vec2 vLit;
        vec2 cell(float i) { return (vQ * 0.49 + 0.5 + vec2(mod(i, 2.0), floor(i * 0.5))) * 0.5; }
        void main() {
          float t = vP.x, kind = vP.y;
          vec3 rgb; float a;
          vec4 hz = vHz;
          if (kind < 0.5) {
            vec2 d = texture2D(uAtlas, cell(step(0.5, vP.z))).rg;
            float erode = t * 0.55;
            a = smoothstep(erode, erode + 0.42, d.r) * vCol.a * smoothstep(0.0, 0.05, t) * (1.0 - t * t);
            float lit = clamp(0.42 + dot(vQ, vLit) * 0.5 + (d.g - 0.5) * 1.3, 0.0, 1.0);
            vec3 amb = vec3(0.16, 0.18, 0.26);
            rgb = vCol.rgb * (amb + vec3(1.9, 0.9, 0.42) * lit * lit);
            rgb = mix(rgb, hz.rgb, hz.a) * a;
          } else if (kind < 1.5) {
            float d = texture2D(uAtlas, cell(2.0)).r;
            float erode = t * 0.78;
            float m = smoothstep(erode, erode + 0.16, d);
            float heat = clamp((d - erode) * 2.2, 0.0, 1.0) * (1.0 - t * 0.72);
            vec3 fire = vec3(2.9, 0.82, 0.13) * heat + vec3(3.6, 2.3, 0.95) * pow(heat, 3.0);
            a = m * vCol.a;
            rgb = fire * vCol.rgb * m * vCol.a * (1.0 - hz.a * 0.6);
            a *= mix(0.25, 0.85, smoothstep(0.15, 0.6, t));
            rgb += a * mix(vec3(0.03, 0.026, 0.028), hz.rgb, hz.a);
            rgb *= smoothstep(1.0, 0.8, t); a *= smoothstep(1.0, 0.8, t);
          } else if (kind < 2.5) {
            float g = texture2D(uAtlas, cell(3.0)).r;
            rgb = vCol.rgb * g * (1.0 - t) * (1.0 - t) * vCol.a * (1.0 - hz.a * 0.5); a = 0.0;
          } else if (kind < 3.5) {
            float r = length(vQ);
            float ring = smoothstep(0.74, 0.95, r) * smoothstep(1.0, 0.95, r);
            rgb = vCol.rgb * ring * (1.0 - t) * (1.0 - t) * vCol.a; a = 0.0;
          } else {
            float f = max(0.0, 1.0 - vQ.x * vQ.x) * smoothstep(-1.0, 0.6, vQ.y) * smoothstep(1.0, 0.9, vQ.y);
            rgb = vCol.rgb * f * vCol.a * (1.0 - t * t) * (0.75 + 0.25 * sin(vP.w * 70.0 + vP.z * 40.0)) * (1.0 - hz.a * 0.5); a = 0.0;
          }
          gl_FragColor = vec4(rgb, a);
        }`,
    });
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 80;
  }

  emit(pos: Vector3, s: ParticleSpec, delay = 0): void {
    const o = this.head * STRIDE, d = this.data;
    d[o] = pos.x; d[o + 1] = pos.y; d[o + 2] = pos.z; d[o + 3] = this.time + delay;
    d[o + 4] = s.vx ?? 0; d[o + 5] = s.vy ?? 0; d[o + 6] = s.vz ?? 0; d[o + 7] = s.life;
    d[o + 8] = s.size0; d[o + 9] = s.size1; d[o + 10] = Math.random() * 6.283; d[o + 11] = (Math.random() - 0.5) * 0.8;
    d[o + 12] = s.color[0]; d[o + 13] = s.color[1]; d[o + 14] = s.color[2]; d[o + 15] = s.alpha ?? 1;
    d[o + 16] = s.drag ?? 0; d[o + 17] = s.gravity ?? 0; d[o + 18] = s.kind; d[o + 19] = Math.random();
    this.head = (this.head + 1) % CAPACITY;
    this.dirty++;
  }

  update(dt: number): void {
    this.time += dt;
    this.uTime.value = this.time;
    if (!this.dirty) return;
    // Upload only what was written, split where the ring wraps.
    this.buffer.clearUpdateRanges();
    const n = Math.min(this.dirty, CAPACITY), start = (this.head - n + CAPACITY) % CAPACITY;
    const first = Math.min(n, CAPACITY - start);
    this.buffer.addUpdateRange(start * STRIDE, first * STRIDE);
    if (n > first) this.buffer.addUpdateRange(0, (n - first) * STRIDE);
    this.buffer.needsUpdate = true;
    this.dirty = 0;
  }

  clear(): void {
    this.data.fill(0);
    for (let i = 0; i < CAPACITY; i++) this.data[i * STRIDE + 3] = -1e6;
    this.dirty = CAPACITY;
  }
}
