import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './chunkshim.js';
// Photo (path-traced) mode removed Dec 2026: it overheated tablets and phones. setPhotoreal is now never called.
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildGroundDetail } from './detail.js';
import { buildTRex } from './trex.js';
import { buildTVGame } from './tvgame.js';
import { DOORS, GLASS_SLIDERS, GARAGE_DOORS, BLINDS, buildHouse, applyPlanTransform, ROOMS, OUTDOOR, H, LANDSCAPE } from './model.js';
import { DOWNLIGHTS, SWITCHES, FITTINGS, LIGHT_TYPES } from './fittings.js';
import { makeMaterials } from './materials.js';
import { CelestialSky } from './sky.js';
import * as AO from './ao.js';
import { tr as T, applyLang, setLang, onLang, LANG } from './i18n.js';
import { buildTerrain, buildNearGround, peakPositions } from './terrain.js';
import { setHorizon, horizonAlt, sunAltAz, moonInfo, localToUTC, tzOffsetMinutes, dirWorld, buildBVH, studySpaces, analyseDay } from './sunstudy.js';

const $ = s => document.querySelector(s);
const loadMsg = (m, p) => { $('#ldmsg').textContent = T(m); if (p != null) $('#ldfill').style.width = (p * 100).toFixed(0) + '%'; };
const fetchJSON = u => fetch(u).then(r => r.json());

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
// ---- quality tier: tablets and phones get a lighter pipeline; resolution adapts to the frame rate ----
const UA = navigator.userAgent, TOUCH = navigator.maxTouchPoints > 1;
const IS_TOUCH_DEVICE = /iPad|iPhone|Android/.test(UA) || (/Macintosh/.test(UA) && TOUCH);
let QUALITY = localStorage.getItem('quality') || 'auto';
const FAST = QUALITY === 'fast' || (QUALITY === 'auto' && IS_TOUCH_DEVICE);
const PR_MAX = FAST ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, QUALITY === 'high' ? 2 : 1.5);
const PR_MIN = FAST ? 0.6 : 0.8;
let PR = PR_MAX;
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
$('#viewport').appendChild(renderer.domElement);
const labels = new CSS2DRenderer(); labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 5 });
document.body.appendChild(labels.domElement);
const cross = document.createElement('div'); cross.id = 'crosshair'; document.body.appendChild(cross);

// ---- render on demand: draw only while something is changing (saves tablets a lot of work) ----
let dirtyUntil = performance.now() + 6000;
function poke(ms = 700) { dirtyUntil = Math.max(dirtyUntil, performance.now() + ms); }
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input', 'change', 'click', 'touchmove']) addEventListener(ev, () => poke(ev === 'pointermove' ? 300 : 900), { capture: true, passive: true });
THREE.DefaultLoadingManager.onLoad = () => poke(1500); THREE.DefaultLoadingManager.onProgress = () => poke(800);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 80000);

// ---------- data ----------
loadMsg('Loading site data…', 0.05);
const [horizon, sunYear, stars, milkyway, constellations] = await Promise.all([
  fetchJSON('./data/horizon.json'), fetchJSON('./data/sunhours.json'), fetchJSON('./data/stars.json'), fetchJSON('./data/milkyway.json'), fetchJSON('./data/constellations.json')]);
setHorizon(horizon);

// ---------- house ----------
loadMsg('Building the house from the approved plans…', 0.12);
const M = makeMaterials(renderer);
const built = buildHouse(M);
// baked ambient occlusion: split big faces, then load the offline-baked shading (data/ao.*); bake mode: ?bakeao
let bakedAO = false;
AO.wallEdges(built.root, H.ffl, H.ceil);
const aoT0 = performance.now(), aoList = AO.prepare(built.root); console.log('ao prep ms', Math.round(performance.now() - aoT0), AO.signature(aoList).length);
const aoReady = (async () => {
  const sig = AO.signature(aoList);
  if (new URLSearchParams(location.search).has('bakeao')) {
    const t0 = performance.now(), data = AO.bake(built.root, aoList);
    let bin = ''; for (let i = 0; i < data.length; i += 8192) bin += String.fromCharCode.apply(null, data.subarray(i, i + 8192));
    window.__aoBake = { sig, b64: btoa(bin), ms: Math.round(performance.now() - t0) }; AO.apply(aoList, data); bakedAO = true; return;
  }
  try {
    const [meta, buf] = await Promise.all([fetch('data/ao.json', { cache: 'no-cache' }).then(r => r.json()), fetch('data/ao.bin', { cache: 'no-cache' }).then(r => r.arrayBuffer())]);
    if (meta.sig !== sig) { console.warn('baked AO is out of date; skipped'); return; }
    AO.apply(aoList, new Uint8Array(buf)); bakedAO = true;
  } catch (e) { console.warn('baked AO unavailable', e); }
})();
const house = applyPlanTransform(built.root);
scene.add(house);
house.traverse(o => { if (o.isMesh) { o.matrixAutoUpdate = true; } });
house.updateMatrixWorld(true);
const PLAN = house.matrix.clone();
const planToWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(PLAN);
const PLAN_INV = PLAN.clone().invert(); const worldToPlan = v => v.clone().applyMatrix4(PLAN_INV).toArray();
const neighbours = house.getObjectByName('neighbours');
house.add(buildGroundDetail(LANDSCAPE, FAST));   // pebbles and turf pile
{ const tv = buildTVGame(); tv.position.set(0.2025, H.ffl + 1.465, 2.8); tv.rotation.y = Math.PI / 2; house.add(tv); }   // original game paused on the living TV
{ const t = buildTRex(); t.position.set(6.15, H.ffl + 0.76, 2.53); t.rotation.y = Math.PI; house.add(t); }   // T. rex on the dining table, facing the living room

// ---------- doors: white leaves that open as the camera walks up to them ----------
const doors = (() => {
  const grp = new THREE.Group(); grp.name = 'doors'; house.add(grp);
  const leafH = 2.09, list = [];
  const handle = (g, x, flip) => { for (const sz of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.018), M.blackMetal); k.position.set(x - 0.05 * flip, H.ffl + 1.0, sz * 0.045); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16), M.blackMetal); r.rotation.x = Math.PI / 2; r.position.set(x, H.ffl + 1.0, sz * 0.03); g.add(k, r); } };
  const leaf = (w, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, leafH, 0.038), mat); m.castShadow = m.receiveShadow = true; return m; };
  for (const d of DOORS) {
    const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), ux = (d.b[0] - d.a[0]) / L, uz = (d.b[1] - d.a[1]) / L;
    const base = new THREE.Group(); base.position.set(d.a[0], 0, d.a[1]); base.rotation.y = -Math.atan2(uz, ux); grp.add(base);
    const mat = d.entry ? M.entryDoor : M.whitePaint, parts = [];
    if (d.slide) {   // pocket slider: flush black pull, slides its own width into the wall
      const p = new THREE.Group(), m = leaf(L - 0.01, mat); m.position.set(L / 2, H.ffl + 0.01 + leafH / 2, 0); p.add(m);
      const xp = d.slide < 0 ? L - 0.07 : 0.07;
      for (const sz of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.006), M.blackMetal); k.position.set(xp, H.ffl + 1.0, sz * 0.021); p.add(k); }
      base.add(p); parts.push({ g: p, slide: d.slide * (L - 0.06) });
    } else {
      const n = !d.entry && L > 1.1 ? 2 : 1, w = L / n;
      for (let i = 0; i < n; i++) {   // hinged leaf; wide cupboard openings get a pair of bifolds that fold out into the hall
        const pv = new THREE.Group(), hold = new THREE.Group(); hold.add(pv);
        let fold = null;
        if (n === 2) { const h = w / 2 - 0.004, a = leaf(h, mat), b = leaf(h, mat); a.position.set(h / 2, H.ffl + 0.01 + leafH / 2, 0); pv.add(a);
          fold = new THREE.Group(); fold.position.x = w / 2; b.position.set(h / 2, H.ffl + 0.01 + leafH / 2, 0); fold.add(b); pv.add(fold);
          const k = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 12), M.blackMetal); k.rotation.x = Math.PI / 2; k.position.set(h - 0.05, H.ffl + 1.0, -0.03); fold.add(k); }
        else { const m = leaf(w - 0.008, mat); m.position.set(w / 2, H.ffl + 0.01 + leafH / 2, 0); pv.add(m); handle(pv, w - 0.08, 1); }
        if (i === 1) { hold.position.x = L; hold.rotation.y = Math.PI; }
        base.add(hold); parts.push({ g: pv, fold, swing: i === 1 ? -1 : 1 });
      }
    }
    list.push({ ...d, L, ux, uz, cx: (d.a[0] + d.b[0]) / 2, cz: (d.a[1] + d.b[1]) / 2, parts, t: 0, sign: 1, fixedSign: d.swingTo || (!d.slide && !d.entry && L > 1.1 ? 1 : 0) });
  }
  for (const g of GLASS_SLIDERS) {   // four-pane slider: outer panes fixed on the outer track, middle pair slides out behind them
    const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), ux = (g.b[0] - g.a[0]) / L, uz = (g.b[1] - g.a[1]) / L, n = g.panes, w = L / n, h = g.y1 - g.y0;
    const base = new THREE.Group(); base.position.set(g.a[0], 0, g.a[1]); base.rotation.y = -Math.atan2(uz, ux); grp.add(base);
    const inward = (-uz * g.n[0] + ux * g.n[1]) > 0 ? 1 : -1, parts = [];   // local +z toward the room?
    const moves = i => n === 2 ? i === 1 : (i === 1 || i === 2);   // two-pane: the right pane slides behind the fixed left one
    for (let i = 0; i < n; i++) {
      const p = new THREE.Group(), fr = 0.045, track = (moves(i) ? 0.035 : -0.035) * inward;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * fr + 0.01, h - 2 * fr + 0.01, 0.01), M.glass); glass.name = 'glass'; glass.position.set(w / 2, g.y0 + h / 2, 0); p.add(glass);
      for (const [x0, x1, y0, y1] of [[0, w, 0, fr], [0, w, h - fr, h], [0, fr, 0, h], [w - fr, w, 0, h]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.04), M.frame); b.position.set((x0 + x1) / 2, g.y0 + (y0 + y1) / 2, 0); b.castShadow = true; p.add(b); }
      if (moves(i)) { const hd = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.4, 0.03), M.frame); hd.position.set(i === 1 && n === 4 ? fr + 0.02 : w - fr - 0.02, g.y0 + 1.0 - 0.06, 0.03 * inward); p.add(hd); }
      p.position.set(i * w, 0, track); base.add(p);
      if (moves(i)) parts.push({ g: p, x0: i * w, slide: (n === 2 || i === 1 ? -1 : 1) * (w - 0.06) });
    }
    list.push({ a: g.a, b: g.b, L, ux, uz, cx: (g.a[0] + g.b[0]) / 2, cz: (g.a[1] + g.b[1]) / 2, parts, t: 0, sign: 1, glass: true, reach: 2.2 });
  }
  for (const g of GARAGE_DOORS) {   // sectional door: four insulated panels that ride up the side tracks, round the curve and run back flat under the ceiling
    const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), ux = (g.b[0] - g.a[0]) / L, uz = (g.b[1] - g.a[1]) / L;
    const base = new THREE.Group(); base.position.set(g.a[0], 0, g.a[1]); base.rotation.y = -Math.atan2(uz, ux); grp.add(base);
    const inward = (-uz * g.n[0] + ux * g.n[1]) > 0 ? 1 : -1, H0 = g.y1 - g.y0, NP = 4, ph = H0 / NP, R = 0.25, Q = Math.PI * R / 2;
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x2b2a29, roughness: 0.48, metalness: 0.35 }), grooveMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7 });
    const P = s => s <= H0 ? [0, g.y0 + s] : s <= H0 + Q ? [R - R * Math.cos((s - H0) / R), g.y1 + R * Math.sin((s - H0) / R)] : [R + (s - H0 - Q), g.y1 + R];   // [inward, y]
    const panels = [];
    for (let i = 0; i < NP; i++) {
      const m = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(L - 0.02, ph - 0.006, 0.04), panelMat); body.castShadow = body.receiveShadow = true; m.add(body);
      for (const f of [-1 / 6, 1 / 6]) { const gv = new THREE.Mesh(new THREE.BoxGeometry(L - 0.03, 0.008, 0.004), grooveMat); gv.position.set(0, f * ph, -inward * 0.021); m.add(gv); }   // ribbed face, two grooves per panel
      { const lap = new THREE.Mesh(new THREE.BoxGeometry(L - 0.04, 0.03, 0.014), grooveMat); lap.position.set(0, (i < NP - 1 ? 0.5 : -0.5) * ph, inward * 0.012); if (i < NP - 1) m.add(lap); }   // panel joint overlaps the one above, so no light shows through
      if (i === 0) { const seal = new THREE.Mesh(new THREE.BoxGeometry(L - 0.02, 0.035, 0.03), grooveMat); seal.position.set(0, -ph / 2 - 0.005, 0); m.add(seal); }   // rubber floor seal
      base.add(m); panels.push(m);
    }
    for (const [x, y, w, h] of [[0.02, (g.y0 + g.y1) / 2, 0.09, H0 + 0.02], [L - 0.02, (g.y0 + g.y1) / 2, 0.09, H0 + 0.02], [L / 2, g.y1 - 0.015, L + 0.05, 0.09]]) {   // black jamb and head stops outside the door
      const st = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), M.frame); st.position.set(x, y, -inward * 0.044); st.castShadow = st.receiveShadow = true; base.add(st); }
    for (const x of [0.02, L - 0.02]) {   // side tracks: vertical, curved, then horizontal under the ceiling
      const pts = []; for (let k = 0; k <= 40; k++) { const s = (k / 40) * (H0 + Q + H0 + 0.3); const [w, y] = P(s); pts.push(new THREE.Vector3(x, y, inward * (w + 0.03))); }
      base.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.018, 6), M.blackMetal)); }
    { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, L, 12), M.steelDark); sp.rotation.z = Math.PI / 2; sp.position.set(L / 2, g.y1 + 0.12, inward * 0.12); base.add(sp); }   // torsion spring bar
    const place = e => {
      const D = e * (H0 + 0.04);
      panels.forEach((m, i) => {
        const [w0, y0] = P(i * ph + D), [w1, y1] = P((i + 1) * ph + D);
        m.position.set(L / 2, (y0 + y1) / 2, inward * (w0 + w1) / 2);
        m.rotation.set(Math.atan2(inward * (w1 - w0), y1 - y0), 0, 0);
      });
    };
    place(0);
    list.push({ a: g.a, b: g.b, L, ux, uz, cx: (g.a[0] + g.b[0]) / 2, cz: (g.a[1] + g.b[1]) / 2, parts: [], t: 0, sign: 1, reach: 5.5, place });
  }
  return list;
})();
window.__doors = doors;
const _pp = new THREE.Vector3();
// ---------- blackout roller blinds (master sliders, living slider, the two windows beside the TV) ----------
const blinds = (() => {
  const grp = new THREE.Group(); grp.name = 'blinds'; house.add(grp);
  const fabric = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.95, side: THREE.DoubleSide });
  const cas = new THREE.MeshStandardMaterial({ color: 0xeeeeec, roughness: 0.5 });
  const list = [];
  for (const b of BLINDS) {
    const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), ux = (b.b[0] - b.a[0]) / L, uz = (b.b[1] - b.a[1]) / L, h = b.y1 - b.y0;
    const base = new THREE.Group(); base.position.set(b.a[0], 0, b.a[1]); base.rotation.y = -Math.atan2(uz, ux); grp.add(base);
    const box = new THREE.Mesh(new THREE.BoxGeometry(L, 0.09, 0.09), cas); box.position.set(L / 2, b.y1 + 0.045, 0); base.add(box);   // cassette
    const sheetGeo = new THREE.BoxGeometry(L - 0.02, 1, 0.004); sheetGeo.translate(0, -0.5, 0);   // hangs down from y = 0
    const sheet = new THREE.Mesh(sheetGeo, fabric); sheet.position.set(L / 2, b.y1, 0); sheet.castShadow = true; base.add(sheet);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(L - 0.02, 0.025, 0.012), cas); bar.position.set(L / 2, b.y1, 0); base.add(bar);   // bottom rail
    list.push({ sheet, bar, h, y1: b.y1, t: 0 });
  }
  const set = t => { for (const b of list) { const d = Math.max(0.001, b.h * t); b.sheet.scale.y = d; b.sheet.visible = t > 0.002; b.bar.position.y = b.y1 - d; } };
  set(0);
  return { list, want: 0, t: 0, set };
})();
{ const btn = document.createElement('button'); btn.id = 'blindsbtn'; btn.textContent = 'Blinds'; btn.title = 'Lower or raise the blackout blinds'; document.querySelector('#timebar .modes').appendChild(btn);
  btn.onclick = () => { blinds.want = blinds.want ? 0 : 1; btn.classList.toggle('on', !!blinds.want); poke(4000); }; }
window.__blinds = blinds;
function updateBlinds(dt) {
  if (Math.abs(blinds.want - blinds.t) < 0.001) return false;
  blinds.t += Math.sign(blinds.want - blinds.t) * Math.min(Math.abs(blinds.want - blinds.t), dt / 3);   // about 3 s travel
  blinds.set(blinds.t * blinds.t * (3 - 2 * blinds.t)); return true;
}
function updateDoors(dt) {   // returns true while any door is moving
  _pp.copy(camera.position).applyMatrix4(house.matrixWorld.clone().invert());
  let moving = false;
  for (const d of doors) {
    const dist = Math.hypot(_pp.x - d.cx, _pp.z - d.cz), want = dist < (d.reach || 1.6) && _pp.y < H.ceil + 0.5 ? 1 : 0;
    if (Math.abs(want - d.t) < 0.002) { if (d.t !== want) { d.t = want; } continue; }
    if (d.fixedSign) d.sign = d.fixedSign;   // bifolds always open out into the hall
    else if (d.t < 0.01 && want) d.sign = ((_pp.x - d.a[0]) * -d.uz + (_pp.z - d.a[1]) * d.ux) > 0 ? 1 : -1;   // swing away from the viewer
    d.t += d.place ? Math.sign(want - d.t) * Math.min(Math.abs(want - d.t), dt / 5) : (want - d.t) * Math.min(1, dt * 5); moving = true;   // garage door: steady 5 s travel
    const e = d.t * d.t * (3 - 2 * d.t);
    if (d.place) d.place(d.t);
    for (const p of d.parts) { if (p.swing) { const a = p.fold ? 1.35 : 1.5; p.g.rotation.y = p.swing * d.sign * e * a; if (p.fold) p.fold.rotation.y = -p.swing * d.sign * e * a * 2; } else p.g.position.x = (p.x0 || 0) + p.slide * e; }
  }
  return moving;
}

// occlusion structures for the live sun study and walk collisions (plan frame)
const bvhOwn = buildBVH(built.occluders);
const bvhAll = buildBVH([...built.occluders, ...built.neighbourGeoms]);
const spaces = studySpaces(0.4);

// ---------- sky ----------
const sky = new CelestialSky(scene, { stars, milkyway, constellations });
const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
envSky.material.uniforms = sky.sky.material.uniforms; sky.patchSky(envSky.material); // share
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null, lastEnvSun = new THREE.Vector3(9, 9, 9);
function updateEnv(sunDir, nightFactor) {
  if (sunDir.distanceTo(lastEnvSun) < 0.01) return;
  lastEnvSun.copy(sunDir);
  const old = envRT; envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture; if (old) old.dispose();
}

// ---------- lights ----------
const sunLight = new THREE.DirectionalLight(0xffffff, 3);
sunLight.castShadow = true; sunLight.shadow.mapSize.set(FAST ? 2048 : 4096, FAST ? 2048 : 4096);
const sc = sunLight.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 260;
sunLight.shadow.bias = -0.0002; sunLight.shadow.normalBias = 0.03; sunLight.shadow.radius = 3;
scene.add(sunLight, sunLight.target);
const moonLight = new THREE.DirectionalLight(0xbfd0ff, 0); scene.add(moonLight, moonLight.target);
const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x4b4637, 0); scene.add(hemi);
// interior downlights (plan coordinates)
// interior downlights from the electrical plan. Realtime uses a small pool of point lights moved to the fittings
// nearest the camera (cheap on tablets); every fitting still shows its glowing lens, and the path tracer lights them all.
const POOL = FAST ? 6 : 12;
const roomLights = Array.from({ length: POOL }, () => { const l = new THREE.PointLight(0xffd7a8, 0, 7, 2); l.visible = false; scene.add(l); return l; });
const dlWorld = DOWNLIGHTS.map(d => planToWorld(d.x, d.type === 'garage' ? H.ceil - 0.08 : H.ceil - 0.25, d.z));
let poolKey = '';
function assignPool() {
  const c = camera.position, order = dlWorld.map((p, i) => [p.distanceToSquared(c), i]).sort((a, b) => a[0] - b[0]).slice(0, POOL);
  const key = order.map(o => o[1]).join(','); if (key === poolKey) return; poolKey = key;
  order.forEach(([, i], k) => roomLights[k].position.copy(dlWorld[i]));
}
const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff6ea, emissive: new THREE.Color(0xfff1dd), emissiveIntensity: 0, roughness: 0.3 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4f3f0, roughness: 0.35, metalness: 0.2 });
const fixtureGroup = new THREE.Group(); scene.add(fixtureGroup);
{ // downlight trims and lenses, instanced
  const dl = DOWNLIGHTS.filter(d => d.type !== 'garage');
  const trimG = new THREE.CylinderGeometry(0.048, 0.05, 0.008, 28), lensG = new THREE.CylinderGeometry(0.034, 0.034, 0.004, 24);
  const ti = new THREE.InstancedMesh(trimG, trimMat, dl.length), li = new THREE.InstancedMesh(lensG, glowMat, dl.length);
  const m = new THREE.Matrix4();
  dl.forEach((d, i) => { const p = planToWorld(d.x, H.ceil - 0.004, d.z); m.makeTranslation(p.x, p.y, p.z); ti.setMatrixAt(i, m); m.makeTranslation(p.x, p.y - 0.004, p.z); li.setMatrixAt(i, m); });
  fixtureGroup.add(ti, li);
  // garage LED battens
  DOWNLIGHTS.filter(d => d.type === 'garage').forEach(d => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.08), glowMat); b.position.copy(planToWorld(d.x, H.ceil - 0.03, d.z)); b.quaternion.copy(house.quaternion); b.rotation.setFromRotationMatrix(PLAN); fixtureGroup.add(b); });
  // light switch plates (86 mm square, 1.1 m above the floor)
  const plateG = new THREE.BoxGeometry(0.086, 0.086, 0.009), rockG = new THREE.BoxGeometry(0.03, 0.05, 0.004);
  for (const sw of SWITCHES) {
    const [nx, nz] = sw.wallN, local = new THREE.Vector3(sw.x + nx * 0.006, sw.y, sw.z + nz * 0.006);
    const plate = new THREE.Mesh(plateG, trimMat); plate.position.copy(local);
    const rock = new THREE.Mesh(rockG, trimMat); rock.position.copy(local).add(new THREE.Vector3(nx * 0.006, 0, nz * 0.006));
    const grp = new THREE.Group(); grp.add(plate, rock); grp.children.forEach(c => c.lookAt(c.position.clone().add(new THREE.Vector3(nx, 0, nz))));
    grp.matrixAutoUpdate = false; grp.matrix.copy(PLAN); fixtureGroup.add(grp);
  }
  // extractor fans (square white grilles) from the fittings list
  for (const f of FITTINGS.filter(f => f.cat === 'Ventilation')) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 0.26), trimMat); g.position.set(f.x, H.ceil - 0.006, f.z); const w = new THREE.Group(); w.add(g); w.matrixAutoUpdate = false; w.matrix.copy(PLAN); fixtureGroup.add(w); }
}
fixtureGroup.updateMatrixWorld(true);
const wallLights = LANDSCAPE.wallLights.map(([x, z, nx, nz, y = 1.95]) => { const l = new THREE.PointLight(0xffd2a0, 0, 6, 2); l.position.copy(planToWorld(x + nx * 0.25, y - 0.2, z + nz * 0.25)); scene.add(l); return l; });

// ---------- photoreal mode: progressive path tracing (three-gpu-pathtracer) ----------
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
let pt = null, ptOn = false, ptScene = null, ptSun = null, ptMoon = null, ptPoint = [], ptMoveT = 0;
let ptNeedScene = true, ptNeedEnv = true, ptCamDirty = true, ptWasIdle = false;
function ptDirty(kind) {
  poke(kind === 'camera' ? 600 : 1200);
  if (!ptOn) return;
  ptMoveT = performance.now();
  if (kind === 'camera') ptCamDirty = true;
  if (kind === 'time') ptNeedEnv = true;
  if (kind === 'scene') { ptNeedScene = true; ptNeedEnv = true; }
}
const cubeRT = new THREE.WebGLCubeRenderTarget(isMobile ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: false });
const cubeCam = new THREE.CubeCamera(0.5, 90000, cubeRT);
function captureEnv() {
  cubeCam.position.copy(centre).setY(2.2);
  const hv = house.visible, pv = pathGroup.visible; house.visible = false; pathGroup.visible = false;
  sky.disc.value = 0; const bg = scene.background, env = scene.environment; scene.background = null; scene.environment = null;
  cubeCam.update(renderer, scene);
  sky.disc.value = 1; house.visible = hv; pathGroup.visible = pv; scene.background = bg; scene.environment = env;
}
function nearGroundPlane() { // merge the z18 imagery tiles into one textured plane for the path tracer
  if (!nearGround || !nearGround.children.length) return null;
  const bb = new THREE.Box3(); nearGround.children.forEach(m => { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox); });
  const S = isMobile ? 2048 : 4096, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const sx = S / (bb.max.x - bb.min.x), sz = S / (bb.max.z - bb.min.z);
  for (const m of nearGround.children) { const b = m.geometry.boundingBox, im = m.material.map.image; g.drawImage(im, (b.min.x - bb.min.x) * sx, (b.min.z - bb.min.z) * sz, (b.max.x - b.min.x) * sx + 1, (b.max.z - b.min.z) * sz + 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(bb.max.x - bb.min.x, bb.max.z - bb.min.z); geo.rotateX(-Math.PI / 2); geo.translate((bb.min.x + bb.max.x) / 2, -0.035, (bb.min.z + bb.max.z) / 2);
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
}
function buildPtScene() {
  ptScene = new THREE.Scene();
  house.updateMatrixWorld(true);
  house.traverse(o => {
    if (!o.isMesh || o.name === 'glass' || o.isInstancedMesh || o.userData.noPT) return;   // clear window glass is left out so sun and sky light reach rooms without caustic noise
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const m = new THREE.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); ptScene.add(m);
  });
  const ground = nearGroundPlane();
  if (ground) ptScene.add(ground);
  const g = new THREE.CircleGeometry(3000, 64); g.rotateX(-Math.PI / 2); g.translate(centre.x, -0.08, centre.z);
  ptScene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#7a7a5f', roughness: 1 })));
  ptSun = new THREE.DirectionalLight(); ptMoon = new THREE.DirectionalLight(); ptScene.add(ptSun, ptSun.target, ptMoon, ptMoon.target);
  ptPoint = [...dlWorld.map(p => ({ p, kind: 'room' })), ...wallLights.map(l => ({ p: l.position, kind: 'wall' }))].map(({ p, kind }) => { const c = new THREE.PointLight(kind === 'room' ? 0xffd7a8 : 0xffd2a0, 0, kind === 'room' ? 7 : 6, 2); c.position.copy(p); c.userData.kind = kind; ptScene.add(c); return c; });
  fixtureGroup.updateMatrixWorld(true);
  fixtureGroup.traverse(o => {
    if (!o.isMesh) return;
    const mats = [];
    if (o.isInstancedMesh) { const im = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); mats.push(o.matrixWorld.clone().multiply(im)); } } else mats.push(o.matrixWorld.clone());
    for (const mw of mats) { const m = new THREE.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(mw); ptScene.add(m); }
  });
  ptScene.background = cubeRT.texture; ptScene.environment = cubeRT.texture;
  ptScene.updateMatrixWorld(true);
}
function ptGlass(on) { // shower screens, kettle and bath water refract in the path tracer only
  for (const k of ['frosted', 'glassClear', 'water']) { const m = M[k]; m.transmission = on ? (k === 'water' ? 0.95 : 1) : 0; m.transparent = !on; m.opacity = on ? 1 : (k === 'frosted' ? 0.85 : 0.2); m.depthWrite = on; m.needsUpdate = true; }
}
function ptScale() { // keep the traced image near 0.7 MP so samples arrive quickly on phones and laptops
  const px = renderer.domElement.width * renderer.domElement.height, budget = isMobile ? 0.35e6 : 0.8e6;
  return Math.min(1, Math.sqrt(budget / px));
}
function syncPtLights() {
  ptSun.position.copy(sunLight.position); ptSun.target.position.copy(sunLight.target.position); ptSun.color.copy(sunLight.color); ptSun.intensity = sunLight.intensity;
  ptMoon.position.copy(moonLight.position); ptMoon.target.position.copy(moonLight.target.position); ptMoon.color.copy(moonLight.color); ptMoon.intensity = moonLight.intensity;
  ptPoint.forEach(c => { c.intensity = c.userData.kind === 'room' ? 4.6 * houseLit : 1.4 * houseLit; c.visible = houseLit > 0.001; });
  ptScene.environmentIntensity = scene.environmentIntensity; ptScene.backgroundIntensity = 1;
  ptScene.updateMatrixWorld(true);
}
function setPhotoreal(on) {
  ptOn = on; document.body.classList.toggle('ptmode', on);
  if (!on) ptGlass(false);
  if (on) {
    if (!pt) {
      pt = new WebGLPathTracer(renderer);
      pt.tiles.set(isMobile ? 2 : 1, isMobile ? 2 : 1);
      pt.renderScale = 1;
      pt.textureSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
      pt.bounces = isMobile ? 4 : 5; pt.transmissiveBounces = 4; pt.filterGlossyFactor = 0.5;
      pt.minSamples = 2; pt.renderDelay = 0; pt.fadeDuration = 300; pt.dynamicLowRes = false;
      pt.multipleImportanceSampling = true;
      // edge-aware denoise while samples are low, fading out as the image converges
      const dn = new DenoiseMaterial({ map: null, blending: THREE.NoBlending });
      const dnQuad = new FullScreenQuad(dn);
      const dnRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
      pt.renderToCanvasCallback = (target, r, quad) => {
        const ac = r.autoClear; r.autoClear = false;
        const n = pt.samples, src = quad.material.map;
        if (n < 400 && src && src.image) {
          // denoise at path-tracer resolution into a buffer, then let the normal quad upscale and tone-map it
          const w = src.image.width, h = src.image.height; if (dnRT.width !== w || dnRT.height !== h) dnRT.setSize(w, h);
          const k = Math.min(1, n / 400);
          dn.map = src; dn.opacity = 1; dn.sigma = THREE.MathUtils.lerp(3.0, 0.8, k); dn.threshold = THREE.MathUtils.lerp(0.12, 0.02, k); dn.kSigma = 1.5;
          const prev = r.getRenderTarget(); r.setRenderTarget(dnRT); dnQuad.render(r); r.setRenderTarget(prev);
          quad.material.map = dnRT.texture; quad.render(r); quad.material.map = src;
        } else quad.render(r);
        r.autoClear = ac;
      };
    }
    ptNeedScene = true; ptNeedEnv = true; ptCamDirty = true; ptMoveT = 0;
  }
}
/* Photo button removed */
function ptFrame() { // returns true if the path tracer drew this frame
  const idle = performance.now() - ptMoveT > 300 && !state.playing && !tween && !held.size;
  if (!idle) { ptWasIdle = false; $('#ptbadge').textContent = T('Photoreal · stop moving to render'); return false; }
  if (ptNeedScene) {
    $('#ptbadge').textContent = T('Photoreal · preparing the scene…');
    if (!ptWasIdle) { ptWasIdle = true; return false; }   // show the message for one frame first
    buildPtScene(); captureEnv(); syncPtLights(); ptGlass(true); pt.renderScale = ptScale(); pt.setScene(ptScene, camera); ptNeedScene = false; ptNeedEnv = false; ptCamDirty = false;
  }
  if (ptNeedEnv) { captureEnv(); syncPtLights(); pt._previousEnvironment = null; pt._previousBackground = null; pt.updateEnvironment(); pt.updateLights(); ptNeedEnv = false; ptCamDirty = true; }
  if (ptCamDirty) { pt.renderScale = ptScale(); camera.updateMatrixWorld(); pt.updateCamera(); ptCamDirty = false; }
  ptWasIdle = true;
  pt.renderSample();
  $('#ptbadge').textContent = `${T('Photoreal')} · ${Math.floor(pt.samples)} ${T('samples')}`;
  return true;
}

// ---------- base ground (under imagery) ----------
// Big flat disc only until the terrain arrives: left in place it sat a few cm from the distant
// terrain and z-fought along the horizon (flicker). With terrain on it shrinks to the street area.
const baseGround = (() => { const g = new THREE.CircleGeometry(1, 96); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#6d7458', roughness: 1 })); m.receiveShadow = true;
  m.position.set(centreXZ().x, -0.06, centreXZ().z); m.scale.setScalar(6000); scene.add(m); return m; })();
function sizeBaseGround() { const t = terrain && terrain.group.visible; baseGround.scale.setScalar(t ? 300 : 6000); }
function centreXZ() { return new THREE.Vector3(11.25, 0, 5.14).applyMatrix4(PLAN); }
// ---------- terrain (async) ----------
let terrain = null, nearGround = null;
const peaks = [
  { name: 'Remarkables · Single Cone', lat: -45.07148, lon: 168.80776, ele: 2319 },
  { name: 'Remarkables · Double Cone', lat: -45.06989, lon: 168.80559, ele: 2307 },
  { name: 'Cecil Peak', lat: -45.12161, lon: 168.63318, ele: 1978 },
  { name: 'Walter Peak', lat: -45.12826, lon: 168.56174, ele: 1800 },
  { name: 'Bayonet Peaks', lat: -45.15934, lon: 168.68814, ele: 1900, eleUnknown: true },
  { name: 'Deer Park Heights · Peninsula Hill', lat: -45.04061, lon: 168.7234, ele: 834 },
  { name: 'Coronet Peak', lat: -44.91589, lon: 168.73957, ele: 1651 },
  { name: 'Ben Lomond', lat: -45.00704, lon: 168.61556, ele: 1748 },
];
const peakLabels = new THREE.Group(); scene.add(peakLabels);
for (const p of peakPositions(peaks)) {
  const el = document.createElement('div'); el.className = 'label3d peak';
  el.innerHTML = `<b>${p.name}</b><span>${p.eleUnknown ? '' : p.ele.toLocaleString() + ' m · '}${(p.dist / 1000).toFixed(1)} km · ${p.brg.toFixed(0)}°</span>`;
  const o = new CSS2DObject(el); o.position.copy(p.pos); o.center.set(0.5, 1); peakLabels.add(o);
}
const roomLabels = new THREE.Group(); roomLabels.visible = false; scene.add(roomLabels);
for (const r of ROOMS) { const [x0, z0, x1, z1] = r.rects[0]; const el = document.createElement('div'); el.className = 'label3d room'; el.textContent = r.name; const o = new CSS2DObject(el); o.position.copy(planToWorld((x0 + x1) / 2, 1.2, (z0 + z1) / 2)); roomLabels.add(o); }

// ---------- sun path ----------
const pathGroup = new THREE.Group(); scene.add(pathGroup);
function buildSunPath(y, m, d) {
  pathGroup.clear();
  const pts = [], R = 46, c = planToWorld(11.25, 0, 5.14);
  for (let min = 0; min <= 1440; min += 5) {
    const s = sunAltAz(localToUTC(y, m, d, min / 60)); if (s.alt < -1) continue;
    pts.push(dirWorld(s.alt, s.az).multiplyScalar(R).add(c));
    if (min % 60 === 0) {
      const vis = s.alt > horizonAlt(s.az);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: vis ? 0xffd27a : 0x777777 }));
      dot.position.copy(pts[pts.length - 1]); pathGroup.add(dot);
      const el = document.createElement('div'); el.className = 'label3d'; el.style.fontSize = '10px'; el.textContent = String(min / 60).padStart(2, '0');
      const o = new CSS2DObject(el); o.position.copy(dot.position); pathGroup.add(o);
    }
  }
  if (pts.length > 1) pathGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.7 })));
}

// ---------- controls: orbit + first-person camera with on-screen controls ----------
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true; orbit.dampingFactor = 0.07; orbit.maxPolarAngle = Math.PI * 0.97; orbit.minDistance = 0.5; orbit.maxDistance = 3000;
const ORBIT_FOV = 50;
const cam = { on: false, yaw: 0, pitch: 0, lens: 14 };   // yaw: radians, world, 0 = looking -z (north)
const keys = {}, held = new Set();
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; keys[e.code] = true; });
addEventListener('keyup', e => keys[e.code] = false);
// full-frame lens -> vertical FOV. The 36 mm side of the frame maps to the longer screen side.
function lensFov(f, aspect) {
  const long = 2 * Math.atan(36 / (2 * f));
  return aspect >= 1 ? 2 * Math.atan(Math.tan(long / 2) / aspect) : long;
}
function applyFov() {
  camera.fov = THREE.MathUtils.radToDeg(cam.on ? lensFov(cam.lens, camera.aspect) : THREE.MathUtils.degToRad(ORBIT_FOV));
  camera.updateProjectionMatrix();
}
function camDir(v = new THREE.Vector3()) { return v.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)); }
function applyCam() { camera.lookAt(_tmpV.copy(camera.position).add(camDir())); }
const _tmpV = new THREE.Vector3();
function enterCam(pos, target) {
  cam.on = true; orbit.enabled = false; tween = null;
  if (pos) camera.position.copy(pos);
  const d = target ? target.clone().sub(camera.position) : camera.getWorldDirection(new THREE.Vector3());
  cam.yaw = Math.atan2(d.x, -d.z); cam.pitch = target ? Math.atan2(d.y, Math.hypot(d.x, d.z)) : 0;
  if (Math.abs(cam.pitch) < 0.12) cam.pitch = 0;   // keep verticals straight like an architectural photo
  document.body.classList.add('cammode'); $('#cam').classList.add('on');
  applyFov(); applyCam(); ptDirty('camera');
}
function exitCam() {
  cam.on = false; orbit.enabled = true;
  orbit.target.copy(camera.position).add(camDir().multiplyScalar(4));
  document.body.classList.remove('cammode'); $('#cam').classList.remove('on');
  applyFov(); ptDirty('camera');
}
$('#cam').onclick = () => cam.on ? exitCam() : enterCam(camera.position.y > 8 ? planToWorld(5.6, H.ffl + 1.45, 4.6) : null, camera.position.y > 8 ? planToWorld(10.8, H.ffl + 1.45, 0.8) : null);
$('#camexit').onclick = exitCam;
$('#lens').onchange = e => { cam.lens = +e.target.value; applyFov(); ptDirty('camera'); };
$('#level').onclick = () => { cam.pitch = 0; applyCam(); ptDirty('camera'); };
// hold-to-move pad (pointer events so it works with touch and mouse)
document.querySelectorAll('#campad [data-act], #vbtns [data-act]').forEach(b => {
  const on = e => { e.preventDefault(); held.add(b.dataset.act); b.classList.add('held'); b.setPointerCapture?.(e.pointerId); };
  const off = () => { held.delete(b.dataset.act); b.classList.remove('held'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', e => e.preventDefault());
});
// touch twin-stick (phones and tablets): a floating joystick wherever the left thumb lands, right thumb drags to look
const TOUCHCAM = IS_TOUCH_DEVICE || matchMedia('(pointer: coarse)').matches;
if (TOUCHCAM) document.body.classList.add('touchcam');
const joy = { id: null, ox: 0, oy: 0, fx: 0, fy: 0 }, looks = new Map();
{ const el = $('#joy'), knob = el.querySelector('.joy-knob'), R = 56, cv = renderer.domElement;
  const hideHint = () => $('#touchhint').classList.add('gone');
  cv.addEventListener('pointerdown', e => {
    if (!cam.on || e.pointerType !== 'touch') return;
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} hideHint();
    if (e.clientX < innerWidth * 0.5) {   // left half: joystick appears under the thumb (a new left touch always takes it over, so a lost release can't leave it stuck)
      Object.assign(joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, fx: 0, fy: 0 });
      el.style.left = e.clientX + 'px'; el.style.top = e.clientY + 'px'; knob.style.transform = ''; el.classList.add('on');
    } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  cv.addEventListener('pointermove', e => {
    if (!cam.on || e.pointerType !== 'touch') return;
    if (e.pointerId === joy.id) {
      let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy);
      if (d > R) { joy.ox += dx * (1 - R / d); joy.oy += dy * (1 - R / d); el.style.left = joy.ox + 'px'; el.style.top = joy.oy + 'px'; dx = e.clientX - joy.ox; dy = e.clientY - joy.oy; }   // base follows the thumb past the rim
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const dz = v => Math.abs(v) < 0.12 ? 0 : v;            // small dead zone
      joy.fx = dz(dx / R); joy.fy = dz(-dy / R); poke(400);
    } else if (looks.has(e.pointerId)) {
      const l = looks.get(e.pointerId), k = 0.0042 * (cam.lens / 14) ** -0.5;
      cam.yaw += (e.clientX - l.x) * k; cam.pitch = THREE.MathUtils.clamp(cam.pitch - (e.clientY - l.y) * k, -1.45, 1.45);   // inverted: drag left to turn left
      l.x = e.clientX; l.y = e.clientY; applyCam(); ptDirty('camera'); poke(400);
    }
  });
  const release = () => { joy.id = null; joy.fx = joy.fy = 0; el.classList.remove('on'); knob.style.transform = ''; };
  const end = e => { if (e.pointerId === joy.id) release(); looks.delete(e.pointerId); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) { cv.addEventListener(t, end); addEventListener(t, end, true); }   // window too, in case the release lands elsewhere
  // belt and braces for iOS: touch events report the fingers still down; if none is on the left half, let go of the stick
  const reconcile = e => { const ts = [...e.touches]; if (!ts.some(t => t.clientX < innerWidth * 0.5)) release(); if (!ts.length) looks.clear(); };
  for (const t of ['touchend', 'touchcancel']) addEventListener(t, reconcile, { capture: true, passive: true });
  for (const t of ['blur', 'pagehide']) addEventListener(t, () => { release(); looks.clear(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); looks.clear(); } });
}
// drag to look in camera mode
{ let drag = null;
  renderer.domElement.addEventListener('pointerdown', e => { if (!cam.on || (TOUCHCAM && e.pointerType === 'touch')) return; drag = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch }; renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener('pointermove', e => { if (!cam.on || !drag) return; const k = THREE.MathUtils.degToRad(camera.fov) / innerHeight;
    cam.yaw = drag.yaw - (e.clientX - drag.x) * k; cam.pitch = THREE.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * k, -1.45, 1.45); applyCam(); ptDirty('camera'); });
  renderer.domElement.addEventListener('pointerup', () => drag = null);
  renderer.domElement.addEventListener('wheel', e => { if (!cam.on) return; e.preventDefault(); const opts = [14, 18, 24, 35, 50]; let i = opts.indexOf(cam.lens); i = THREE.MathUtils.clamp(i + (e.deltaY < 0 ? 1 : -1), 0, opts.length - 1); cam.lens = opts[i]; $('#lens').value = cam.lens; applyFov(); ptDirty('camera'); }, { passive: false });
}
const invPlan = PLAN.clone().invert(); const wRay = new THREE.Ray();
function blocked(from, dirW, dist) { // ray test against walls, glass and furniture-free occluders, in plan frame
  const p = from.clone().applyMatrix4(invPlan), d = dirW.clone().transformDirection(invPlan);
  for (const dy of [-0.9, -0.35, 0.15]) {
    wRay.origin.set(p.x, Math.max(0.25, p.y + dy), p.z); wRay.direction.copy(d).normalize();
    const hit = bvhOwn.raycastFirst(wRay, THREE.DoubleSide);
    if (hit && hit.distance < dist + 0.25) return true;
  }
  return false;
}
function camStep(dt) {
  const a = act => held.has(act);
  const fwd = THREE.MathUtils.clamp((a('fwd') || keys.KeyW || keys.ArrowUp ? 1 : 0) - (a('back') || keys.KeyS || keys.ArrowDown ? 1 : 0) + joy.fy, -1, 1);
  const strafe = THREE.MathUtils.clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.fx, -1, 1);
  const rot = (a('right') || keys.ArrowRight ? 1 : 0) - (a('left') || keys.ArrowLeft ? 1 : 0);
  const up = (a('up') || keys.KeyE ? 1 : 0) - (a('down') || keys.KeyQ ? 1 : 0);
  const tilt = (a('tiltup') || keys.KeyR ? 1 : 0) - (a('tiltdown') || keys.KeyF ? 1 : 0);
  if (!fwd && !strafe && !rot && !up && !tilt) return false;
  const fast = keys.ShiftLeft || keys.ShiftRight ? 3 : 1;
  cam.yaw += rot * dt * THREE.MathUtils.degToRad(50);
  cam.pitch = THREE.MathUtils.clamp(cam.pitch + tilt * dt * THREE.MathUtils.degToRad(35), -1.45, 1.45);
  const f = new THREE.Vector3(Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)), r = new THREE.Vector3(Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
  const mv = f.multiplyScalar(fwd).add(r.multiplyScalar(strafe));
  const high = camera.position.y > 6;
  if (mv.lengthSq()) { const amt = Math.min(1, mv.length()); mv.normalize().multiplyScalar(amt * dt * 1.3 * fast * (high ? 6 : 1)); if (high || !blocked(camera.position, mv, mv.length())) camera.position.add(mv); }
  if (up) {
    const pp = camera.position.clone().applyMatrix4(invPlan), inside = insideHouse(pp.x, pp.z);
    const lo = inside ? H.ffl + 0.35 : 0.3, hi = inside ? H.ceil - 0.15 : 400;
    camera.position.y = THREE.MathUtils.clamp(camera.position.y + up * dt * 0.9 * fast * (camera.position.y > 6 ? 5 : 1), lo, hi);
  }
  applyCam(); return true;
}
function insideHouse(x, z) { return ROOMS.some(r => r.rects.some(([a, b, c, d]) => x >= a - 0.2 && x <= c + 0.2 && z >= b - 0.2 && z <= d + 0.2)); }

// ---------- views ----------
const EYE = H.ffl + 1.4;
const VIEWS = {
  'Overview': { p: [-20, 22, 32], t: [11, 0, 5], card: 'overview' },
  'Street': { p: [28.05, 1.6, 9.2], t: [21.0, 1.6, 3.6], cam: true, card: 'street' },   // standing 1 m back from the street end of the driveway
  'Garden': { p: [-4.4, 1.5, 11.3], t: [6, 1.5, 2.5], cam: true, card: 'outside' },
  'Living': { p: [0.7, EYE, 4.7], t: [8, EYE, 1.0], cam: true, card: 'living' },
  'Kitchen': { p: [9.25, 1.47, 4.6], t: [9.7, 1.3, 0.6], cam: true, card: 'kitchen' },
  'Dining': { p: [10.2, 1.47, 3.9], t: [0.2, 1.25, 2.6], cam: true, card: 'dining' },
  'Master': { p: [11.3, 1.4, 6.0], t: [8.14, 1.2, 8.58], cam: true, card: 'master' },
  'Bathroom': { p: [13.0, 1.4, 2.9], t: [13.7, 1.3, 0.14], cam: true, card: 'bath' },
  'Ensuite': { p: [15.3, 1.5, 6.0], t: [13.6, 1.35, 7.4], cam: true, card: 'ensuite' },
  'Bedroom 2': { p: [16.9, 1.47, 2.95], t: [16.2, 1.3, 0.14], cam: true, card: 'bed2' },
  'Bedroom 3': { p: [18.6, 1.35, 2.8], t: [22.35, 1.3, 1.3], cam: true, card: 'bed3' },
  'View': { p: [-16, 7.5, 18], world: true, card: 'view' },
};
function setView(name, instant) {
  const v = VIEWS[name]; if (!v) return;
  const p = planToWorld(...v.p);
  let t;
  if (v.world) { t = p.clone().add(new THREE.Vector3(Math.sin(95 * Math.PI / 180) * 100, 14, -Math.cos(95 * Math.PI / 180) * 100)); }
  else t = planToWorld(...v.t);
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.name === name));
  if (v.card) showRoom(v.card);
  if (v.cam) { enterCam(p, t); followLock = true; return; }
  if (cam.on) exitCam();
  tween = { p0: camera.position.clone(), t0: orbit.target.clone(), p1: p, t1: t, k: instant ? 1 : 0 };
  ptDirty('camera');
}
let tween = null;
for (const name of Object.keys(VIEWS)) { const b = document.createElement('button'); b.dataset.name = name; b.textContent = T(name); b.onclick = () => setView(name); $('#views').appendChild(b); }

// ---------- time state ----------
let dayTimer = null, selRoom = 'living', lastDay = null;
const state = { y: 2027, m: 6, d: 21, min: 12 * 60, playing: false, speed: 10 };
function nzNow() { const now = new Date(); const off = tzOffsetMinutes(now); const t = new Date(now.getTime() + off * 60e3); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), min: t.getUTCHours() * 60 + t.getUTCMinutes() }; }
Object.assign(state, nzNow());
const pad = n => String(n).padStart(2, '0');
function dateStr() { return `${state.y}-${pad(state.m)}-${pad(state.d)}`; }
function doyOf(y, m, d) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5); }
function fmt12(min) { const h = Math.floor(min / 60) % 24, m = Math.floor(min % 60); if (LANG === 'ja') return `${h}:${String(m).padStart(2, '0')}`; return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; }
function seasonOf(m) { return [12, 1, 2].includes(m) ? 'Summer' : [3, 4, 5].includes(m) ? 'Autumn' : [6, 7, 8].includes(m) ? 'Winter' : 'Spring'; }
function syncInputs() {
  $('#date').value = dateStr(); $('#doy').value = Math.min(364, doyOf(state.y, state.m, state.d)); $('#time').value = Math.round(state.min);
  const dd = new Date(Date.UTC(state.y, state.m - 1, state.d));
  $('#t-season').textContent = `${T(seasonOf(state.m))} · ${dd.toLocaleDateString(LANG === 'ja' ? 'ja-JP' : 'en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  document.querySelectorAll('.seasons button').forEach(b => b.classList.toggle('on', (b.dataset.s ||= b.textContent) === seasonOf(state.m)));
}
$('#time').oninput = e => { state.min = +e.target.value; };
$('#date').onchange = e => { const [y, m, d] = e.target.value.split('-').map(Number); if (y) { Object.assign(state, { y, m, d }); dayChanged(); } };
$('#doy').oninput = e => { const t = new Date(Date.UTC(state.y, 0, 1 + +e.target.value)); state.m = t.getUTCMonth() + 1; state.d = t.getUTCDate(); $('#date').value = dateStr(); dayChanged(true); };
$('#play').onclick = () => { state.playing = !state.playing; $('#play').textContent = state.playing ? '❚❚' : '▶'; };
$('#speed').onchange = e => state.speed = +e.target.value;
document.querySelectorAll('.presets button[data-d]').forEach(b => b.onclick = () => { const [m, d] = b.dataset.d.split('-').map(Number); Object.assign(state, { m, d }); syncInputs(); dayChanged(); });
$('#now').onclick = () => { Object.assign(state, nzNow()); syncInputs(); dayChanged(); };
let expBias = 0; $('#exposure').oninput = e => expBias = +e.target.value;

// toggles
const tog = (id, fn) => { const el = $(id); el.onchange = () => fn(el.checked); fn(el.checked); };
tog('#t-neigh', on => { if (neighbours) neighbours.visible = on; dayChanged(); ptDirty('scene'); });
tog('#t-terrain', on => { if (terrain) terrain.group.visible = on; if (nearGround) nearGround.visible = on; sizeBaseGround(); });
tog('#t-peaks', on => peakLabels.visible = on);
tog('#t-rooms', on => roomLabels.visible = on);
tog('#t-path', on => pathGroup.visible = on);
tog('#t-const', on => sky.setConstellations(on));
let lightsOn = true; tog('#t-lights', on => { lightsOn = on; ptDirty('time'); });
$('#info-min').onclick = () => { $('#info').classList.add('min'); $('#info-open').classList.remove('on'); poke(); };
$('#info-open').onclick = () => { const open = $('#info').classList.toggle('min'); $('#info-open').classList.toggle('on', !open); poke(); };
document.querySelectorAll('.tabs [data-tab]').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tabbody').forEach(t => t.hidden = t.id !== 'tab-' + b.dataset.tab);
});
$('#quality').value = QUALITY; $('#quality').onchange = e => { localStorage.setItem('quality', e.target.value); location.reload(); };

// ---------- day analysis ----------

function fmtH(h) { if (h < 0.05) return '–'; const hh = Math.floor(h + 1e-6), mm = Math.round((h - hh) * 60); return mm === 60 ? `${hh + 1}h` : `${hh}h ${pad(mm)}`; }
function fmtClock(min) { return `${pad(Math.floor(min / 60))}:${pad(Math.round(min % 60))}`; }
function dayChanged(debounced) {
  poke(1500); syncInputs();
  buildSunPath(state.y, state.m, state.d);
  clearTimeout(dayTimer);
  dayTimer = setTimeout(runDay, debounced ? 250 : 0);
}
function runDay() {
  const neigh = $('#t-neigh').checked;
  const r = analyseDay(neigh ? bvhAll : bvhOwn, spaces, state.y, state.m, state.d, { stepMin: 6 });
  lastDay = r;
  const vis = r.times.filter(t => t.visible);
  $('#r-rise').textContent = vis.length ? fmtClock(vis[0].min) : (LANG === 'ja' ? '直射日光なし' : 'no direct sun');
  $('#r-set').textContent = vis.length ? fmtClock(vis[vis.length - 1].min + r.stepMin) : '–';
  $('#r-day').textContent = `${fmtH(r.sunUpTerrain)} (${T('flat horizon')} ${fmtH(r.sunUpFlat)})`;
  const dd = new Date(Date.UTC(state.y, state.m - 1, state.d));
  $('#st-date').textContent = dd.toLocaleDateString(LANG === 'ja' ? 'ja-JP' : 'en-NZ', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const tb = $('#st-table tbody'); tb.innerHTML = '';
  const maxH = Math.max(1, ...r.spaces.map(s => s.any));
  r.spaces.forEach(s => {
    const tr = document.createElement('tr'); if (s.id === selRoom) tr.className = 'sel';
    tr.innerHTML = `<td>${T(s.name)}</td><td><span class="bar" style="width:${(s.any / maxH * 46).toFixed(0)}px"></span>${fmtH(s.any)}</td><td>${fmtH(s.mean)}</td>`;
    tr.onclick = () => { selRoom = s.id; $('#st-room').value = s.id; runDayTable(); drawYear(); };
    tb.appendChild(tr);
  });
  drawYear();
}
function runDayTable() { document.querySelectorAll('#st-table tbody tr').forEach((tr, i) => tr.classList.toggle('sel', lastDay.spaces[i].id === selRoom)); }
const roomSel = $('#st-room');
sunYear.spaces.forEach(s => { const o = document.createElement('option'); o.value = s.id; o.dataset.en = s.name; o.textContent = T(s.name); roomSel.appendChild(o); });
roomSel.onchange = () => { selRoom = roomSel.value; runDayTable(); drawYear(); };
function drawYear() {
  const svg = $('#st-chart'), W = 320, Hh = 150, L = 26, B = 18, T = 8, R = 6;
  const i = sunYear.spaces.findIndex(s => s.id === selRoom);
  const set = $('#t-neigh').checked ? sunYear.all : sunYear.own;
  const doys = sunYear.dates.map(s => { const [y, m, d] = s.split('-').map(Number); return doyOf(y, m, d); });
  const ymax = 16;
  const X = d => L + d / 365 * (W - L - R), Y = h => T + (1 - h / ymax) * (Hh - T - B);
  const line = (vals, col, w = 1.6, dash = '') => `<polyline fill="none" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${vals.map((v, k) => `${X(doys[k]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`;
  let g = '';
  for (let h = 0; h <= ymax; h += 4) g += `<line x1="${L}" x2="${W - R}" y1="${Y(h)}" y2="${Y(h)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 4}" y="${Y(h) + 3}" fill="rgba(255,255,255,.45)" font-size="9" text-anchor="end">${h}h</text>`;
  'JFMAMJJASOND'.split('').forEach((c, k) => { const d = doyOf(2027, k + 1, 15); g += `<text x="${X(d)}" y="${Hh - 5}" fill="rgba(255,255,255,.45)" font-size="9" text-anchor="middle">${c}</text>`; });
  g += line(sunYear.sunUpTerrain, 'rgba(255,255,255,.4)', 1.2, '3 3');
  g += line(set.map(r => r[i][0]), '#e9c88a', 2);
  g += line(set.map(r => r[i][1]), '#8fb6e8', 2);
  const cd = doyOf(state.y, state.m, state.d); g += `<line x1="${X(cd)}" x2="${X(cd)}" y1="${T}" y2="${Hh - B}" stroke="rgba(255,255,255,.5)"/>`;
  svg.innerHTML = g;
}

// ---------- per-frame sun & lighting ----------
const _d = new THREE.Vector3(), _c = new THREE.Color();
function sunColour(alt) { // warm near the horizon
  const t = THREE.MathUtils.clamp(alt / 25, 0, 1);
  return _c.setRGB(1, THREE.MathUtils.lerp(0.62, 0.97, t), THREE.MathUtils.lerp(0.38, 0.92, t));
}
const centre = planToWorld(11.25, 0, 5.14);
let lastLit = -1, lastSunKey = '', houseLit = 0;
function updateSun() {
  const date = localToUTC(state.y, state.m, state.d, state.min / 60);
  const s = sunAltAz(date);
  dirWorld(s.alt, s.az, _d);
  const hz = horizonAlt(s.az);
  const above = THREE.MathUtils.smoothstep(s.alt - hz, -0.4, 0.8); // terrain occlusion of the sun disc
  const day = THREE.MathUtils.smoothstep(s.alt, -6, 6);
  sunLight.position.copy(centre).addScaledVector(_d, 150); sunLight.target.position.copy(centre);
  sunLight.intensity = 3.4 * above * THREE.MathUtils.smoothstep(s.alt, -0.5, 4);
  sunLight.color.copy(sunColour(s.alt));
  sky.update(date, s, _d, camera, PR);
  const key = `${state.y}-${state.m}-${state.d}-${Math.round(state.min)}`; if (key !== lastSunKey) { lastSunKey = key; ptDirty('time'); }
  updateEnv(_d, sky.night);
  // moonlight
  const mf = sky.moonFrac || 0;
  moonLight.position.copy(centre).addScaledVector(sky.moonDir || _d, 150); moonLight.target.position.copy(centre);
  moonLight.intensity = sky.moonAlt > 0 ? 0.06 * mf * sky.night : 0;
  hemi.intensity = 0.09 + 0.06 * mf * sky.night;   // night sky fill so outside isn't black against lit windows
  // house lights after dusk
  const lit = lightsOn ? THREE.MathUtils.smoothstep(-s.alt, -2, 4) : 0;
  houseLit = lit; if (lit > 0.001) assignPool();
  roomLights.forEach(l => { l.intensity = 4.6 * lit; l.visible = lit > 0.001; }); glowMat.emissiveIntensity = 1.5 * lit;   // softer interior lights at night
  wallLights.forEach(l => { l.intensity = 1.4 * lit; l.visible = lit > 0.001; });
  M.led.emissiveIntensity = lightsOn ? 0.5 + 1.4 * lit : 0; M.outLight.emissiveIntensity = 2.4 * lit; M.lampShade.emissiveIntensity = 0.35 * lit;
  if (lit !== lastLit) { lastLit = lit; ptDirty('time'); }
  // exposure: brighter at night so the house lights read like a photograph
  const indoor = insideHouse(...(() => { const p = camera.position.clone().applyMatrix4(invPlan); return [p.x, p.z]; })()) && camera.position.y < 4;
  scene.environmentIntensity = THREE.MathUtils.lerp(0.06, 1.0, day) * (indoor && !ptOn ? 0.3 : 1);
  // indoors the sky environment has no walls to bounce off, so a soft warm fill stands in for daylight bouncing round the room
  if (indoor && !ptOn) { hemi.color.set(0xfff3e6); hemi.groundColor.set(0xcfc8bd); hemi.intensity = 1.15 * day + hemi.intensity * (1 - day); }
  else { hemi.color.set(0xbfd4ff); hemi.groundColor.set(0x4b4637); }
  let ev = THREE.MathUtils.lerp(2.2, -0.15, day) + (indoor ? THREE.MathUtils.lerp(0.3, 0.1, day) : 0) + (ptOn && indoor ? THREE.MathUtils.lerp(0.4, 1.6, day) : 0);
  peakLabels.visible = $('#t-peaks').checked && !indoor;
  pathGroup.visible = $('#t-path').checked && !indoor && !cam.on;
  renderer.toneMappingExposure = Math.pow(2, ev + expBias) * 0.85;
  // readouts
  const off = tzOffsetMinutes(date) / 60;
  $('#r-time').textContent = `${fmtClock(state.min)} ${off === 13 ? 'NZDT' : 'NZST'}`;
  $('#t-label').textContent = fmt12(state.min);
  $('#r-alt').textContent = `${s.alt.toFixed(1)}°`;
  $('#r-az').textContent = `${s.az.toFixed(0)}° ${['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(s.az / 22.5) % 16]}`;
  $('#r-state').textContent = T(s.alt < -0.8 ? (s.alt < -18 ? 'Night' : 'Twilight') : (s.alt < hz ? 'Behind the mountains' : 'Direct sun'));
  const mi = moonInfo(date);
  $('#r-moon').textContent = `${Math.round(mi.frac * 100)}% ${T('lit')} · ${T(mi.alt > 0 ? 'up' : 'set')}`;
}


// ---------- room card: what a guest or buyer wants to know about the space in view ----------
const ROOM_TEXT = {
  overview: ['38 Shepherd Road, Jacks Point', 'Three-bedroom home in Jacks Point, Queenstown, with views to the Remarkables. Choose a room above, press Walk to move around, or change the time of day and season below.'],
  outside: ['Back garden', 'Sunny back garden facing north-northeast: artificial turf, a timber deck off the living room and master bedroom, and a gravel courtyard with built-in sleeper seating.'],
  street: ['Street view', 'Double garage, cedar and black corrugate street front, and a covered entry.'],
  living: ['Living', 'Open-plan living with polished concrete floors, underfloor heating and a 5.5 m double slider onto the deck.'],
  dining: ['Dining', 'Rustic timber dining table with two benches, beside the sliders to the deck.'],
  kitchen: ['Kitchen', 'Matte black kitchen with black stone benchtops and a long island.'],
  master: ['Master bedroom', 'King bed, walk-in robe and ensuite, with sliders on two sides to the deck.'],
  ensuite: ['Ensuite', 'Black hexagon tiles floor to ceiling, a walk-in shower, floating oak vanity and round LED mirror.'],
  wir: ['Walk-in robe', 'Hanging and shelving off the master bedroom.'],
  bath: ['Bathroom', 'Terrazzo bathroom with a freestanding bath under a mountain-view window, a walk-in shower and a floating oak vanity.'],
  bed2: ['Bedroom 2', 'Queen bed under a high window framing the Remarkables, with an open plywood wardrobe.'],
  bed3: ['Bedroom 3', 'Two single beds, a high window over the beds and three tall windows to the garden.'],
  hall: ['Hall', 'Hall to the bedrooms, bathroom and laundry.'], laundry: ['Laundry', 'Laundry with tub.'], garage: ['Garage', 'Double garage with internal access.'],
  view: ['The view', 'The Remarkables rise 4.6 km to the east, with Cecil Peak and Walter Peak across the lake to the southwest.'],
};
const HIGHLIGHT_CATS = new Set(['Appliance', 'Plumbing', 'Furniture', 'Finish']);
const markGroup = new THREE.Group(); markGroup.visible = false; scene.add(markGroup);
let cardRoom = '', followLock = false;
function roomAt(x, z) { for (const r of ROOMS) for (const [a, b, c, d] of r.rects) if (x >= a && x <= c && z >= b && z <= d) return r.id; return null; }
function showRoom(id) {
  if (id === cardRoom) return; cardRoom = id;
  const [title, text] = ROOM_TEXT[id] || ROOM_TEXT.overview;
  $('#rc-title').textContent = T(title); $('#rc-text').textContent = T(text);
  const items = FITTINGS.filter(f => f.room === id && HIGHLIGHT_CATS.has(f.cat) && !f.hide);
  $('#rc-list').innerHTML = items.map(f => `<li>${T(f.guest || f.model)}</li>`).join('');
  markGroup.clear();
  items.forEach(f => { const m = document.createElement('div'); m.className = 'mk'; m.title = f.name; const o = new CSS2DObject(m); o.position.copy(planToWorld(f.x, f.y, f.z)); markGroup.add(o); });
  poke();
}
$('#rc-min').onclick = () => { $('#roomcard').classList.toggle('min'); $('#rc-min').textContent = $('#roomcard').classList.contains('min') ? '+' : '–'; };
$('#t-marks').onchange = e => { markGroup.visible = e.target.checked; poke(); };
function guideFollowCamera() {
  if (!cam.on || followLock) return;
  const p = camera.position.clone().applyMatrix4(invPlan), r = roomAt(p.x, p.z);
  showRoom(r || (p.y > 0 ? 'outside' : 'overview'));
}
showRoom('overview');
// ---------- language toggle (EN / 日本語) ----------
{ const b = document.createElement('button'); b.id = 'langbtn'; b.setAttribute('data-noi18n', '');
  const label = () => { b.textContent = LANG === 'ja' ? 'EN' : '日本語'; b.title = LANG === 'ja' ? 'English' : '日本語で表示'; };
  b.onclick = () => setLang(LANG === 'ja' ? 'en' : 'ja'); label(); $('#top .brand').appendChild(b);
  onLang(() => {
    label();
    document.querySelectorAll('#views button').forEach(v => v.textContent = T(v.dataset.name));
    document.querySelectorAll('#st-room option').forEach(o => o.textContent = T(o.dataset.en));
    const r = cardRoom; cardRoom = ''; showRoom(r || 'overview');
    syncInputs(); if (typeof runDay === 'function') runDay(); poke();
  });
  document.querySelectorAll('.seasons button').forEach(x => x.dataset.s = x.textContent);
  applyLang(); }

// ---------- loop ----------
function layoutPad() { const tb = $('#timebar').getBoundingClientRect(); $('#campad').style.bottom = (innerHeight - tb.top + 10) + 'px'; document.documentElement.style.setProperty('--tbh', (innerHeight - tb.top + 10) + 'px'); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; applyFov(); renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight); layoutPad(); ptDirty('camera'); });
layoutPad();
orbit.addEventListener('change', () => ptDirty('camera'));
const clock = new THREE.Timer(); clock.connect?.(document);
const compassRing = $('#compass .ring');
let emaMs = 16, lastT = performance.now(), adaptT = 0, slow = 0;
function frame() {
  requestAnimationFrame(frame);
  clock.update(); const dt = Math.min(clock.getDelta(), 0.1);
  const now = performance.now();
  const active = now < dirtyUntil || state.playing || tween || held.size || joy.id !== null || ptOn || cam.on && (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown || keys.KeyQ || keys.KeyE || keys.KeyR || keys.KeyF);
  if (!active) { lastT = now; return; }
  // adapt resolution to hold a smooth frame rate (tablets drop resolution instead of frames)
  const ms = now - lastT; lastT = now; if (ms < 200) emaMs = emaMs * 0.9 + ms * 0.1;
  if (!ptOn && now - adaptT > 900) { adaptT = now;
    if (emaMs > 26 && PR > PR_MIN) { PR = Math.max(PR_MIN, PR * 0.85); renderer.setPixelRatio(PR); }
    else if (emaMs < 17 && PR < PR_MAX) { PR = Math.min(PR_MAX, PR * 1.08); renderer.setPixelRatio(PR); } }
  if (state.playing) { state.min += state.speed * dt; if (state.min >= 1440) { state.min -= 1440; } $('#time').value = Math.round(state.min); }
  if (tween) { tween.k = Math.min(1, tween.k + dt / 1.4); const e = tween.k < 1 ? 1 - Math.pow(1 - tween.k, 3) : 1; camera.position.lerpVectors(tween.p0, tween.p1, e); orbit.target.lerpVectors(tween.t0, tween.t1, e); if (tween.k >= 1) tween = null; }
  if (cam.on) { if (camStep(dt)) { ptDirty('camera'); poke(300); followLock = false; } guideFollowCamera(); }
  else { if (orbit.update()) poke(300); if (camera.position.y < 0.4) camera.position.y = 0.4; }
  if (updateDoors(dt) | updateBlinds(dt)) { poke(250); if (ptOn) ptDirty('scene'); }
  if (cam.on) { const p = camera.position.clone().applyMatrix4(invPlan); $('#camread').textContent = `${cam.lens} mm · eye ${(camera.position.y - (insideHouse(p.x, p.z) ? H.ffl : 0)).toFixed(2)} m · ${((THREE.MathUtils.radToDeg(cam.yaw) % 360) + 360) % 360 | 0}°`; }
  updateSun();
  const f = camera.getWorldDirection(_d);
  compassRing.style.transform = `rotate(${-Math.atan2(f.x, -f.z)}rad)`;
  const drewPT = ptOn && ptFrame();
  if (!drewPT) { if (composer) { if (composer._pr !== PR) { composer.setPixelRatio(PR); composer._pr = PR; } composer.render(); } else renderer.render(scene, camera); }
  labels.render(scene, camera);
}

syncInputs(); setView('Overview', true); dayChanged();
loadMsg('Loading mountains and imagery…', 0.3);
requestAnimationFrame(frame);
setTimeout(() => $('#loader').classList.add('hide'), 400);
window.addEventListener('resize', () => poke(1200));
buildNearGround(scene, renderer, FAST ? { z: 17, halfM: 220 } : undefined).then(g => { nearGround = g; poke(1500); nearGround.visible = $('#t-terrain').checked; });
buildTerrain(scene, { renderer, radiusKm: FAST ? 16 : 22, onProgress: p => poke(500) }).then(t => { terrain = t; terrain.group.visible = $('#t-terrain').checked; sizeBaseGround(); poke(1500); }).catch(e => console.warn('terrain unavailable', e));
function angleCode() { const w = camera.position, d = new THREE.Vector3(); camera.getWorldDirection(d);
  const P = worldToPlan(w), T = worldToPlan(w.clone().addScaledVector(d, 3)); const r = v => v.map(n => +n.toFixed(2));
  return JSON.stringify({ p: r(P), t: r(T) }); }
$('#copyangle').onclick = async () => { const c = angleCode(), b = $('#copyangle');
  try { await navigator.clipboard.writeText(c); b.textContent = '✓'; } catch { prompt('Angle', c); } setTimeout(() => b.textContent = '⧉', 1500); };
addEventListener('keydown', e => { if (e.key === 'C' && e.shiftKey && cam.on) { navigator.clipboard?.writeText(angleCode()); console.log('angle', angleCode()); } });
window.__app = { angle: angleCode, goPlan: (p, t) => { enterCam(planToWorld(...p), planToWorld(...t)); poke(1500); }, sky, scene, camera, state, setView, renderer, sunYear, runDay, orbit, cam, enterCam, setPhotoreal, get pt() { return pt; }, M,
  look(az, alt) { const r = 30, d = new THREE.Vector3(Math.cos(alt * Math.PI / 180) * Math.sin(az * Math.PI / 180), Math.sin(alt * Math.PI / 180), -Math.cos(alt * Math.PI / 180) * Math.cos(az * Math.PI / 180)); tween = null; orbit.target.copy(camera.position).addScaledVector(d, r); orbit.update(); } };

// collapse the time and season controls (keeps Walk, Photo and Sun)
{ const tb = $('#timebar'), b = document.createElement('button'); b.id = 'tb-toggle'; b.className = 'ic'; b.title = 'Show or hide the time of day and season';
  const set = min => { tb.classList.toggle('tb-min', min); b.textContent = min ? '🕒' : '⌄'; try { localStorage.setItem('tbmin', min ? '1' : '0'); } catch {} requestAnimationFrame(() => layoutPad()); poke(300); };
  tb.prepend(b); b.onclick = () => set(!tb.classList.contains('tb-min'));
  let saved = null; try { saved = localStorage.getItem('tbmin'); } catch {}
  set(saved === null ? (innerWidth < 700 || innerHeight < 500) : saved === '1'); }
// small screens: the room card starts folded to its title so the house stays in view
if (innerWidth < 700 || innerHeight < 500) { $('#roomcard').classList.add('min'); $('#rc-min').textContent = '+'; }

// ambient occlusion (desktop tiers): contact shadows in corners, under furniture, between boards and slats
var composer = null;
aoReady.then(() => { if (bakedAO) { composer = null; poke(500); } });   // baked shading replaces the per-frame AO pass
if (!FAST) {
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 }); ao.blendIntensity = 0.9;
  composer.addPass(ao); composer.addPass(new OutputPass()); composer._pr = -1; window.__ao = ao;
}
