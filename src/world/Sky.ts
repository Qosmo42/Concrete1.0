import {
  BackSide, ClampToEdgeWrapping, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, PMREMGenerator,
  RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import { HAZE_GLSL } from '../gfx/lighting';

const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = clamp(p - i, 0., 1.); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 7; i++) { s += a * vnoise(p); p = m * p; a *= .5; }
  return s;
}`;

const SKY = /* glsl */ `
${HAZE_GLSL}
${NOISE}
float cloudDensity(vec2 p, float cover) {
  vec2 w = vec2(fbm(p * .6 + 3.1), fbm(p * .6 + 9.7)) - .5;
  float d = fbm(p * vec2(.75, 1.5) + w * 1.5);
  return smoothstep(cover, cover + .3, d);
}
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.);
  vec3 sunFlat = normalize(vec3(SUN_DIR.x, 0., SUN_DIR.z));
  float az = max(dot(normalize(vec3(d.x, 0., d.z) + 1e-5), sunFlat), 0.);
  float s = max(dot(d, SUN_DIR), 0.);
  vec3 horizon = hazeColor(vec3(d.x, 0.02, d.z));
  vec3 low = mix(vec3(.20, .145, .215), vec3(.92, .36, .15), pow(az, 2.2));
  vec3 mid = mix(vec3(.060, .088, .165), vec3(.26, .165, .20), pow(az, 3.));
  vec3 top = vec3(.013, .024, .062);
  vec3 c = mix(horizon, low, smoothstep(.0, .085, y));
  c = mix(c, mid, smoothstep(.05, .34, y));
  c = mix(c, top, smoothstep(.22, .95, y));
  c += vec3(1., .42, .14) * pow(s, 60.) * .9 + vec3(.9, .34, .12) * pow(s, 9.) * .25;

  // Sparse early stars overhead
  vec2 sp = d.xz / (d.y + .35) * 210.; vec2 si = floor(sp);
  float star = step(.9965, hash(si)) * smoothstep(.35, .0, length(fract(sp) - .5));
  c += star * smoothstep(.35, .8, y) * vec3(.5, .6, .8) * hash(si + 7.);

  if (d.y > .004) {
    // High cirrus, combed by wind
    vec2 q = d.xz / (d.y + .16);
    float ci = fbm(vec2(dot(q, vec2(.8, .6)) * .7, dot(q, vec2(-.6, .8)) * 3.4) + 4.);
    ci = smoothstep(.46, .86, ci) * smoothstep(.04, .3, y);
    c = mix(c, mix(vec3(.23, .19, .28), vec3(1.25, .52, .30), pow(az, 1.6)), ci * .55);
    // Broken stratocumulus deck, lit from beneath by the low sun
    vec2 p = d.xz / (d.y + .075) * .62 + vec2(2.7, 8.3);
    float cover = .50 + .05 * sin(p.x * .4);
    float den = cloudDensity(p, cover);
    if (den > .002) {
      vec2 toSun = normalize(SUN_DIR.xz) * .11;
      float occ = 0.;
      for (int i = 1; i <= 4; i++) occ += cloudDensity(p + toSun * float(i), cover);
      float lit = exp(-occ * .62);
      vec3 shade = mix(vec3(.045, .052, .092), vec3(.17, .085, .10), pow(az, 2.));
      vec3 glow = mix(vec3(.34, .18, .23), vec3(2.0, .70, .25), pow(az, 1.7));
      vec3 cc = mix(shade, glow, lit * (.35 + .65 * (1. - den * .55)));
      cc += glow * pow(s, 14.) * (1. - den) * .9;
      float fade = smoothstep(.02, .13, d.y);
      c = mix(c, mix(horizon, cc, fade), den * .93 * smoothstep(.006, .07, d.y));
    }
  }
  // Distant ranges dissolving into haze
  float a = atan(d.x, -d.z);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float h = .034 - fi * .009 + (fbm(vec2(a * (5. + fi * 4.) + fi * 17., fi)) - .5) * .052;
    float m = smoothstep(h + .0012, h - .0012, d.y);
    c = mix(c, horizon * mix(.80, .60, fi * .5) + vec3(.0, .006, .022), m * (.5 + fi * .14));
  }
  if (d.y < 0.) c = mix(horizon * .8, vec3(.022, .023, .030), smoothstep(0., .25, -d.y));
  return c;
}`;

const LAT_MIN = -0.12;

/** Sky is ray-evaluated once into a lat-long HDR map, then costs one fetch per pixel. */
export class Sky {
  readonly mesh: Mesh;
  readonly environment: Texture;

  constructor(renderer: WebGLRenderer) {
    const rt = new WebGLRenderTarget(4096, 1024, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    rt.texture.wrapS = RepeatWrapping;
    rt.texture.wrapT = ClampToEdgeWrapping;
    const bake = new ShaderMaterial({
      blending: NoBlending, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vUv; ${SKY}
        void main(){
          float a = (vUv.x - .5) * 6.2831853;
          float y = ${LAT_MIN} + (1. - ${LAT_MIN}) * vUv.y * vUv.y;
          float r = sqrt(max(0., 1. - y * y));
          gl_FragColor = vec4(skyColor(vec3(sin(a) * r, y, -cos(a) * r)), 1.);
        }`,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), bake);
    quad.frustumCulled = false;
    const bakeScene = new Scene();
    bakeScene.add(quad);
    renderer.setRenderTarget(rt);
    renderer.render(bakeScene, new OrthographicCamera());
    renderer.setRenderTarget(null);
    bake.dispose();

    // Image-based lighting comes from the same function, minus the sun disc (the DirectionalLight owns that).
    const dome = new Mesh(new SphereGeometry(10, 48, 32), new ShaderMaterial({
      side: BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vD; ${SKY} void main(){ gl_FragColor = vec4(min(skyColor(normalize(vD)), vec3(3.)), 1.); }`,
    }));
    const envScene = new Scene();
    envScene.add(dome);
    const pmrem = new PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(envScene, 0.01, 0.1, 50).texture;
    pmrem.dispose();
    dome.geometry.dispose();

    const mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: { uSky: { value: rt.texture } },
      vertexShader: `varying vec3 vD; void main(){ vD = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `uniform sampler2D uSky; varying vec3 vD; ${HAZE_GLSL}
        void main(){
          vec3 d = normalize(vD);
          vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853 + .5, sqrt(clamp((d.y - ${LAT_MIN}) / (1. - ${LAT_MIN}), 0., 1.)));
          vec3 c = textureLod(uSky, uv, 0.).rgb;
          float s = dot(d, SUN_DIR);
          float disc = smoothstep(.99972, .99984, s);
          c += vec3(1., .47, .17) * (disc * 26. + pow(max(s, 0.), 900.) * 2.2) * smoothstep(.03, .05, d.y);
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(1, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50; // after opaque geometry: only uncovered pixels are shaded
  }
}
