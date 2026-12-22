import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DepthTexture, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NearestFilter, NormalBlending, OrthographicCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Vector3,
  WebGLRenderTarget, type DataTexture, type IUniform, type WebGLRenderer,
} from 'three';
import { HAZE_GLSL, SUN_DIR } from '../gfx/lighting';
import { createCityMaterial, type CityUniforms } from '../gfx/materials';
import { Rng } from '../core/random';
import { createFacadeTextures } from '../gfx/textures';
import { buildCity, type CityGeometry } from './CityMesh';
import { CITY_RADIUS, WATER_Y, type CityLayout } from './cityLayout';

/** Everything beyond the installation: buildings, water, traffic, beacons and stack plumes. */
export class City {
  readonly group = new Group();
  readonly uniforms: CityUniforms = {
    uPower: { value: 1.1 }, uTime: { value: 0 }, uShadowMap: { value: null }, uShadowMatrix: { value: new Matrix4() },
  };
  readonly triangles: number;

  constructor(renderer: WebGLRenderer, layout: CityLayout, waterNormals: DataTexture, pixelScale: IUniform<number>) {
    const geo = buildCity(layout);
    const mat = createCityMaterial(createFacadeTextures(), this.uniforms);
    const meshes = geo.chunks.map((g) => new Mesh(g, mat));
    this.triangles = geo.chunks.reduce((n, g) => n + g.index!.count / 3, 0);
    for (const m of meshes) { m.matrixAutoUpdate = false; this.group.add(m); }
    this.bakeShadow(renderer, meshes);
    this.group.add(this.createWater(waterNormals), this.createLights(geo, pixelScale), this.createPlumes(geo, waterNormals));
  }

  set power(v: number) { this.uniforms.uPower.value = v; }
  get power(): number { return this.uniforms.uPower.value; }
  update(time: number): void { this.uniforms.uTime.value = time; }

  /** One static depth pass from the sun. The low angle makes the projection very wide but short. */
  private bakeShadow(renderer: WebGLRenderer, meshes: Mesh[]): void {
    const rt = new WebGLRenderTarget(4096, 2048, { depthTexture: new DepthTexture(4096, 2048, FloatType), minFilter: NearestFilter, magFilter: NearestFilter });
    const cam = new OrthographicCamera(-CITY_RADIUS, CITY_RADIUS, 480, -330, 10, 7200);
    const centre = new Vector3(0, 0, -900);
    cam.position.copy(centre).addScaledVector(SUN_DIR, 3600);
    cam.lookAt(centre);
    cam.updateMatrixWorld();
    const scene = new Scene();
    scene.overrideMaterial = new MeshBasicMaterial({ colorWrite: false });
    const parents = meshes.map((m) => m.parent);
    for (const m of meshes) scene.add(m);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    meshes.forEach((m, i) => parents[i]!.add(m));
    this.uniforms.uShadowMap.value = rt.depthTexture;
    this.uniforms.uShadowMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  private createWater(normals: DataTexture): Mesh {
    const mat = new MeshStandardMaterial({ color: 0x0a1014, roughness: 0.1, metalness: 0, envMapIntensity: 1.15 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uN: { value: normals }, uTime: this.uniforms.uTime });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform sampler2D uN; uniform float uTime;')
        .replace('#include <normal_fragment_maps>', `
          vec2 w1 = texture2D(uN, vW * .021 + uTime * vec2(.011, .006)).rg + texture2D(uN, vW * .0063 - uTime * vec2(.004, .005)).rg + texture2D(uN, vW.yx * .057 + uTime * .014).rg - 1.5;
          float wD = length(vViewPosition);
          vec3 wN = normalize(vec3(w1.x, 1.0 / mix(.17, .055, smoothstep(200., 1600., wD)), w1.y));
          normal = normalize((viewMatrix * vec4(wN, 0.)).xyz);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.16, .34, smoothstep(150., 1800., length(vViewPosition)));')
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(5.0, 3.2, 2.0));\n#include <opaque_fragment>');
    };
    const bed = new Mesh(new PlaneGeometry(15000, 15000).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x1b1c20, roughness: 1 }));
    bed.position.y = WATER_Y - 3;
    const water = new Mesh(new PlaneGeometry(6200, 4600).rotateX(-Math.PI / 2), mat);
    water.position.set(0, WATER_Y, -1600);
    this.group.add(bed);
    return water;
  }

  /** Traffic, quay lamps and aircraft beacons in a single draw call, animated in the vertex shader. */
  private createLights(geo: CityGeometry, pixelScale: IUniform<number>): Points {
    const r = new Rng(55);
    const a: number[] = [], b: number[] = [], col: number[] = [], par: number[] = [];
    const put = (p: readonly number[], q: readonly number[], c: readonly number[], size: number, speed: number, phase: number, blink: number, grid: number): void => {
      a.push(p[0]!, p[1]!, p[2]!, size); b.push(q[0]!, q[1]!, q[2]!, speed); col.push(c[0]!, c[1]!, c[2]!); par.push(phase, blink, grid);
    };
    for (const l of geo.lights) put(l.pos, l.pos, l.color, l.size, 0, 0, l.blink, l.blink > 0 ? 0 : l.grid);
    for (const s of geo.streets) {
      const len = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
      const towards = s.b[2] - s.a[2] > 0 || (s.b[2] === s.a[2] && r.chance(0.5));
      for (let i = 0; i < Math.min(30, len / 46); i++)
        put(s.a, s.b, towards ? [1, 0.88, 0.68] : [1, 0.1, 0.05], towards ? 2.1 : 1.5, r.range(13, 19) / len, r.next(), 0, 0);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(a.length / 4 * 3), 3));
    g.setAttribute('aA', new BufferAttribute(new Float32Array(a), 4));
    g.setAttribute('aB', new BufferAttribute(new Float32Array(b), 4));
    g.setAttribute('aCol', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aPar', new BufferAttribute(new Float32Array(par), 3));
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: this.uniforms.uTime, uPower: this.uniforms.uPower, uPx: pixelScale },
      vertexShader: `attribute vec4 aA, aB; attribute vec3 aCol, aPar; uniform float uTime, uPower, uPx; varying vec3 vC; ${HAZE_GLSL}
        void main(){
          vec3 p = mix(aA.xyz, aB.xyz, fract(aPar.x + uTime * aB.w));
          float k = aPar.y > 0. ? smoothstep(.55, .95, sin(uTime * (1.6 + aPar.y) + aPar.y * 40.)) * 1.4 : 1.;
          if (aPar.y < 0.) k = .7 + .3 * sin(uTime * 13. + p.x) * sin(uTime * 7.3);
          if (aPar.y == 0.) k *= step(aPar.z, uPower);
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = length(mv.xyz);
          float px = aA.w * uPx / d;
          float size = max(px * 2.2, 2.2);
          vC = aCol * k * (1. - hazeAmount(p - cameraPosition, cameraPosition.y).a * .8) * min(1., px * 2.2 / size + .12) * 3.4;
          gl_PointSize = size; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * pow(max(0., 1. - r), 1.6), 1.); }`,
    });
    const pts = new Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 60;
    return pts;
  }

  /** Wind-sheared exhaust columns: one camera-facing card each, shaped by scrolling noise. */
  private createPlumes(geo: CityGeometry, noise: DataTexture): Mesh {
    const list = [...geo.plumes].sort((p, q) => q.scale - p.scale).slice(0, 44)
      .sort((p, q) => Math.hypot(q.pos[0], q.pos[2]) - Math.hypot(p.pos[0], p.pos[2]));
    const g = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.setAttribute('uv', plane.getAttribute('uv'));
    g.setAttribute('aP', new InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [...p.pos, p.scale])), 4));
    g.setAttribute('aK', new InstancedBufferAttribute(new Float32Array(list.flatMap((p, i) => [p.steam ? 1 : 0, i * 0.37])), 2));
    g.instanceCount = list.length;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { uTime: this.uniforms.uTime, uN: { value: noise } },
      vertexShader: `attribute vec4 aP; attribute vec2 aK; uniform float uTime; varying vec2 vUv; varying vec2 vK; varying vec3 vRel;
        void main(){
          vUv = uv; vK = aK; float s = aP.w, v = uv.y;
          vec3 c = aP.xyz + vec3(v * v * 95. + v * 22., v * 165. * pow(1. - v * .35, 1.), v * 14.) * s;
          vec3 right = normalize(cross(vec3(0., 1., 0.), cameraPosition - aP.xyz));
          float w = (7. + v * 62.) * s * mix(1., 1.5, aK.x * (1. - v));
          c += right * position.x * w;
          vRel = c - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.);
        }`,
      fragmentShader: `uniform sampler2D uN; uniform float uTime; varying vec2 vUv, vK; varying vec3 vRel; ${HAZE_GLSL}
        void main(){
          vec2 p = vec2(vUv.x * .5 * (.35 + vUv.y), vUv.y * .85) + vK.y;
          float t = uTime * .022;
          float n = texture2D(uN, p * vec2(1., .8) - vec2(0., t)).b * .6 + texture2D(uN, p * 2.3 - vec2(t * .3, t * 1.9)).b * .4;
          float x = abs(vUv.x * 2. - 1.);
          float body = smoothstep(1., .15, x + (n - .5) * 1.5);
          float a = body * smoothstep(.22, .62, n + (1. - vUv.y) * .3) * smoothstep(0., .03, vUv.y) * pow(max(0., 1. - vUv.y), 1.15) * mix(.5, .72, vK.x);
          float side = clamp(.5 - (vUv.x - .5) * 1.3 + (n - .5) * 2., 0., 1.); // the sun is to the left
          vec3 dir = normalize(vRel);
          vec3 c = mix(vec3(.085, .085, .115), mix(vec3(.62, .30, .18), vec3(.95, .52, .36), vK.x), side * .8);
          vec4 h = hazeAmount(vRel, cameraPosition.y);
          c = mix(c, h.rgb, h.a) + hazeColor(dir) * .12;
          gl_FragColor = vec4(c, a);
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 61;
    return mesh;
  }
}
