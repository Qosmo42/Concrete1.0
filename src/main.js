import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createAlpineSky } from './engine/sky.js';
import { createWorld, MAPS } from './engine/world.js';
import { CAR_SPECS, PAINT_SWATCHES, PAINT_FINISHES, createCar } from './engine/cars.js';
import { PASSENGER_STYLES } from './engine/props.js';
import { createWeatherAndParticles } from './engine/weather.js';
import { createVehiclePhysics, createAIRival } from './engine/physics.js';
import { createAudioEngine } from './engine/audio.js';
import { createHUD } from './engine/hud.js';

// ═══════════════════════ RENDERER & SCENE ═══════════════════════
const canvas = document.getElementById('webgl-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // huge FPS boost on low-end / integrated GPUs!
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

let scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 1200);

const composer = new EffectComposer(renderer);
let renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.28,
  0.46,
  1.02
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ═══════════════════════ GRAPHICS PRESETS (Low-End PC Friendly!) ═══════════════════════
const QUALITY_PRESETS = {
  potato: { label: 'Ultra Low', dpr: 0.62, bloom: false, shadows: false, shadowSize: 512, refl: false, reflEvery: 0, rainMult: 0.0, traffic: 2 },
  low:    { label: 'Low',       dpr: 0.80, bloom: false, shadows: false, shadowSize: 512, refl: false, reflEvery: 0, rainMult: 0.4, traffic: 3 },
  medium: { label: 'Medium',    dpr: 1.0,  bloom: true,  shadows: true,  shadowSize: 1024, refl: true, reflEvery: 2, rainMult: 0.72, traffic: 4 },
  high:   { label: 'High',      dpr: Math.min(window.devicePixelRatio || 1, 1.4), bloom: true, shadows: true, shadowSize: 2048, refl: true, reflEvery: 1, rainMult: 1.0, traffic: 6 }
};

let savedQuality = 'low'; // Default to smooth Low preset for every PC!
try {
  const stored = localStorage.getItem('strada_quality');
  if (stored && QUALITY_PRESETS[stored]) {
    savedQuality = stored;
  }
} catch {}

// ═══════════════════════ STATE & SETTINGS ═══════════════════════
const settings = {
  rainIntensity: 0.72,
  reflections: QUALITY_PRESETS[savedQuality].refl,
  units: 'mph',
  quality: savedQuality
};

function applyQualityPreset(q, rebuildIfNeeded = false) {
  if (!QUALITY_PRESETS[q]) q = 'medium';
  settings.quality = q;
  const p = QUALITY_PRESETS[q];
  settings.reflections = p.refl;
  try { localStorage.setItem('strada_quality', q); } catch {}

  renderer.setPixelRatio(p.dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = p.shadows;
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.enabled = p.bloom;
  bloomPass.setSize(window.innerWidth, window.innerHeight);

  if (sunLight) {
    sunLight.castShadow = p.shadows;
    if (sunLight.shadow.mapSize.x !== p.shadowSize) {
      sunLight.shadow.mapSize.set(p.shadowSize, p.shadowSize);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
  }
  if (world) world.setQuality(q);
  // Hide excess traffic cars on low-end presets
  trafficCars.forEach((tc, i) => { tc.car.root.visible = i < p.traffic; });

  document.querySelectorAll('.gfx-pill').forEach((el) => {
    el.classList.toggle('active', el.dataset.q === q);
  });

  if (rebuildIfNeeded && world) {
    buildSceneForMap(currentMapId);
  }
}

let currentMapId = 'bosco'; // 'bosco' | 'tokyo'
let appPhase = 'title';
let gameMode = 'tour';
let cameraMode = 'chase';
let selectedCarIdx = 0;
let selectedPassenger = 'elena'; // Co-driver default ON so user sees her immediately!

const carCustom = CAR_SPECS.map((sp) => ({
  color: sp.defaultColor,
  finish: sp.defaultFinish,
  stripes: sp.defaultStripes
}));

let bestSectors = {};
try { bestSectors = JSON.parse(localStorage.getItem('strada_best_sectors') || '{}'); } catch {}
let sectorTimes = {};
let sectorStartTime = 0;
let lapStartTime = 0;
let totalDistanceM = 0;
let lastTrackDist = 0;
let nextMilestoneM = 20; // First milestone at 20m, then 50m, then every 100m!
let hitShake = 0;
let glanceYaw = 0;       // Q/E quick glance!
let cockpitLookYaw = 0;  // Free mouse-drag interior look left/right
let cockpitLookPitch = 0; // Free mouse-drag interior look up/down
let manualGears = false;

const audio = createAudioEngine();
const hud = createHUD();

// Active scene references (rebuilt seamlessly when switching Bosco Verde ⇄ Tokyo Japan!)
let sunLight = null;
let sky = null;
let world = null;
let weather = null;
let cubeRT = null;
let cubeCam = null;
let playerCar = null;
let physics = null;
let aiRivals = [];
let trafficCars = [];
let cubeUpdateTimer = 0;

function buildSceneForMap(mapId) {
  currentMapId = mapId;
  const isTokyo = mapId === 'tokyo';
  const mapDef = MAPS[mapId] || MAPS.bosco;

  if (world) world.dispose();
  if (cubeRT) cubeRT.dispose();

  scene = new THREE.Scene();
  scene.background = new THREE.Color(mapDef.fogColor);
  scene.fog = new THREE.FogExp2(mapDef.fogColor, mapDef.fogDensity);
  renderPass.scene = scene;

  // Map-tailored lighting
  const hemi = new THREE.HemisphereLight(
    isTokyo ? 0x6c7ac2 : 0xbcc8c4,
    isTokyo ? 0x161426 : 0x263226,
    isTokyo ? 0.95 : 1.38
  );
  scene.add(hemi);

  sunLight = new THREE.DirectionalLight(isTokyo ? 0x8cb4ff : 0xffdfb0, isTokyo ? 1.15 : 2.15);
  sunLight.position.set(42, 48, -68);
  const qp = QUALITY_PRESETS[settings.quality];
  sunLight.castShadow = qp.shadows;
  sunLight.shadow.mapSize.set(qp.shadowSize, qp.shadowSize);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 210;
  sunLight.shadow.camera.left = -52;
  sunLight.shadow.camera.right = 52;
  sunLight.shadow.camera.top = 52;
  sunLight.shadow.camera.bottom = -52;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fill = new THREE.DirectionalLight(isTokyo ? 0xff4fa0 : 0x88a8b2, isTokyo ? 0.72 : 0.65);
  fill.position.set(-40, 28, 35);
  scene.add(fill);

  sky = createAlpineSky(scene, renderer, mapId);
  world = createWorld(scene, renderer, settings.quality, mapId);
  weather = createWeatherAndParticles(scene);

  cubeRT = new THREE.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    type: THREE.UnsignedByteType
  });
  cubeCam = new THREE.CubeCamera(0.8, 300, cubeRT);
  scene.add(cubeCam);

  // Player car + passenger (ONLY player car gets dynamic headlights/tail lights!)
  playerCar = createCar(CAR_SPECS[selectedCarIdx], { ...carCustom[selectedCarIdx], passenger: selectedPassenger, enableLights: true });
  playerCar.paintMat.envMap = cubeRT.texture;
  scene.add(playerCar.root);

  physics = createVehiclePhysics(world, CAR_SPECS[selectedCarIdx]);
  physics.setManualMode(manualGears);
  audio.setProfile(CAR_SPECS[selectedCarIdx].engineProfile);
  playerCar.root.position.copy(physics.state.pos);
  playerCar.root.rotation.y = physics.state.heading;
  lastTrackDist = physics.state.trackDist;
  totalDistanceM = 0;
  nextMilestoneM = 20;

  // Race mode AI rivals
  const rivalDefs = [
    { specIdx: 1, lane: 1.75, speedFactor: 0.90, color: '#a61c22' },
    { specIdx: 2, lane: -1.75, speedFactor: 0.94, color: '#dfe3e6' }
  ];
  aiRivals = rivalDefs.map((rd) => {
    const sp = CAR_SPECS[rd.specIdx];
    const car = createCar(sp, { color: rd.color, finish: 'metallic', stripes: true, passenger: 'none', enableLights: false });
    car.root.visible = gameMode === 'race';
    scene.add(car.root);
    const ai = createAIRival(world, sp, rd.lane, rd.speedFactor);
    return { car, ai, color: rd.color };
  });

  // Ambient Passing Traffic Cars (varied models & colors driving both directions — ZERO dynamic lights cost!)
  const trafficPalette = [
    { specIdx: 0, color: '#1d4675', dir: -1, lane: 2.25, speed: 18, offset: 85 },
    { specIdx: 1, color: '#a61c22', dir: 1, lane: -2.1, speed: 14, offset: 140 },
    { specIdx: 2, color: '#e0a91f', dir: -1, lane: 2.25, speed: 22, offset: 250 },
    { specIdx: 0, color: '#dfe3e6', dir: 1, lane: -2.0, speed: 16, offset: 360 },
    { specIdx: 1, color: '#434a52', dir: -1, lane: 2.25, speed: 19, offset: 510 },
    { specIdx: 2, color: '#c84f1d', dir: -1, lane: 2.25, speed: 24, offset: 690 }
  ];
  trafficCars = trafficPalette.map((td, idx) => {
    const sp = CAR_SPECS[td.specIdx];
    const car = createCar(sp, { color: td.color, finish: 'metallic', stripes: td.specIdx !== 1, passenger: 'none', enableLights: false });
    car.root.visible = idx < QUALITY_PRESETS[settings.quality].traffic;
    scene.add(car.root);
    return { car, ...td, trackDist: td.offset };
  });

  // Update UI map labels
  document.getElementById('hud-region').textContent = mapDef.name.toUpperCase();
  document.getElementById('map-label').textContent = isTokyo ? 'TOKYO' : 'ITALY';
  document.getElementById('title-map-bosco')?.classList.toggle('active', !isTokyo);
  document.getElementById('title-map-tokyo')?.classList.toggle('active', isTokyo);

  bloomPass.strength = isTokyo ? 0.36 : 0.26;
  bloomPass.threshold = isTokyo ? 0.90 : 1.04;

  updateCarCubeReflection();
  snapChaseCam();
}

function updateCarCubeReflection() {
  if (!settings.reflections || settings.quality === 'potato' || settings.quality === 'low' || !playerCar) {
    if (playerCar) playerCar.paintMat.envMap = scene.environment;
    return;
  }
  cubeCam.position.set(physics.state.pos.x, physics.state.pos.y + 1.5, physics.state.pos.z);
  const wasVis = playerCar.root.visible;
  playerCar.root.visible = false;
  cubeCam.update(renderer, scene);
  playerCar.root.visible = wasVis;
  playerCar.paintMat.envMap = cubeRT.texture;
}

// ═══════════════════════ INPUT & ORBIT ═══════════════════════
const input = { up: false, down: false, left: false, right: false, handbrake: false, glanceL: false, glanceR: false };
let orbitYaw = 0.72;
let orbitPitch = 0.22;
let orbitDist = 4.65;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.up = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.down = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = true;
  if (e.code === 'Space') input.handbrake = true;
  if (e.code === 'KeyQ') input.glanceL = true;
  if (e.code === 'KeyE') input.glanceR = true;

  if (!e.repeat) {
    if (e.code === 'KeyC' && appPhase === 'driving') toggleCameraMode();
    if (e.code === 'KeyV' && appPhase === 'driving') { cockpitLookYaw = 0; cockpitLookPitch = 0; }
    if (e.code === 'KeyT' && appPhase === 'driving') toggleManualGears();
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyX' || e.code === 'Period') && appPhase === 'driving') doShiftUp();
    if ((e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyZ' || e.code === 'Comma') && appPhase === 'driving') doShiftDown();
    if (e.code === 'KeyR' && appPhase === 'driving') doRepair();
    if (e.code === 'KeyL' && appPhase === 'driving') {
      physics.state.headlights = !physics.state.headlights;
      playerCar.setHeadlights(physics.state.headlights);
      hud.flashAlert('Headlights', physics.state.headlights ? 'Beams ON' : 'Beams OFF', true, 1400);
    }
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'Escape') handleEscape();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.up = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.down = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = false;
  if (e.code === 'Space') input.handbrake = false;
  if (e.code === 'KeyQ') input.glanceL = false;
  if (e.code === 'KeyE') input.glanceR = false;
});

canvas.addEventListener('pointerdown', (e) => {
  audio.init();
  isDragging = true; lastMouseX = e.clientX; lastMouseY = e.clientY;
});
window.addEventListener('pointerup', () => { isDragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastMouseX;
  const dy = e.clientY - lastMouseY;
  if (appPhase === 'garage' || appPhase === 'photo') {
    orbitYaw -= dx * 0.008;
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.005, 0.08, 0.92);
  } else if (appPhase === 'driving' && cameraMode === 'cockpit') {
    // Full free interior look-around inside 1st-person cockpit! (Left/Right/Passenger/Up/Down)
    cockpitLookYaw = THREE.MathUtils.clamp(cockpitLookYaw - dx * 0.0065, -2.45, 2.45);
    cockpitLookPitch = THREE.MathUtils.clamp(cockpitLookPitch - dy * 0.0045, -0.78, 0.72);
  }
  lastMouseX = e.clientX; lastMouseY = e.clientY;
});
canvas.addEventListener('dblclick', () => {
  if (appPhase === 'driving' && cameraMode === 'cockpit') {
    cockpitLookYaw = 0;
    cockpitLookPitch = 0;
  }
});
canvas.addEventListener('wheel', (e) => {
  if (appPhase === 'garage' || appPhase === 'photo') {
    orbitDist = THREE.MathUtils.clamp(orbitDist + e.deltaY * 0.005, 3.6, 11.5);
  }
});

// ═══════════════════════ CAMERA CONTROLLER ═══════════════════════
const camCurrentPos = new THREE.Vector3();
const camCurrentLook = new THREE.Vector3();
const camTargetPos = new THREE.Vector3();
const camTargetLook = new THREE.Vector3();

function snapChaseCam() {
  if (!physics) return;
  const s = physics.state;
  const sp = s.spec;
  camCurrentPos.set(s.pos.x - s.forward.x * sp.chaseDist, s.pos.y + sp.chaseHeight, s.pos.z - s.forward.z * sp.chaseDist);
  camCurrentLook.set(s.pos.x + s.forward.x * 10, s.pos.y + 1.0, s.pos.z + s.forward.z * 10);
}

function toggleCameraMode() {
  cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
  playerCar.setCockpitVisible(cameraMode === 'cockpit');
  document.getElementById('cam-label').textContent = cameraMode === 'cockpit' ? '1ST' : '3RD';
  hud.flashAlert(
    cameraMode === 'cockpit' ? '1st Person Cockpit' : '3rd Person Chase',
    cameraMode === 'cockpit' ? 'Press Q / E to glance at passenger' : 'Press C to switch',
    true, 1600
  );
  if (cameraMode === 'chase') snapChaseCam();
}

function updateCamera(dt, elapsed) {
  const s = physics.state;
  const sp = s.spec;

  if (appPhase === 'title') {
    const sway = Math.sin(elapsed * 0.25) * 0.14;
    const dist = 5.4;
    camTargetPos.set(
      s.pos.x - Math.sin(s.heading + sway) * dist + s.right.x * 0.35,
      s.pos.y + 1.88 + Math.sin(elapsed * 0.35) * 0.05,
      s.pos.z - Math.cos(s.heading + sway) * dist + s.right.z * 0.35
    );
    camTargetLook.set(s.pos.x + s.forward.x * 16 + s.right.x * 0.4, s.pos.y + 0.96, s.pos.z + s.forward.z * 16 + s.right.z * 0.4);
    camera.position.lerp(camTargetPos, 0.08);
    camera.lookAt(camTargetLook);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 56, 0.08);
    camera.updateProjectionMatrix();
    return;
  }

  if (appPhase === 'garage' || appPhase === 'photo') {
    if (!isDragging && appPhase === 'garage') orbitYaw += dt * 0.22;
    const rad = appPhase === 'garage' ? Math.min(orbitDist, 4.75) : orbitDist;
    const centerShift = appPhase === 'garage' ? -0.65 : 0.0;
    camTargetPos.set(
      s.pos.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * rad,
      Math.max(s.pos.y + 0.55, s.pos.y + Math.sin(orbitPitch) * rad + 0.55),
      s.pos.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * rad
    );
    camTargetLook.set(s.pos.x + s.right.x * centerShift, s.pos.y + 0.72, s.pos.z + s.right.z * centerShift);
    camera.position.lerp(camTargetPos, Math.min(1, dt * 8));
    camera.lookAt(camTargetLook);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 48, 0.08);
    camera.updateProjectionMatrix();
    return;
  }

  if (appPhase === 'paused') {
    const px = s.pos.x - s.forward.x * 5.6 + s.right.x * 1.15;
    const pz = s.pos.z - s.forward.z * 5.6 + s.right.z * 1.15;
    camera.position.lerp(new THREE.Vector3(px, s.pos.y + 2.05, pz), 0.12);
    camera.lookAt(s.pos.x + s.forward.x * 11 + s.right.x * 1.9, s.pos.y + 0.94, s.pos.z + s.forward.z * 11 + s.right.z * 1.9);
    return;
  }

  if (cameraMode === 'cockpit') {
    const [cx, cy, cz] = sp.cockpitPos;
    // Combine mouse-drag interior look-around + Q/E quick glance!
    const targetGlance = (input.glanceL ? 0.85 : 0) + (input.glanceR ? -1.15 : 0);
    glanceYaw = THREE.MathUtils.lerp(glanceYaw, targetGlance, Math.min(1, dt * 8));

    const totalYaw = s.heading + cockpitLookYaw + glanceYaw;
    const localEye = new THREE.Vector3(cx, cy, cz).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.heading);
    const lookDir = new THREE.Vector3(
      Math.sin(totalYaw) * Math.cos(cockpitLookPitch),
      Math.sin(cockpitLookPitch),
      Math.cos(totalYaw) * Math.cos(cockpitLookPitch)
    );

    const speedVib = Math.min(1, Math.abs(s.speedMs) / 60) * 0.006;
    const shake = (hitShake * 0.08) + speedVib;
    const ex = s.pos.x + localEye.x + (Math.random() - 0.5) * shake;
    const ey = s.pos.y + localEye.y + (Math.random() - 0.5) * shake;
    const ez = s.pos.z + localEye.z;
    camera.position.set(ex, ey, ez);
    camera.lookAt(ex + lookDir.x * 12, ey + lookDir.y * 12, ez + lookDir.z * 12);
    camera.rotateZ(s.roll * 0.25);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 68 + Math.min(12, Math.abs(s.speedMs) * 0.16), Math.min(1, dt * 6));
    camera.updateProjectionMatrix();
  } else {
    const speedFactor = Math.min(1, Math.abs(s.speedMs) / 55);
    const backDist = sp.chaseDist + speedFactor * 1.15 - (s.braking ? 0.35 : 0);
    const height = sp.chaseHeight + speedFactor * 0.16;
    const driftShift = -s.steerAngle * 0.85 * speedFactor;

    camTargetPos.set(
      s.pos.x - s.forward.x * backDist + s.right.x * driftShift,
      s.pos.y + height,
      s.pos.z - s.forward.z * backDist + s.right.z * driftShift
    );
    camTargetLook.set(s.pos.x + s.forward.x * 11, s.pos.y + 0.98, s.pos.z + s.forward.z * 11);
    camCurrentPos.lerp(camTargetPos, Math.min(1, dt * 7.5));
    camCurrentLook.lerp(camTargetLook, Math.min(1, dt * 11));
    const shake = hitShake * 0.22;
    camera.position.set(camCurrentPos.x + (Math.random() - 0.5) * shake, camCurrentPos.y + (Math.random() - 0.5) * shake, camCurrentPos.z);
    camera.lookAt(camCurrentLook);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 56 + speedFactor * 16, Math.min(1, dt * 5));
    camera.updateProjectionMatrix();
  }
}

// ═══════════════════════ GAME ACTIONS ═══════════════════════
function setPhase(next) {
  appPhase = next;
  document.getElementById('title-overlay').classList.toggle('hidden', next !== 'title');
  document.getElementById('hud').classList.toggle('hidden', next !== 'driving');
  document.getElementById('pause-overlay').classList.toggle('hidden', next !== 'paused');
  document.getElementById('garage-drawer').classList.toggle('hidden', next !== 'garage');
  document.getElementById('photo-banner').classList.toggle('hidden', next !== 'photo');

  if (next === 'paused') {
    document.getElementById('pause-car-name').textContent = CAR_SPECS[selectedCarIdx].shortName;
    const distDisp = settings.units === 'kmh' ? `${(totalDistanceM / 1000).toFixed(2)} km` : `${(totalDistanceM / 1609.34).toFixed(2)} mi`;
    document.getElementById('pause-dist').textContent = distDisp;
    document.getElementById('pause-panel').classList.add('hidden');
  }
  if (next === 'garage') {
    playerCar.setCockpitVisible(false);
    const closest = world.findClosestTrackPoint(physics.state.pos, physics.state.trackDist);
    physics.state.pos.copy(closest.pos);
    physics.state.vel.set(0, 0, 0);
    physics.state.speedMs = 0;
    renderGarageUI();
    orbitYaw = 0.72; orbitPitch = 0.24; orbitDist = 4.65;
  } else if (next === 'driving') {
    playerCar.setCockpitVisible(cameraMode === 'cockpit');
    audio.init();
  }
}

function startMode(mode) {
  gameMode = mode;
  sectorTimes = {};
  sectorStartTime = performance.now();
  lapStartTime = performance.now();
  totalDistanceM = 0;
  nextMilestoneM = 20;
  physics.resetToStart(mode === 'race' ? 1.6 : -1.4);
  lastTrackDist = physics.state.trackDist;
  snapChaseCam();

  aiRivals.forEach((r, idx) => {
    r.car.root.visible = mode === 'race';
    r.ai.reset(8 + idx * 14, idx === 0 ? -1.75 : 0.15);
  });

  setPhase('driving');
  const mapLabel = currentMapId === 'tokyo' ? 'Tokyo Shuto Night' : 'Bosco Verde Pass';
  hud.flashAlert(
    mode === 'race' ? `Road Race · ${mapLabel}` : mode === 'timetrial' ? `Time Trial · ${mapLabel}` : mapLabel,
    'Wildlife & Tea Cafés appear at 20m, 50m & every 100m!',
    true, 2600
  );
}

function switchMap(targetMapId) {
  if (targetMapId === currentMapId) return;
  buildSceneForMap(targetMapId);
  if (appPhase === 'driving' || appPhase === 'paused') {
    setPhase('driving');
    hud.flashAlert(
      targetMapId === 'tokyo' ? 'Welcome to Tokyo, Japan' : 'Welcome to Bosco Verde, Italy',
      targetMapId === 'tokyo' ? 'Neon Shuto rain, Sakura & Chaya Tea Cafés' : 'Alpine pass, mountain river & timber Tea Cafés',
      true, 2800
    );
  }
}

function doRepair() {
  physics.repairAndRecover();
  audio.playRepair();
  hud.flashAlert('Vehicle Repaired', 'Back on the road', true, 1600);
}

function swapCarModel(idx) {
  selectedCarIdx = idx;
  const spec = CAR_SPECS[idx];
  scene.remove(playerCar.root);
  playerCar = createCar(spec, { ...carCustom[idx], passenger: selectedPassenger });
  playerCar.root.position.copy(physics.state.pos);
  playerCar.root.rotation.y = physics.state.heading;
  playerCar.setHeadlights(physics.state.headlights);
  playerCar.setCockpitVisible(appPhase === 'driving' && cameraMode === 'cockpit');
  scene.add(playerCar.root);
  physics.setSpec(spec);
  audio.setProfile(spec.engineProfile);
  updateCarCubeReflection();
}

function updatePassengerLabels() {
  const def = PASSENGER_STYLES.find((p) => p.id === selectedPassenger) || PASSENGER_STYLES[0];
  const shortName = def.id === 'none' ? 'Solo' : def.name;
  const elHud = document.getElementById('passenger-label');
  const elTitle = document.getElementById('title-pass-btn');
  if (elHud) elHud.textContent = shortName;
  if (elTitle) elTitle.textContent = `👤 Passenger: ${shortName}`;
}

function cyclePassenger() {
  const idx = PASSENGER_STYLES.findIndex((p) => p.id === selectedPassenger);
  const next = PASSENGER_STYLES[(idx + 1) % PASSENGER_STYLES.length];
  selectedPassenger = next.id;
  playerCar.setPassenger(selectedPassenger);
  updatePassengerLabels();
  hud.flashAlert('Co-Driver', `${next.name} — ${next.desc}`, true, 1600);
}

function updateTransLabels() {
  const elTitle = document.getElementById('title-trans-btn');
  if (elTitle) elTitle.textContent = `⚙ Gears: ${manualGears ? 'MANUAL' : 'AUTO'}`;
}

function toggleManualGears() {
  manualGears = !manualGears;
  physics.setManualMode(manualGears);
  updateTransLabels();
  hud.flashAlert(
    manualGears ? 'Manual Gears ON' : 'Automatic Gears ON',
    manualGears ? 'Shift with Shift / X (up) & Ctrl / Z (down)' : 'Car shifts automatically',
    true, 2200
  );
}

function doShiftUp() {
  if (!manualGears) { manualGears = true; physics.setManualMode(true); updateTransLabels(); }
  const g = physics.shiftUp();
  audio.playChime(320 + g * 55, 420 + g * 55);
}

function doShiftDown() {
  if (!manualGears) { manualGears = true; physics.setManualMode(true); updateTransLabels(); }
  const g = physics.shiftDown();
  audio.playChime(g <= 0 ? 220 : 300 + g * 40, g <= 0 ? 180 : 260 + g * 40);
}

function toggleMute() {
  const next = !audio.isMuted();
  audio.setMuted(next);
  document.getElementById('icon-vol-on').classList.toggle('hidden', next);
  document.getElementById('icon-vol-off').classList.toggle('hidden', !next);
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

function handleEscape() {
  if (appPhase === 'driving') setPhase('paused');
  else if (appPhase === 'paused') setPhase('driving');
  else if (appPhase === 'garage') setPhase('driving');
  else if (appPhase === 'photo') setPhase('paused');
}

// ═══════════════════════ GARAGE & PASSENGER UI ═══════════════════════
function renderGarageUI() {
  const spec = CAR_SPECS[selectedCarIdx];
  const custom = carCustom[selectedCarIdx];

  document.getElementById('g-car-title').textContent = spec.name;
  document.getElementById('g-car-tag').textContent = spec.tag;
  document.getElementById('stat-speed').style.width = `${spec.stats.speed}%`;
  document.getElementById('stat-accel').style.width = `${spec.stats.accel}%`;
  document.getElementById('stat-grip').style.width = `${spec.stats.grip}%`;

  const listEl = document.getElementById('g-car-list');
  listEl.innerHTML = '';
  CAR_SPECS.forEach((sp, idx) => {
    const btn = document.createElement('button');
    btn.className = `g-car-card ${idx === selectedCarIdx ? 'active' : ''}`;
    btn.innerHTML = `<span class="c-name">${sp.name}</span><span class="c-plate">${sp.plate}</span>`;
    btn.onclick = () => { swapCarModel(idx); renderGarageUI(); };
    listEl.appendChild(btn);
  });

  const swEl = document.getElementById('g-swatches');
  swEl.innerHTML = '';
  PAINT_SWATCHES.forEach((sw) => {
    const b = document.createElement('button');
    b.className = `swatch ${custom.color.toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`;
    b.style.background = sw.hex; b.title = sw.name;
    b.onclick = () => {
      custom.color = sw.hex;
      playerCar.setCustomization({ color: sw.hex });
      document.getElementById('g-color-picker').value = sw.hex;
      renderGarageUI();
    };
    swEl.appendChild(b);
  });
  document.getElementById('g-color-picker').value = custom.color;

  const finEl = document.getElementById('g-finishes');
  finEl.innerHTML = '';
  Object.entries(PAINT_FINISHES).forEach(([key, val]) => {
    const b = document.createElement('button');
    b.className = `finish-btn ${custom.finish === key ? 'active' : ''}`;
    b.textContent = val.label;
    b.onclick = () => { custom.finish = key; playerCar.setCustomization({ finish: key }); renderGarageUI(); };
    finEl.appendChild(b);
  });

  const stBtn = document.getElementById('g-stripes-btn');
  stBtn.textContent = custom.stripes ? 'ON' : 'OFF';
  stBtn.classList.toggle('active', custom.stripes);

  // Co-Driver / Passenger choices!
  const pEl = document.getElementById('g-passengers');
  pEl.innerHTML = '';
  PASSENGER_STYLES.forEach((ps) => {
    const b = document.createElement('button');
    b.className = `g-car-card ${selectedPassenger === ps.id ? 'active' : ''}`;
    b.innerHTML = `<span class="c-name">${ps.name}</span><span class="c-plate">${ps.desc}</span>`;
    b.onclick = () => {
      selectedPassenger = ps.id;
      playerCar.setPassenger(ps.id);
      updatePassengerLabels();
      renderGarageUI();
    };
    pEl.appendChild(b);
  });
}

document.getElementById('g-color-picker').addEventListener('input', (e) => {
  carCustom[selectedCarIdx].color = e.target.value;
  playerCar.setCustomization({ color: e.target.value });
});
document.getElementById('g-stripes-btn').addEventListener('click', () => {
  const custom = carCustom[selectedCarIdx];
  custom.stripes = !custom.stripes;
  playerCar.setCustomization({ stripes: custom.stripes });
  renderGarageUI();
});
document.getElementById('g-close').addEventListener('click', () => setPhase('driving'));
document.getElementById('g-drive-btn').addEventListener('click', () => setPhase('driving'));

// Pause menu subpanels
const pausePanel = document.getElementById('pause-panel');
function showPauseSubpanel(type) {
  pausePanel.classList.remove('hidden');
  if (type === 'settings') {
    pausePanel.innerHTML = `
      <h3>SETTINGS</h3>
      <div class="panel-row"><span>Rain Intensity</span><input id="opt-rain" type="range" min="0" max="1" step="0.05" value="${settings.rainIntensity}" /></div>
      <div class="panel-row"><span>Real-Time Reflections</span><button id="opt-refl" class="toggle-pill ${settings.reflections ? 'active' : ''}">${settings.reflections ? 'ON' : 'OFF'}</button></div>
      <div class="panel-row"><span>Speed Units</span><select id="opt-units"><option value="mph" ${settings.units === 'mph' ? 'selected' : ''}>MPH / Miles</option><option value="kmh" ${settings.units === 'kmh' ? 'selected' : ''}>KM/H / km</option></select></div>
      <div class="panel-row"><span>Transmission</span><button id="opt-trans" class="toggle-pill ${manualGears ? 'active' : ''}">${manualGears ? 'MANUAL' : 'AUTO'}</button></div>
      <div class="panel-row"><span>Graphics Quality</span><select id="opt-qual"><option value="potato" ${settings.quality === 'potato' ? 'selected' : ''}>Ultra Low (Potato PC)</option><option value="low" ${settings.quality === 'low' ? 'selected' : ''}>Low (Low-End PC)</option><option value="medium" ${settings.quality === 'medium' ? 'selected' : ''}>Medium (Balanced)</option><option value="high" ${settings.quality === 'high' ? 'selected' : ''}>High (Ultra)</option></select></div>
    `;
    document.getElementById('opt-trans').onclick = (e) => {
      toggleManualGears();
      e.target.textContent = manualGears ? 'MANUAL' : 'AUTO';
      e.target.classList.toggle('active', manualGears);
    };
    document.getElementById('opt-rain').oninput = (e) => { settings.rainIntensity = parseFloat(e.target.value); };
    document.getElementById('opt-refl').onclick = (e) => {
      settings.reflections = !settings.reflections;
      e.target.textContent = settings.reflections ? 'ON' : 'OFF';
      e.target.classList.toggle('active', settings.reflections);
      updateCarCubeReflection();
    };
    document.getElementById('opt-units').onchange = (e) => { settings.units = e.target.value; };
    document.getElementById('opt-qual').onchange = (e) => {
      applyQualityPreset(e.target.value, true);
    };
  } else if (type === 'sectors') {
    const rows = world.checkpoints.map((cp) => {
      const best = bestSectors[cp.sector]; const cur = sectorTimes[cp.sector];
      return `<div class="panel-row"><span>${cp.name}</span><span>${cur ? cur.toFixed(2) + 's' : '--'} &nbsp;<small style="color:#f4b631">Best ${best ? best.toFixed(2) + 's' : '--'}</small></span></div>`;
    }).join('');
    pausePanel.innerHTML = `<h3>SECTOR TIMES</h3>${rows}`;
  } else if (type === 'controls') {
    pausePanel.innerHTML = `
      <h3>CONTROLS</h3>
      <div class="panel-row"><span>Accelerate / Brake</span><span><kbd>W</kbd> <kbd>S</kbd></span></div>
      <div class="panel-row"><span>Steer</span><span><kbd>A</kbd> <kbd>D</kbd></span></div>
      <div class="panel-row"><span>Glance Left / Right (Passenger)</span><span><kbd>Q</kbd> <kbd>E</kbd></span></div>
      <div class="panel-row"><span>Handbrake / Drift</span><span><kbd>Space</kbd></span></div>
      <div class="panel-row"><span>1st / 3rd Person Cam</span><span><kbd>C</kbd></span></div>
      <div class="panel-row"><span>Repair &amp; Recover</span><span><kbd>R</kbd></span></div>
      <div class="panel-row"><span>Headlights</span><span><kbd>L</kbd></span></div>
      <div class="panel-row"><span>Fullscreen / Mute</span><span><kbd>F</kbd> / <kbd>M</kbd></span></div>
    `;
  }
}

document.querySelectorAll('.pause-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pause-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const act = btn.dataset.action;
    if (act === 'resume') setPhase('driving');
    else if (act === 'car') setPhase('garage');
    else if (act === 'switchmap') switchMap(currentMapId === 'bosco' ? 'tokyo' : 'bosco');
    else if (act === 'tour') startMode('tour');
    else if (act === 'race') startMode('race');
    else if (act === 'timetrial') startMode('timetrial');
    else if (act === 'sectors') showPauseSubpanel('sectors');
    else if (act === 'photo') { orbitYaw = 0.65; orbitPitch = 0.18; orbitDist = 5.4; setPhase('photo'); }
    else if (act === 'settings') showPauseSubpanel('settings');
    else if (act === 'controls') showPauseSubpanel('controls');
    else if (act === 'fullscreen') toggleFullscreen();
    else if (act === 'restart') startMode(gameMode);
  });
});

// Wire buttons
document.getElementById('btn-passenger').addEventListener('click', cyclePassenger);
document.getElementById('title-pass-btn').addEventListener('click', cyclePassenger);
document.getElementById('title-trans-btn').addEventListener('click', toggleManualGears);
document.getElementById('hud-trans-btn').addEventListener('click', toggleManualGears);
document.getElementById('gear-up-btn').addEventListener('click', doShiftUp);
document.getElementById('gear-down-btn').addEventListener('click', doShiftDown);
document.getElementById('title-map-bosco').addEventListener('click', () => switchMap('bosco'));
document.getElementById('title-map-tokyo').addEventListener('click', () => switchMap('tokyo'));
document.getElementById('btn-map').addEventListener('click', () => switchMap(currentMapId === 'bosco' ? 'tokyo' : 'bosco'));
document.getElementById('start-drive').addEventListener('click', () => { audio.init(); startMode('tour'); });
document.getElementById('start-garage').addEventListener('click', () => { audio.init(); setPhase('garage'); });
document.getElementById('start-fs').addEventListener('click', toggleFullscreen);
document.getElementById('btn-cam').addEventListener('click', toggleCameraMode);
document.getElementById('bar-cam').addEventListener('click', toggleCameraMode);
document.getElementById('btn-mute').addEventListener('click', toggleMute);
document.getElementById('btn-fullscreen').addEventListener('click', toggleFullscreen);
document.getElementById('bar-fs').addEventListener('click', toggleFullscreen);
document.getElementById('btn-pause').addEventListener('click', () => setPhase('paused'));
document.getElementById('bar-garage').addEventListener('click', () => setPhase('garage'));
document.getElementById('photo-exit').addEventListener('click', () => setPhase('paused'));
document.getElementById('photo-shot').addEventListener('click', () => {
  // Render one crisp frame synchronously right before capture (avoids slow preserveDrawingBuffer!)
  if (QUALITY_PRESETS[settings.quality].bloom) composer.render();
  else renderer.render(scene, camera);
  const link = document.createElement('a');
  link.download = `strada_${currentMapId}_${CAR_SPECS[selectedCarIdx].id}_${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
});

window.addEventListener('resize', () => {
  const w = window.innerWidth; const h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); composer.setSize(w, h); bloomPass.setSize(w, h);
  world?.handleResize();
});

// Start-screen Graphics Preset Pills
document.querySelectorAll('.gfx-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyQualityPreset(btn.dataset.q, true);
  });
});

// Boot initial scene with saved/auto-detected low-end-friendly preset!
applyQualityPreset(settings.quality, false);
buildSceneForMap('bosco');

// ═══════════════════════ MAIN LOOP ═══════════════════════
let lastTime = performance.now();
let elapsed = 0;
let frameIdx = 0;
let fpsFrames = 0;
let fpsAccum = 0;
const fpsEl = document.getElementById('hud-fps');

function formatTimer(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(2).padStart(5, '0');
  return `${m}:${s}`;
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;
  frameIdx++;
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5 && fpsEl) {
    const fps = Math.round(fpsFrames / fpsAccum);
    fpsEl.textContent = `${fps} FPS`;
    fpsEl.style.color = fps >= 50 ? '#6ce89c' : fps >= 30 ? '#f4b631' : '#ff6452';
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (appPhase === 'driving') {
    physics.step(dt, input, {
      onImpact: (pt, strength) => {
        weather.emitSparks(pt, 18);
        audio.playImpact(strength);
        hitShake = Math.min(1.0, hitShake + 0.55 + strength * 0.45);
      },
      onCheckpoint: (sectorIdx, isLap) => {
        const segTime = (performance.now() - sectorStartTime) / 1000;
        sectorStartTime = performance.now();
        sectorTimes[sectorIdx] = segTime;
        const prevBest = bestSectors[sectorIdx];
        const deltaStr = prevBest ? `${segTime <= prevBest ? '' : '+'}${(segTime - prevBest).toFixed(2)}s` : `${segTime.toFixed(2)}s`;
        if (!prevBest || segTime < prevBest) {
          bestSectors[sectorIdx] = segTime;
          try { localStorage.setItem('strada_best_sectors', JSON.stringify(bestSectors)); } catch {}
        }
        audio.playChime(isLap ? 660 : 587, isLap ? 990 : 784);
        hud.flashAlert(isLap ? `Lap ${physics.state.lap - 1} Complete` : world.checkpoints[sectorIdx].name, `Sector split  ${deltaStr}`, !prevBest || segTime <= prevBest, 2400);
        if (isLap) lapStartTime = performance.now();
      }
    });

    // Track cumulative distance & trigger Animal + Tea Café milestones at 20m, 50m, and every 100m!
    let dd = physics.state.trackDist - lastTrackDist;
    if (dd < -world.trackLength * 0.5) dd += world.trackLength;
    if (dd > 0 && dd < 120) totalDistanceM += dd;
    lastTrackDist = physics.state.trackDist;

    if (totalDistanceM >= nextMilestoneM) {
      const label = `${nextMilestoneM}m`;
      const spawned = world.spawnMilestoneProp(physics.state.trackDist + 95, label);
      const niceAnimal = spawned.animalType === 'shiba' ? 'Shiba Inu' : spawned.animalType === 'crane' ? 'White Crane' : spawned.animalType === 'fox' ? 'Red Fox' : 'Alpine Stag';
      hud.flashAlert(
        `${label} Milestone`,
        `${niceAnimal} & ${currentMapId === 'tokyo' ? 'Matcha Tea Café' : 'Alpine Tea Café'} ahead!`,
        true, 2400
      );
      audio.playChime(523, 659);
      nextMilestoneM = nextMilestoneM === 20 ? 50 : nextMilestoneM === 50 ? 100 : nextMilestoneM + 100;
    }
  }

  hitShake = Math.max(0, hitShake - dt * 3.2);

  const st = physics.state;
  playerCar.root.position.copy(st.pos);
  playerCar.root.rotation.y = st.heading;
  playerCar.setBraking(st.braking);
  playerCar.updateAnimation(dt, {
    speedMs: st.speedMs, steerAngle: st.steerAngle, pitch: st.pitch, roll: st.roll,
    rpm: st.rpm, gear: st.gear, braking: st.braking, time: elapsed, rainIntensity: settings.rainIntensity
  });

  // Step ambient passing traffic cars (capped by graphics preset!)
  const rivalDots = [];
  const activeTraffic = QUALITY_PRESETS[settings.quality].traffic;
  trafficCars.forEach((tc, idx) => {
    tc.car.root.visible = idx < activeTraffic;
    if (!tc.car.root.visible) return;
    if (appPhase !== 'paused') {
      tc.trackDist = ((tc.trackDist + tc.dir * tc.speed * dt) % world.trackLength + world.trackLength) % world.trackLength;
    }
    const s = world.sampleTrack(tc.trackDist);
    tc.car.root.position.copy(s.pos).addScaledVector(s.right, tc.lane);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z) + (tc.dir < 0 ? Math.PI : 0);
    tc.car.root.rotation.y = yaw;
    tc.car.updateAnimation(dt, {
      speedMs: tc.speed, steerAngle: 0, pitch: 0, roll: 0,
      rpm: 3800, gear: 3, braking: false, time: elapsed, rainIntensity: settings.rainIntensity
    });
    if (appPhase === 'driving') rivalDots.push({ pos: tc.car.root.position, color: '#64d2ff' });
  });

  // AI rivals (Road Race mode)
  if (gameMode === 'race') {
    aiRivals.forEach((r) => {
      if (appPhase === 'driving') {
        const res = r.ai.step(dt, st.trackDist);
        r.car.root.position.copy(res.pos);
        r.car.root.rotation.y = res.heading;
        r.car.updateAnimation(dt, {
          speedMs: res.speedMs, steerAngle: 0, pitch: 0, roll: 0,
          rpm: 4800, gear: 3, braking: false, time: elapsed, rainIntensity: settings.rainIntensity
        });
      }
      rivalDots.push({ pos: r.car.root.position, color: r.color });
    });
  }

  sunLight.position.set(st.pos.x + 42, st.pos.y + 48, st.pos.z - 68);
  sunLight.target.position.copy(st.pos);

  // (Removed heavy per-second CubeCamera full-scene 6-face stall during driving!)
  const effRain = settings.rainIntensity * QUALITY_PRESETS[settings.quality].rainMult;

  updateCamera(dt, elapsed);
  sky.update(elapsed, camera.position);
  weather.update(dt, camera.position, effRain, appPhase === 'driving' ? st : null);
  world.update(elapsed, effRain, st, settings.reflections, camera.position);

  audio.update({
    rpm: st.rpm, redline: st.spec.redlineRpm, gear: st.gear, speedMs: st.speedMs,
    throttle: st.throttle, drifting: st.drifting, rainIntensity: effRain,
    paused: appPhase !== 'driving'
  });

  if (appPhase === 'driving') {
    let racePosText = null;
    if (gameMode === 'race') {
      const aheadCount = aiRivals.filter((r) => r.ai.getDist() > st.trackDist).length;
      racePosText = `POS ${aheadCount + 1} / 3`;
    }
    const timerText = gameMode === 'timetrial' ? `TIME ${formatTimer((performance.now() - lapStartTime) / 1000)}` : null;
    hud.update(world, st, { mode: gameMode, units: settings.units, rivals: rivalDots, racePosText, timerText, manualGears });
  }

  // Planar reflection pass throttled/skipped cleanly on low-end presets!
  const qp = QUALITY_PRESETS[settings.quality];
  if (settings.reflections && qp.refl && qp.reflEvery > 0 && frameIdx % qp.reflEvery === 0) {
    const hideForRefl = cameraMode === 'cockpit' && appPhase === 'driving' ? [playerCar.root] : [];
    world.renderPlanarReflections(camera, st.pos.y - 0.02, hideForRefl);
  }

  // Direct fast render on Potato/Low (skips costly EffectComposer + UnrealBloomPass!)
  if (qp.bloom) composer.render();
  else renderer.render(scene, camera);
}

requestAnimationFrame(animate);
