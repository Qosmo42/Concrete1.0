import {
  LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RGBFormat, Scene, ShaderMaterial, UnsignedInt101111Type, Vector2, Vector3, WebGLRenderTarget,
  type IUniform, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three';
import { SUN_DIR } from '../gfx/lighting';

const MIPS = 6;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

function pass(fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
}

/**
 * HDR frame: world (MSAA) -> weapon over cleared depth -> bloom pyramid ->
 * sun shafts -> one combined grading pass to the canvas.
 */
export class Pipeline {
  readonly params = { damage: 0, flash: 0, blackout: 0, aberration: 0, heat: 0, menu: 0 };
  scale = 1;
  private hdr: WebGLRenderTarget;
  private mips: WebGLRenderTarget[] = [];
  private shafts: WebGLRenderTarget;
  private quad: Mesh;
  private scene = new Scene();
  private cam = new OrthographicCamera();
  private size = new Vector2(1, 1);
  private sun = new Vector3();

  private down = pass(/* glsl */ `
    uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
    vec3 s(float x, float y) { vec3 c = min(texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb, vec3(40.)); return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .22) : c; }
    void main() {
      vec3 c = s(0.,0.) * .125 + (s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) * .125;
      c += (s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.)) * .0625 + (s(-2.,-2.) + s(2.,-2.) + s(-2.,2.) + s(2.,2.)) * .03125;
      gl_FragColor = vec4(c, 1.);
    }`, { tSrc: { value: null }, uPx: { value: new Vector2() }, uFirst: { value: 0 } });

  private up = pass(/* glsl */ `
    uniform sampler2D tSrc, tBase; uniform vec2 uPx; uniform float uMix; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tSrc, vUv).rgb * .25;
      c += (texture2D(tSrc, vUv + uPx * vec2(1.,0.)).rgb + texture2D(tSrc, vUv - uPx * vec2(1.,0.)).rgb + texture2D(tSrc, vUv + uPx * vec2(0.,1.)).rgb + texture2D(tSrc, vUv - uPx * vec2(0.,1.)).rgb) * .125;
      c += (texture2D(tSrc, vUv + uPx).rgb + texture2D(tSrc, vUv - uPx).rgb + texture2D(tSrc, vUv + uPx * vec2(1.,-1.)).rgb + texture2D(tSrc, vUv + uPx * vec2(-1.,1.)).rgb) * .0625;
      gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, c, uMix), 1.);
    }`, { tSrc: { value: null }, tBase: { value: null }, uPx: { value: new Vector2() }, uMix: { value: 0.6 } });

  private shaft = pass(/* glsl */ `
    uniform sampler2D tSrc; uniform vec3 uSun; varying vec2 vUv;
    void main() {
      vec2 d = (uSun.xy - vUv) / 22.; vec2 p = vUv + d * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 c = vec3(0.); float w = 1.;
      for (int i = 0; i < 22; i++) { vec3 s = texture2D(tSrc, p).rgb; c += min(max(s - vec3(.95), 0.), vec3(3.)) * w; w *= .945; p += d; }
      gl_FragColor = vec4(min(c / 22., vec3(4.)) * uSun.z, 1.);
    }`, { tSrc: { value: null }, uSun: { value: this.sun } });

  private final = pass(/* glsl */ `
    uniform sampler2D tHdr, tBloom, tShaft; uniform vec2 uPx; uniform vec4 uFx; uniform vec4 uFx2; uniform float uTime; varying vec2 vUv;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 aces(vec3 v) { // Hill ACES fit
      v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * v;
      v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * v, 0., 1.);
    }
    void main() {
      float dmg = uFx.x, flash = uFx.y, dark = uFx.z, ab = uFx.w, heat = uFx2.x, menu = uFx2.y;
      vec2 c = vUv - .5; float r2 = dot(c, c);
      vec2 uv = vUv;
      // Heat shimmer above hot barrels
      float shimmer = heat * smoothstep(.5, .12, vUv.y) * smoothstep(.3, .05, abs(c.x));
      uv += vec2(sin(vUv.y * 90. - uTime * 14.) + sin(vUv.y * 47. + uTime * 9.), 0.) * shimmer * .0011;
      // Tearing while the installation is being hit
      float row = floor(vUv.y * 70.), tear = step(1. - ab * .22, h(vec2(row, floor(uTime * 24.))));
      uv.x += tear * (h(vec2(row, 3.)) - .5) * .022 * ab;
      vec2 off = c * (r2 * .0045 + ab * .011);
      vec3 col = vec3(texture2D(tHdr, uv + off).r, texture2D(tHdr, uv).g, texture2D(tHdr, uv - off).b);
      vec3 n = texture2D(tHdr, uv + vec2(uPx.x, 0.)).rgb + texture2D(tHdr, uv - vec2(uPx.x, 0.)).rgb + texture2D(tHdr, uv + vec2(0., uPx.y)).rgb + texture2D(tHdr, uv - vec2(0., uPx.y)).rgb;
      float peak = max(max(col.r, col.g), max(n.r, n.g) * .25);
      col = max(col + (col - n * .25) * .38 * smoothstep(1.4, .5, peak), 0.);
      col += texture2D(tBloom, uv).rgb * .085 + texture2D(tShaft, uv).rgb * .42;
      col += vec3(1., .62, .36) * flash;
      col *= 1.22 * (1. - dark * .45);
      col = aces(col);
      // Grade: teal shadows, warm highlights, gentle contrast
      float l = dot(col, vec3(.2126, .7152, .0722));
      col = mix(col, col * vec3(.90, 1.0, 1.10), (1. - smoothstep(0., .45, l)) * .55);
      col = mix(vec3(l), col, 1.1 - dark * .65);
      col = mix(col, smoothstep(0., 1., col), .22);
      col *= 1. - smoothstep(.16, .78, r2 * 1.35) * .62;
      col = mix(col, vec3(l * .75 + .05, .008, .004), dmg * smoothstep(.1, .52, r2) * .75);
      col *= 1. - menu * mix(.72, .06, smoothstep(.0, .78, vUv.x));
      col = mix(col * 12.92, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
      col += (h(gl_FragCoord.xy + fract(uTime) * 211.) - .5) * (.022 + ab * .05);
      gl_FragColor = vec4(col, 1.);
    }`, {
    tHdr: { value: null }, tBloom: { value: null }, tShaft: { value: null }, uPx: { value: new Vector2() },
    uFx: { value: [0, 0, 0, 0] }, uFx2: { value: [0, 0, 0, 0] }, uTime: { value: 0 },
  });

  constructor(private renderer: WebGLRenderer) {
    // Packed HDR: nothing reads alpha, and half the bytes matters most in the 4x MSAA buffer
    const opt = { type: UnsignedInt101111Type, format: RGBFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
    this.hdr = new WebGLRenderTarget(1, 1, { ...opt, depthBuffer: true, samples: 4 });
    for (let i = 0; i < MIPS; i++) this.mips.push(new WebGLRenderTarget(1, 1, opt));
    this.ups = this.mips.slice(0, MIPS - 1).map(() => new WebGLRenderTarget(1, 1, opt));
    this.shafts = new WebGLRenderTarget(1, 1, opt);
    this.quad = new Mesh(new PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }
  private ups: WebGLRenderTarget[];

  /**
   * three resolves at the end of every render() whose target has samples > 0, and checks after
   * the last draw. `lastOpaque` must be drawn every frame, after all framebuffer switches.
   */
  shareMultisamplePass(world: Scene, lastOpaque: Mesh): void {
    lastOpaque.onAfterRender = () => { if (this.sharePass) this.hdr.samples = 0; };
    world.onAfterRender = () => { this.hdr.samples = this.samples; };
  }
  bindSceneTarget(): void { this.renderer.setRenderTarget(this.hdr); }
  private sharePass = false;
  private samples = 4;
  private primer = new WebGLRenderTarget(1, 1, { type: UnsignedInt101111Type, format: RGBFormat });

  resize(cssW: number, cssH: number, scale: number, samples = this.samples): void {
    this.scale = scale;
    if (samples !== this.samples) {
      this.hdr.samples = this.samples = samples;
      this.hdr.dispose(); // storage is recreated on next use
    }
    const w = Math.max(2, Math.round(cssW * scale)), h = Math.max(2, Math.round(cssH * scale));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.size.set(w, h);
    this.hdr.setSize(w, h);
    for (let i = 0; i < MIPS; i++) {
      const mw = Math.max(2, w >> (i + 1)), mh = Math.max(2, h >> (i + 1));
      this.mips[i]!.setSize(mw, mh);
      this.ups[i]?.setSize(mw, mh);
    }
    this.shafts.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
  }
  get width(): number { return this.size.x; }
  get height(): number { return this.size.y; }

  private blit(mat: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  render(world: Scene, camera: PerspectiveCamera, weapon: Scene | null, weaponCam: PerspectiveCamera, time: number): void {
    const r = this.renderer;
    // Tile-based GPUs pay dearly for leaving a multisampled pass. Prime the weapon's shadow
    // map first (a 1x1 render triggers it), let three clear after the world's own shadow
    // pass, and skip the world's resolve when the weapon is about to draw into the same tiles.
    if (weapon) { r.autoClear = true; r.setRenderTarget(this.primer); r.render(weapon, weaponCam); }
    r.setRenderTarget(this.hdr);
    r.autoClear = true;
    this.sharePass = weapon !== null;
    r.render(world, camera);
    r.autoClear = false;
    if (weapon) { r.clearDepth(); r.render(weapon, weaponCam); }

    const d = this.down.uniforms;
    let src: Texture = this.hdr.texture, sw = this.size.x, sh = this.size.y;
    for (let i = 0; i < MIPS; i++) {
      const m = this.mips[i]!;
      d.tSrc!.value = src;
      (d.uPx!.value as Vector2).set(1 / sw, 1 / sh);
      d.uFirst!.value = i === 0 ? 1 : 0;
      this.blit(this.down, m);
      src = m.texture; sw = m.width; sh = m.height;
    }
    const u = this.up.uniforms;
    for (let i = MIPS - 2; i >= 0; i--) {
      u.tSrc!.value = src;
      u.tBase!.value = this.mips[i]!.texture;
      (u.uPx!.value as Vector2).set(1 / sw, 1 / sh);
      this.blit(this.up, this.ups[i]!);
      src = this.ups[i]!.texture; sw = this.ups[i]!.width; sh = this.ups[i]!.height;
    }

    // Shafts fade out smoothly as the sun leaves the frame
    this.sun.copy(SUN_DIR).multiplyScalar(1000).add(camera.position).project(camera);
    const facing = this.sun.z < 1 ? 1 : 0;
    const edge = Math.max(Math.abs(this.sun.x), Math.abs(this.sun.y));
    this.sun.set(this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5, facing * Math.max(0, 1 - Math.max(0, edge - 0.8) / 0.7));
    this.shaft.uniforms.tSrc!.value = this.mips[1]!.texture;
    this.blit(this.shaft, this.shafts);

    const f = this.final.uniforms, p = this.params;
    f.tHdr!.value = this.hdr.texture;
    f.tBloom!.value = src;
    f.tShaft!.value = this.shafts.texture;
    (f.uPx!.value as Vector2).set(1 / this.size.x, 1 / this.size.y);
    f.uFx!.value = [p.damage, p.flash, p.blackout, p.aberration];
    f.uFx2!.value = [p.heat, p.menu, 0, 0];
    f.uTime!.value = time % 1000;
    this.blit(this.final, null);
  }
}
