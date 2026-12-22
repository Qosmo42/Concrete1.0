import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CUSTOM, type CustomId, type Design, type El, type Part, type Zone } from "@/lib/design";
import { LOGO } from "@/ui/logo";

export type View = "front" | "back" | "thumb" | "side" | "top";
const DIR: Record<View, [number, number, number]> = {
  front: [0.16, 0.06, 1], back: [-0.2, 0.04, -1], thumb: [1, 0.1, 0.25], side: [-1, 0.08, 0.2], top: [0.1, 1, 0.35],
};
const TEX = 1024;

/** Leernerf en lichte plooi, procedureel in objectruimte: geen texture-downloads nodig. */
const GRAIN = `
vec3 gh(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return fract(sin(p)*43758.5453);}
float cell(vec3 x){vec3 i=floor(x),f=fract(x);float a=9.,b=9.;
 for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int l=-1;l<=1;l++){vec3 g=vec3(float(l),float(j),float(k));vec3 r=g+gh(i+g)*.85-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}
 return smoothstep(0.,.28,sqrt(b)-sqrt(a));}
vec3 bumpN(vec3 vp,vec3 n,float h){vec3 sx=dFdx(vp),sy=dFdy(vp);vec3 r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}`;

function leather(mat: THREE.MeshPhysicalMaterial, freq: number, amp: number) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj=(modelMatrix*vec4(position,1.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vObj;${GRAIN}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
       { float fade=smoothstep(.26,.10,length(fwidth(vObj))*${freq.toFixed(1)});
         if(fade>0.) normal=bumpN(-vViewPosition,normal,cell(vObj*${freq.toFixed(1)})*${amp.toFixed(5)}*fade); }`);
  };
  mat.customProgramCacheKey = () => `leather${freq}${amp}`;
  return mat;
}

export class ProductScene {
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private ctl: OrbitControls;
  private meshes: Record<string, THREE.Mesh> = {};
  private zones = {} as Record<Zone, { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; mesh: THREE.Mesh }>;
  private ro: ResizeObserver;
  private raf = 0;
  private dead = false;
  private fly: { p: THREE.Vector3; t0: number; from: THREE.Vector3 } | null = null;
  private imgs = new Map<string, Promise<HTMLImageElement>>();
  private design: Design | null = null;
  private guide: Zone | null = null;
  private job = 0;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  private def;
  private spin = false;

  constructor(private canvas: HTMLCanvasElement, private product: CustomId, private opt: { flags: (c: string) => string; onPick?: (p: Part | Zone, zone: boolean) => void }) {
    this.def = CUSTOM[product];
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.r.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.75 : 2));
    this.r.toneMapping = THREE.NeutralToneMapping;
    const pm = new THREE.PMREMGenerator(this.r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.55;
    pm.dispose();
    const key = new THREE.DirectionalLight("#fff6ea", 1.8); key.position.set(2.5, 4, 3.5);
    const rim = new THREE.DirectionalLight("#dfe9ff", 1.5); rim.position.set(-3.5, 2.5, -3);
    const fill = new THREE.DirectionalLight("#ffffff", 0.5); fill.position.set(-3, 0.5, 3);
    this.scene.add(key, rim, fill);
    this.ctl = new OrbitControls(this.cam, canvas);
    Object.assign(this.ctl, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: this.def.cam[0] * 0.48, maxDistance: this.def.cam[0] * 1.5, rotateSpeed: 0.85 });
    this.ctl.target.set(product === "gloves" ? 0.05 : 0, this.def.cam[1], product === "gloves" ? -0.08 : 0);
    this.cam.position.copy(this.place("front"));
    this.ctl.addEventListener("change", this.kick);
    this.ctl.addEventListener("start", () => { this.fly = null; this.spin = false; });
    canvas.style.touchAction = "none";
    let sx = 0, sy = 0;
    canvas.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; });
    canvas.addEventListener("pointerup", (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) < 6) this.pickAt(e); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement!);
    this.resize();
  }

  async load(url: string, onProgress?: (f: number) => void) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const g = url.endsWith(".json") // demohost zonder GLB-ondersteuning: zelfde model, als base64 in JSON
      ? await fetch(url).then((r) => r.json()).then((j: { glb: string }) => loader.parseAsync(Uint8Array.from(atob(j.glb), (c) => c.charCodeAt(0)).buffer, ""))
      : await loader.loadAsync(url, (e) => e.total && onProgress?.(e.loaded / e.total));
    if (this.dead) return;
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const name = (o.name || o.parent?.name || "").replace(/_\d+$/, "");
      this.meshes[name] = m;
      if (name.startsWith("zone_")) {
        const z = name.slice(5) as Zone;
        const cv = document.createElement("canvas"); cv.width = z === "thumb" ? TEX / 2 : TEX; cv.height = Math.round(cv.width * (this.def.zones[z]?.aspect ?? 1));
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = false;
        m.material = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, roughness: this.product === "gloves" ? 0.42 : 0.8, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
        m.renderOrder = 2;
        this.zones[z] = { cv, tex, mesh: m };
      } else m.material = this.material(name);
    });
    this.scene.add(g.scene);
    if (this.design) await this.setDesign(this.design);
    this.kick();
  }

  private material(n: string) {
    if (this.product !== "gloves") {
      if (n === "zip" || n === "snaps") return new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.34 });
      if (n === "stitch") return new THREE.MeshPhysicalMaterial({ roughness: 0.75 });
      if (this.product === "varsity" && n.startsWith("sleeve")) return leather(new THREE.MeshPhysicalMaterial({ roughness: 0.55, side: THREE.DoubleSide }), 34, 0.0011);
      // stof: wol is grof en dof, sportstof fijn geweven
      const wool = this.product === "varsity";
      return leather(new THREE.MeshPhysicalMaterial({ roughness: 0.9, sheen: wool ? 0.35 : 0.12, sheenRoughness: 0.6, side: THREE.DoubleSide }), wool ? 70 : 95, wool ? 0.0012 : 0.0004);
    }
    if (n === "core") return new THREE.MeshStandardMaterial({ color: "#070707", roughness: 1 });
    if (n === "eyelets") return new THREE.MeshStandardMaterial({ color: "#c9c9c9", metalness: 0.9, roughness: 0.3 });
    if (n === "placket") return new THREE.MeshStandardMaterial({ color: "#0b0b0b", roughness: 0.9, side: THREE.DoubleSide });
    if (n === "laces") return leather(new THREE.MeshPhysicalMaterial({ roughness: 0.95 }), 90, 0.0012);
    if (n === "stitch") return new THREE.MeshPhysicalMaterial({ roughness: 0.7 });
    if (n === "lining") return new THREE.MeshPhysicalMaterial({ roughness: 0.95, sheen: 0.4, side: THREE.DoubleSide });
    return leather(new THREE.MeshPhysicalMaterial({ roughness: 0.5 }), 30, 0.0011);
  }

  async setDesign(d: Design) {
    this.design = d;
    for (const [n, m] of Object.entries(this.meshes)) {
      const key = n as Part, mat = m.material as THREE.MeshPhysicalMaterial;
      const p = d.parts[key];
      if (!p) continue;
      mat.color.set(p.hex);
      if (this.def.fin.includes(key)) {
        const f = p.finish, cloth = this.product !== "gloves" && !(this.product === "varsity");
        mat.metalness = f === "metallic" ? 0.62 : cloth && f === "gloss" ? 0.12 : 0;
        if (cloth) mat.sheen = f === "gloss" ? 0 : 0.12;
        mat.roughness = f === "matte" ? (cloth ? 0.86 : 0.66) : f === "gloss" ? (cloth ? 0.4 : 0.34) : 0.36;
        if (!cloth) { mat.clearcoat = f === "gloss" ? 0.45 : 0; mat.clearcoatRoughness = 0.28; }
        if (d.material === "microfiber") mat.roughness = Math.min(1, mat.roughness + 0.08);
      }
    }
    for (const n of ["laces", "eyelets", "placket"]) if (this.meshes[n]) this.meshes[n].visible = d.closure === "lace";
    if (this.meshes.strap) this.meshes.strap.visible = d.closure === "velcro";
    const wz = this.zones.wrist?.mesh;
    if (wz) { wz.userData.z ??= wz.position.z; wz.position.z = wz.userData.z + (d.closure === "velcro" ? 0.036 : 0); }
    this.kick();
    await this.drawZones();
  }

  setGuide(z: Zone | null) { if (z !== this.guide) { this.guide = z; void this.drawZones(); } }

  private img(src: string) {
    if (!this.imgs.has(src)) this.imgs.set(src, new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = src; }));
    return this.imgs.get(src)!;
  }

  private async drawZones() {
    const d = this.design, job = ++this.job;
    if (!d || !Object.keys(this.zones).length) return;
    await Promise.all(d.els.filter((e) => e.kind === "text" || e.kind === "patch").map((e) => document.fonts.load(`64px "${e.kind === "patch" ? "Alfa Slab One" : e.font}"`, e.text || "A").catch(() => {})));
    const pics = new Map<string, HTMLImageElement>();
    await Promise.all(d.els.map(async (e) => {
      const src = e.kind === "flag" && e.flag ? this.opt.flags(e.flag) : e.kind === "image" ? e.image?.src : undefined;
      if (src) await this.img(src).then((i) => pics.set(e.id, i)).catch(() => {});
    }));
    if (job !== this.job || this.dead) return;
    for (const z of Object.keys(this.zones)) {
      const { cv, tex } = this.zones[z], c = cv.getContext("2d")!, S = cv.width, H = cv.height;
      c.clearRect(0, 0, S, H);
      for (const e of d.els) if (e.zone === z) drawEl(c, S, H, e, pics.get(e.id));
      if (this.guide === z) {
        c.save(); c.setLineDash([S / 40, S / 60]); c.lineWidth = S / 200;
        c.strokeStyle = "#fff"; c.strokeRect(S * 0.02, S * 0.02, S * 0.96, H - S * 0.04);
        c.lineDashOffset = S / 60; c.strokeStyle = "#e6458c"; c.strokeRect(S * 0.02, S * 0.02, S * 0.96, H - S * 0.04); c.restore();
      }
      tex.needsUpdate = true;
    }
    this.kick();
  }

  private pickAt(e: PointerEvent) {
    const b = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), this.cam);
    const hits = ray.intersectObjects(Object.values(this.meshes).filter((m) => m.visible));
    for (const h of hits) {
      const n = Object.entries(this.meshes).find(([, m]) => m === h.object)![0];
      if (n.startsWith("zone_")) {
        const z = this.zones[n.slice(5) as Zone], S = z.cv.width, H = z.cv.height;
        if (h.uv && z.cv.getContext("2d")!.getImageData(h.uv.x * S, (1 - h.uv.y) * H, 1, 1).data[3] > 60) return this.opt.onPick?.(n.slice(5), true);
        continue;
      }
      if (n === "core") continue;
      if (!(n in this.def.parts) && n !== "eyelets" && n !== "placket") continue;
      const part = (n === "eyelets" || n === "placket" ? "laces" : n) as Part;
      this.flash(part);
      return this.opt.onPick?.(part, false);
    }
  }

  flash(p: Part) {
    const m = this.meshes[p]?.material as THREE.MeshPhysicalMaterial | undefined;
    if (!m || this.reduced) return;
    const t0 = performance.now();
    const run = () => {
      const t = (performance.now() - t0) / 450;
      m.emissive.set("#ffffff"); m.emissiveIntensity = t >= 1 || this.dead ? 0 : 0.28 * Math.sin(Math.PI * t);
      this.kick(); if (t < 1 && !this.dead) requestAnimationFrame(run);
    };
    run();
  }

  private place(v: View) {
    const [D] = this.def.cam, a = this.cam.aspect, wide = this.product === "gloves" ? 0.62 : this.product === "tracksuit" ? 0.6 : 0.98;
    return new THREE.Vector3(...DIR[v]).normalize().multiplyScalar(Math.min(D * 1.48, D * Math.max(1, wide / a))).add(this.ctl?.target ?? new THREE.Vector3());
  }
  view(v: View) {
    const p = this.place(v);
    if (this.reduced) { this.cam.position.copy(p); this.ctl.update(); this.kick(); return; }
    this.fly = { p, from: this.cam.position.clone(), t0: performance.now() }; this.kick();
  }
  /** Rustig ronddraaien tot de bezoeker het model zelf vastpakt. */
  turntable(on: boolean) { this.spin = on && !this.reduced; this.last = 0; this.kick(); }
  private last = 0;
  zoom(f: number) {
    const o = this.cam.position.clone().sub(this.ctl.target);
    o.setLength(THREE.MathUtils.clamp(o.length() * f, this.ctl.minDistance, this.ctl.maxDistance)); this.cam.position.copy(o.add(this.ctl.target)); this.ctl.update(); this.kick();
  }
  rotate(dx: number, dy: number) {
    this.spin = false;
    const s = new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(this.ctl.target));
    s.theta += dx; s.phi = THREE.MathUtils.clamp(s.phi + dy, 0.1, 3.04);
    this.cam.position.setFromSpherical(s).add(this.ctl.target); this.ctl.update(); this.kick();
  }

  /** Stilstaande aanzichten voor overzicht, winkelwagen en productiebon. */
  async snapshot(v: View, size = 640, bg: string | null = "#e9e7e0", type = "image/jpeg") {
    if (this.design) { const g = this.guide; this.guide = null; await this.drawZones(); this.guide = g; }
    const pos = this.cam.position.clone(), asp = this.cam.aspect, pr = this.r.getPixelRatio(), sz = this.r.getSize(new THREE.Vector2());
    const spin = this.spin; this.spin = false;
    this.r.setPixelRatio(1); this.r.setSize(size, size, false); this.cam.aspect = 1; this.cam.updateProjectionMatrix();
    this.cam.position.copy(this.place(v)); this.cam.lookAt(this.ctl.target);
    this.scene.background = bg ? new THREE.Color(bg) : null;
    this.r.render(this.scene, this.cam);
    const url = this.canvas.toDataURL(type, 0.9);
    this.scene.background = null; this.cam.aspect = asp; this.cam.updateProjectionMatrix(); this.cam.position.copy(pos);
    this.r.setPixelRatio(pr); this.r.setSize(sz.x, sz.y, false); this.ctl.update();
    this.r.render(this.scene, this.cam);
    this.spin = spin; this.last = 0;
    if (this.guide) void this.drawZones();
    return url;
  }

  private resize() {
    const b = this.canvas.parentElement!.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const first = this.canvas.dataset.ready !== "1";
    this.r.setSize(b.width, b.height, false); this.cam.aspect = b.width / b.height; this.cam.updateProjectionMatrix();
    if (first) { this.cam.position.copy(this.place("front")); this.canvas.dataset.ready = "1"; }
    this.r.render(this.scene, this.cam); this.kick();
  }
  private kick = () => { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this.tick); };
  private tick = () => {
    this.raf = 0;
    if (this.fly) {
      const t = Math.min(1, (performance.now() - this.fly.t0) / 700), k = 1 - (1 - t) ** 3;
      const T = this.ctl.target, a = new THREE.Spherical().setFromVector3(this.fly.from.clone().sub(T)), b = new THREE.Spherical().setFromVector3(this.fly.p.clone().sub(T));
      let dt = b.theta - a.theta; dt = ((dt + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.cam.position.setFromSpherical(new THREE.Spherical(a.radius + (b.radius - a.radius) * k, a.phi + (b.phi - a.phi) * k, a.theta + dt * k)).add(T);
      if (t >= 1) this.fly = null; else this.kick();
    }
    if (this.spin && !document.hidden) {
      const now = performance.now(), dt = this.last ? Math.min(60, now - this.last) : 16; this.last = now;
      this.cam.position.sub(this.ctl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.00055).add(this.ctl.target); this.kick();
    }
    this.ctl.update();
    this.r.render(this.scene, this.cam);
  };
  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    Object.values(this.zones).forEach((z) => z.tex.dispose()); this.scene.environment?.dispose(); this.r.dispose(); this.r.forceContextLoss();
  }
}

function drawEl(c: CanvasRenderingContext2D, S: number, H: number, e: El, pic?: HTMLImageElement) {
  c.save();
  c.translate(S * (0.5 + e.x), H * (0.5 - e.y)); c.rotate((-e.rot * Math.PI) / 180);
  const w = S * e.scale; c.fillStyle = e.color;
  const path = (k: "mark" | "word", width: number, dx = 0, dy = 0) => {
    const [, , vw, vh] = LOGO[k].vb.split(" ").map(Number), q = width / vw;
    c.save(); c.translate(dx, dy); c.scale(q, q); c.translate(-vw / 2, -vh / 2); c.fill(new Path2D(LOGO[k].d)); c.restore();
  };
  if (e.kind === "logo") path("mark", w);
  else if (e.kind === "word") path("word", w);
  else if (e.kind === "lockup") { path("mark", w * 0.27, -w * 0.365); path("word", w * 0.68, w * 0.16); } else if (e.kind === "text" && e.text) {
    c.font = `200px "${e.font}"`; c.textAlign = "center"; c.textBaseline = "middle";
    const m = c.measureText(e.text), k = Math.min(w / m.width, (S * 0.34 * Math.max(0.5, e.scale)) / 200);
    c.scale(k, k); c.fillText(e.text, 0, 0);
  } else if (e.kind === "patch") {
    const h = w * 0.62; c.fillStyle = "#101010"; c.fillRect(-w / 2, -h / 2, w, h);
    c.strokeStyle = "#3a3a3a"; c.lineWidth = S / 300; c.setLineDash([S / 120, S / 160]); c.strokeRect(-w / 2 + w * 0.03, -h / 2 + w * 0.03, w * 0.94, h - w * 0.06);
    c.fillStyle = e.color; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `${w * 0.093}px "Alfa Slab One"`;
    ["Warriors Always", "Overcome", "A", "Mountain"].forEach((t, i) => c.fillText(t, 0, (i - 1.5) * h * 0.215));
  } else if (pic) {
    const r = e.kind === "flag" ? 0.75 : (e.image!.h / e.image!.w);
    c.drawImage(pic, -w / 2, (-w * r) / 2, w, w * r);
  }
  c.restore();
}
