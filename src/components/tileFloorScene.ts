/**
 * The hero's tiled floor, in three.js. Loaded on demand by HeroFloor, so three
 * never sits in the main bundle.
 *
 * One InstancedMesh of slightly rounded boxes on a darker base: the joints read
 * as cuts with depth. The glow lives in the joints: a violet-pink light under the tile
 * tops washes the joint floor and tile sides, never the tile faces, and fades with distance.
 * Tiles near the pointer lift a little (a soft wave). Renders only while
 * something is changing and the hero is on screen.
 */
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Plane,
  PlaneGeometry,
  PointLight,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type FloorOptions = {
  /** No wave, no pointer tracking: one still frame. */
  still: boolean;
  /** Pointer can hover (mouse / trackpad). */
  fine: boolean;
};

const CELL = 1; // one tile + one joint, in world units
const GAP = 0.02; // joint width at rest (opens a little near the pointer)
const TILE = CELL - GAP;
const DEPTH = 0.16; // tile thickness: how deep the cuts look
const RADIUS = 0.022; // ≈ 4px corner at the hero's scale
const COUNT = 34; // tiles per side
const LIFT = 0.22; // how far the tiles under the pointer rise
const SPREAD = 0.8; // how far the wave reaches (gaussian sigma, in tiles)
const OPEN = 0.03; // tiles shrink this much under the pointer, so their lit sides show
const HAZE = 0xf7f4fc; // the page ground colour: far tiles dissolve into it
const PARALLAX = 0.22; // how far the floor lags behind the page while scrolling (fraction of view height)
const FOLLOW = 0.32; // pointer smoothing per frame: high = snappy

export function createTileFloor(host: HTMLElement, events: HTMLElement, opts: FloorOptions) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "hero-floor__canvas";
  host.appendChild(canvas);

  const scene = new Scene();
  scene.fog = new Fog(HAZE, 10, 20);
  const camera = new PerspectiveCamera(27, 1, 0.1, 100);
  camera.position.set(0, 0, 8);

  // The floor: laid down and turned on the bias, like the reference.
  const floor = new Group();
  floor.rotation.set(-0.58, 0, 0.5);
  scene.add(floor);

  // The bed the tiles rest on: a muted lilac-grey, never lit. The glow is only on the tile sides
  // and edges near the pointer (point lights below the tops); nothing shines up from beneath.
  const glowMat = new ShaderMaterial({
    uniforms: {
      uBase: { value: new Color("#a49bb8") },
      uHaze: { value: new Color(HAZE) },
      uNear: { value: 10 },
      uFar: { value: 20 },
    },
    vertexShader: "varying vec2 vP; varying float vDepth; void main(){ vP = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: `
      varying vec2 vP;
      varying float vDepth;
      uniform vec3 uBase, uHaze;
      uniform float uNear, uFar;
      void main(){
        vec3 col = uBase * 0.8;
        col = mix(col, uHaze, smoothstep(uNear, uFar, vDepth));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const base = new Mesh(new PlaneGeometry(CELL * COUNT * 1.2, CELL * COUNT * 1.2), glowMat);
  floor.add(base);

  const tileMat = new MeshStandardMaterial({ color: new Color("#faf8fe"), roughness: 0.4, metalness: 0 });
  const tiles = new InstancedMesh(new RoundedBoxGeometry(TILE, TILE, DEPTH, 3, RADIUS), tileMat, COUNT * COUNT);
  floor.add(tiles);

  const cx = new Float32Array(COUNT * COUNT);
  const cy = new Float32Array(COUNT * COUNT);
  const lift = new Float32Array(COUNT * COUNT);
  const m = new Matrix4();
  const tint = new Color();
  for (let i = 0, k = 0; i < COUNT; i++) {
    for (let j = 0; j < COUNT; j++, k++) {
      cx[k] = (i - (COUNT - 1) / 2) * CELL;
      cy[k] = (j - (COUNT - 1) / 2) * CELL;
      m.makeTranslation(cx[k], cy[k], DEPTH / 2);
      tiles.setMatrixAt(k, m);
      // each tile a hair different, like real cut stone
      const v = 0.955 + Math.random() * 0.045;
      tiles.setColorAt(k, tint.setScalar(v));
    }
  }
  if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;

  // Daylight: soft sky plus a low key light so bevels and joints read.
  // Soft studio reflections give the tile faces a polished sheen that shifts with the angle.
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.2; // keep it a sheen, not a flood
  envScene.dispose();
  scene.add(new HemisphereLight(0xffffff, 0xc4b9d6, 0.95));
  scene.add(new AmbientLight(0xffffff, 0.12));
  const key = new DirectionalLight(0xffffff, 0.8);
  key.position.set(-4, 5, 6);
  scene.add(key);

  // The pointer's light sits below the tile tops, inside the joints: tile faces
  // (pointing up) get none of it, the tile sides and rounded edges catch it.
  const BASE_LIGHT = [16, 9, 8];
  const lights = [
    { l: new PointLight(0xb98cff, 16, 3.4, 2), dx: 0, dy: 0 },
    { l: new PointLight(0xff8ad8, 9, 2.6, 2), dx: 0.5, dy: 0.3 },
    { l: new PointLight(0xa56bff, 8, 2.6, 2), dx: -0.5, dy: -0.3 },
  ];
  lights.forEach(({ l }) => floor.add(l));

  // Pointer → floor coordinates.
  const ray = new Raycaster();
  const ndc = new Vector2();
  const plane = new Plane();
  const hit = new Vector3();
  const normal = new Vector3();
  const target = new Vector2(); // where the light wants to be (floor space)
  const cur = new Vector2(); // where it is
  let restNdc = new Vector2(0.4, -0.2);
  let visible = true;
  let raf = 0;
  let dirty = true;
  // Intro: tiles rise out of the floor one after another, starting at the light's resting point.
  const delay = new Float32Array(COUNT * COUNT);
  let t0 = -1;
  let baseY = 0;
  let viewH = 1;
  const INTRO = 0.9;

  const toFloor = (nx: number, ny: number, out: Vector2) => {
    floor.updateMatrixWorld();
    normal.set(0, 0, 1).applyQuaternion(floor.quaternion);
    plane.setFromNormalAndCoplanarPoint(normal, floor.position);
    ndc.set(nx, ny);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) {
      floor.worldToLocal(hit);
      out.set(hit.x, hit.y);
    }
  };

  // The floor drifts slower than the page as you scroll: depth.
  const applyScroll = () => {
    if (opts.still) return;
    const p = Math.min(1, Math.max(0, window.scrollY / Math.max(host.clientHeight, 1)));
    floor.position.y = baseY - p * viewH * PARALLAX;
    floor.rotation.z = 0.5 + p * 0.07;
  };

  const layout = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    const narrow = w < 768;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep a tile about the same on-screen size whatever the hero height
    camera.position.z = narrow ? 19 : Math.max(8.4, Math.min(12.8, 10300 / Math.max(h, 1)));
    camera.updateProjectionMatrix();
    const vh = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const vw = vh * camera.aspect;
    baseY = narrow ? -vh * 0.18 : -vh * 0.02;
    viewH = vh;
    floor.position.set(narrow ? 0 : vw * 0.16, baseY, 0);
    // haze starts a little past the middle of the floor and is complete near the top edge
    const z = camera.position.z;
    const fog = scene.fog as Fog;
    fog.near = z + 0.5;
    fog.far = z + 11;
    glowMat.uniforms.uNear.value = fog.near;
    glowMat.uniforms.uFar.value = fog.far;
    applyScroll();
    restNdc = narrow ? new Vector2(0.15, -0.45) : new Vector2(0.64, -0.2);
    toFloor(restNdc.x, restNdc.y, target);
    dirty = true;
  };

  const place = (now: number) => {
    if (t0 < 0) t0 = now;
    const t = (now - t0) / 1000;
    // the glow breathes: a slow ±10% swell, so it feels alive even when the pointer rests
    const breath = opts.still ? 1 : 1 + 0.1 * Math.sin(now * 0.0016);
    lights.forEach(({ l, dx, dy }, n) => {
      // the lights ride up with the wave, staying below the lifted tile tops so only sides and edges catch them
      l.position.set(cur.x + dx, cur.y + dy, DEPTH * 0.32 + (opts.still ? 0 : LIFT * 0.85));
      l.intensity = BASE_LIGHT[n] * breath;
    });
    let moving = false;
    let intro = false;
    const s2 = 2 * SPREAD * SPREAD;
    for (let k = 0; k < cx.length; k++) {
      const dx = cx[k] - cur.x;
      const dy = cy[k] - cur.y;
      const want = opts.still ? 0 : LIFT * Math.exp(-(dx * dx + dy * dy) / s2);
      const next = lift[k] + (want - lift[k]) * 0.22;
      if (Math.abs(next - lift[k]) > 1e-5) moving = true;
      lift[k] = next;
      const near = Math.exp(-(dx * dx + dy * dy) / (s2 * 1.6));
      const sc = opts.still ? 1 : 1 - OPEN * near;
      let rise = 0;
      if (!opts.still) {
        const p = Math.min(1, Math.max(0, (t - delay[k]) / INTRO));
        if (p < 1) intro = true;
        rise = -(1 - (1 - Math.pow(1 - p, 3))) * (DEPTH + 0.7);
      }
      m.makeScale(sc, sc, 1).setPosition(cx[k], cy[k], DEPTH / 2 + next + rise);
      tiles.setMatrixAt(k, m);
    }
    tiles.instanceMatrix.needsUpdate = true;
    return moving || intro;
  };

  const frame = () => {
    raf = 0;
    if (!visible) return;
    const before = cur.clone();
    cur.lerp(target, opts.still ? 1 : FOLLOW);
    const lightMoving = before.distanceToSquared(cur) > 1e-7;
    const waving = place(performance.now());
    renderer.render(scene, camera);
    if (lightMoving || waving || dirty || !opts.still) {
      dirty = false;
      raf = requestAnimationFrame(frame);
    }
  };
  const kick = () => {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  };

  // Intro: the light enters from the lower left and settles.
  layout();
  toFloor(-0.9, -0.85, cur);
  if (opts.still) cur.copy(target);
  for (let k = 0; k < delay.length; k++) delay[k] = Math.hypot(cx[k] - target.x, cy[k] - target.y) * 0.05;
  kick();

  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    toFloor(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1), target);
    kick();
  };
  const onLeave = () => {
    toFloor(restNdc.x, restNdc.y, target);
    kick();
  };
  if (!opts.still && opts.fine) {
    events.addEventListener("pointermove", onMove, { passive: true });
    events.addEventListener("pointerleave", onLeave);
  }

  const onScroll = () => {
    applyScroll();
    dirty = true;
    kick();
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  const ro = new ResizeObserver(() => {
    layout();
    kick();
  });
  ro.observe(host);

  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) {
      dirty = true;
      kick();
    }
  });
  io.observe(host);

  return () => {
    cancelAnimationFrame(raf);
    events.removeEventListener("pointermove", onMove);
    events.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("scroll", onScroll);
    ro.disconnect();
    io.disconnect();
    tiles.geometry.dispose();
    tileMat.dispose();
    envTex.dispose();
    pmrem.dispose();
    base.geometry.dispose();
    glowMat.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
