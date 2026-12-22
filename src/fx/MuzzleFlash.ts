import { AdditiveBlending, Group, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';

/** Short-lived gas flash at each muzzle, drawn with the weapon so it layers correctly. */
export class MuzzleFlash {
  readonly group = new Group();
  private flashes: Array<{ holder: Group; mat: ShaderMaterial; life: number }> = [];

  constructor(positions: readonly Vector3[]) {
    const plane = new PlaneGeometry(1, 1);
    const jet = new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
    for (const p of positions) {
      const mat = new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
        uniforms: { uI: { value: 0 }, uSeed: { value: 0 } },
        vertexShader: 'varying vec2 vU; varying float vJ; void main(){ vU = uv * 2. - 1.; vJ = step(.5, abs(normal.y)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */ `
          uniform float uI, uSeed; varying vec2 vU; varying float vJ;
          void main() {
            float r = length(vU), a = atan(vU.y, vU.x);
            float lobes = .42 + .24 * sin(a * 5. + uSeed) + .16 * sin(a * 9. - uSeed * 2.3) + .1 * sin(a * 17. + uSeed * 5.);
            float star = smoothstep(lobes, 0., r) + exp(-r * r * 24.) * 1.8;
            float v = vU.y * .5 + .5;
            float jet = smoothstep(.5 * (1. - v) + .06, 0., abs(vU.x) * 1.3) * smoothstep(1., .1, v);
            float f = mix(star, jet, vJ) * uI;
            gl_FragColor = vec4(mix(vec3(3.2, 1.15, .28), vec3(6., 4.4, 2.6), clamp(f, 0., 1.)) * f, 1.);
          }`,
      });
      const holder = new Group();
      holder.position.copy(p);
      const star = new Mesh(plane, mat);
      const j1 = new Mesh(jet, mat), j2 = new Mesh(jet, mat);
      star.scale.setScalar(1.15);
      j1.scale.set(0.34, 1, 1.7);
      j2.scale.set(0.34, 1, 1.7);
      j2.rotation.z = Math.PI / 2;
      holder.add(star, j1, j2);
      holder.visible = false;
      this.group.add(holder);
      this.flashes.push({ holder, mat, life: 0 });
    }
  }
  fire(i: number): void {
    const f = this.flashes[i]!;
    f.life = 1;
    f.mat.uniforms.uSeed!.value = Math.random() * 40;
    f.holder.rotation.z = Math.random() * 6.28;
    f.holder.scale.setScalar(0.75 + Math.random() * 0.5);
  }
  update(dt: number): void {
    for (const f of this.flashes) {
      f.life = Math.max(0, f.life - dt * 17);
      f.holder.visible = f.life > 0;
      f.mat.uniforms.uI!.value = f.life * 1.5;
    }
  }
}
