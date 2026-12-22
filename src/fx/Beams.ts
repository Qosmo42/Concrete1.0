import {
  AdditiveBlending, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, type Vector3,
} from 'three';

const CAPACITY = 256, STRIDE = 12;

/** Camera-facing glowing segments, rebuilt each frame: tracers, plasma bolts and engine jets. */
export class Beams {
  readonly mesh: Mesh;
  private data = new Float32Array(CAPACITY * STRIDE);
  private buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
  private geo = new InstancedBufferGeometry();
  private n = 0;

  constructor() {
    const plane = new PlaneGeometry(2, 2);
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.buffer.setUsage(DynamicDrawUsage);
    for (let i = 0; i < 3; i++) this.geo.setAttribute(`b${i}`, new InterleavedBufferAttribute(this.buffer, 4, i * 4));
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 b0, b1, b2; varying vec2 vQ; varying vec4 vC;
        void main() {
          vec3 a = (viewMatrix * vec4(b0.xyz, 1.0)).xyz, b = (viewMatrix * vec4(b1.xyz, 1.0)).xyz;
          a.z = min(a.z, -0.4); b.z = min(b.z, -0.4);
          vec3 dir = normalize(b - a + 1e-5), m = mix(a, b, position.y * 0.5 + 0.5);
          vec3 side = normalize(cross(dir, normalize(m)) + 1e-6);
          float w = max(b0.w, -m.z * 0.0016);
          vQ = position.xy; vC = vec4(b2.rgb * b1.w, b2.w);
          gl_Position = projectionMatrix * vec4(m + side * position.x * w + dir * position.y * w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec4 vC;
        void main() {
          float x = min(1.0, abs(vQ.x)), v = clamp(vQ.y * 0.5 + 0.5, 0.0, 1.0); // MSAA extrapolates past the edge
          float core = smoothstep(0.42, 0.05, x), halo = pow(1.0 - x, 2.5);
          float along = mix(pow(v, 1.6), 1.0 - abs(vQ.y) * 0.4, vC.a) * smoothstep(1.0, 0.94, abs(vQ.y));
          vec3 c = vC.rgb * (halo * 0.55 + core * 1.3) + vec3(core * 0.7) * max(vC.r, max(vC.g, vC.b));
          gl_FragColor = vec4(c * along, 1.0);
        }`,
    });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 90;
  }

  begin(): void { this.n = 0; }
  /** `solid` 0 fades toward the tail (tracer), 1 is evenly bright (bolt). */
  add(tail: Vector3, head: Vector3, width: number, intensity: number, r: number, g: number, b: number, solid = 0): void {
    if (this.n >= CAPACITY) return;
    this.data.set([tail.x, tail.y, tail.z, width, head.x, head.y, head.z, intensity, r, g, b, solid], this.n++ * STRIDE);
  }
  end(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * STRIDE);
    this.buffer.needsUpdate = true;
  }
}
