// Simple-shape implementation of the visual contract (src/contracts/visual-api.js).
// Owned by Claude Code. The game never imports this file directly: it imports
// src/visual/index.js, which re-exports this stub until Codex replaces it.
import * as THREE from "three";
import {
  PITCH_SIZE,
  ANIMATION_SPEC,
  STREET_WALL_MARGIN,
  QUALITY,
  EFFECTS,
  PROPS,
} from "../contracts/visual-api.js";

const KIT_COLORS = {
  home_blue: 0x2f6fe0,
  away_red: 0xd8343a,
  classic_white: 0xf0f0f0,
  black_gold: 0x222222,
  green_stripes: 0x2e9b4f,
  neon: 0x9dff2e,
};
const KEEPER_COLOR = 0xf2c318;
const BALL_COLORS = { classic: 0xffffff, street: 0xffb347, night_glow: 0xc8ff5a };
const SKY = { day: 0x8fbde6, night: 0x0b1530, rain_night: 0x1a2230 };

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
  });
  root.removeFromParent();
}

const lambert = (color) => new THREE.MeshLambertMaterial({ color });

// ---------- renderer ----------
export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY.day);
  const dpr = () => (typeof window !== "undefined" && window.devicePixelRatio) || 1;
  const api = {
    scene,
    renderer,
    resize(width, height) {
      renderer.setSize(width, height, false);
    },
    render(camera) {
      renderer.render(scene, camera);
    },
    setQuality(quality) {
      if (!QUALITY.includes(quality)) return;
      const cap = quality === "low" ? 1 : quality === "medium" ? 1.5 : 2;
      renderer.setPixelRatio(Math.min(dpr(), cap));
    },
    dispose() {
      renderer.dispose();
    },
  };
  api.setQuality("medium");
  return api;
}

// ---------- environment ----------
function lineRect(pts, x0, z0, x1, z1) {
  pts.push(x0, 0, z0, x1, 0, z0, x1, 0, z0, x1, 0, z1, x1, 0, z1, x0, 0, z1, x0, 0, z1, x0, 0, z0);
}

function pitchLines(length, width) {
  const pts = [];
  const hl = length / 2;
  const hw = width / 2;
  lineRect(pts, -hw, -hl, hw, hl);
  pts.push(-hw, 0, 0, hw, 0, 0);
  const r = Math.min(9.15, width / 4);
  for (let i = 0; i < 48; i++) {
    const a0 = (i / 48) * Math.PI * 2;
    const a1 = ((i + 1) / 48) * Math.PI * 2;
    pts.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
  }
  const boxD = Math.min(16.5, length / 4);
  const boxW = Math.min(40.32, width - 4) / 2;
  const smallD = Math.min(5.5, length / 8);
  const smallW = Math.min(18.32, width - 8) / 2;
  for (const s of [-1, 1]) {
    lineRect(pts, -boxW, s * hl, boxW, s * (hl - boxD));
    lineRect(pts, -smallW, s * hl, smallW, s * (hl - smallD));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff }));
  lines.position.y = 0.01;
  return lines;
}

function goalFrame(goal, z, outward) {
  const group = new THREE.Group();
  const white = lambert(0xffffff);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, goal.height, 12);
  for (const x of [-goal.width / 2, goal.width / 2]) {
    const post = new THREE.Mesh(postGeo, white);
    post.position.set(x, goal.height / 2, z);
    group.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, goal.width + 0.12, 12), white);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, goal.height, z);
  group.add(bar);
  const net = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(goal.width, goal.height, goal.depth)),
    new THREE.LineBasicMaterial({ color: 0xdddddd }),
  );
  net.position.set(0, goal.height / 2, z + (outward * goal.depth) / 2);
  group.add(net);
  return group;
}

export async function loadEnvironment(scene, envId) {
  const size = PITCH_SIZE[envId];
  if (!size) throw new Error(`Unknown environment: ${envId}`);
  const { length, width, goal } = size;
  const root = new THREE.Group();
  root.name = `env_${envId}`;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(width + 24, length + 24), lambert(envId === "street" ? 0x6d6d6d : 0x2f7d32));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(width, length), lambert(0x3fa34d));
  pitch.rotation.x = -Math.PI / 2;
  root.add(ground, pitch, pitchLines(length, width));

  const goals = [
    { side: "home", center: { x: 0, y: 0, z: -length / 2 }, width: goal.width, height: goal.height, depth: goal.depth },
    { side: "away", center: { x: 0, y: 0, z: length / 2 }, width: goal.width, height: goal.height, depth: goal.depth },
  ];
  root.add(goalFrame(goal, -length / 2, -1), goalFrame(goal, length / 2, 1));

  if (envId === "street") {
    const wallMat = lambert(0x8a5a44);
    const h = 1.2;
    const t = 0.2;
    const hw = width / 2 + STREET_WALL_MARGIN;
    const hl = length / 2 + STREET_WALL_MARGIN;
    const walls = [
      [2 * hw + 2 * t, h, t, 0, -hl - t / 2],
      [2 * hw + 2 * t, h, t, 0, hl + t / 2],
      [t, h, 2 * hl, -hw - t / 2, 0],
      [t, h, 2 * hl, hw + t / 2, 0],
    ];
    for (const [sx, sy, sz, x, z] of walls) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wallMat);
      w.position.set(x, sy / 2, z);
      root.add(w);
    }
  }

  const hemi = new THREE.HemisphereLight(0xffffff, 0x335533, 1.3);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(12, 25, 10);
  root.add(hemi, sun);
  scene.add(root);

  return {
    pitch: { length, width },
    goals,
    setWeather(mode) {
      if (!SKY[mode]) return;
      scene.background = new THREE.Color(SKY[mode]);
      hemi.intensity = mode === "day" ? 1.3 : 0.55;
      sun.intensity = mode === "day" ? 1.6 : 0.9;
      scene.fog = mode === "rain_night" ? new THREE.Fog(SKY.rain_night, 20, 90) : null;
    },
    setScoreboard() {},
    playGoalReaction() {},
    update() {},
    dispose() {
      disposeTree(root);
      scene.fog = null;
    },
  };
}

// ---------- players ----------
function capsuleBody(color) {
  const mat = lambert(color);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1, 4, 12), mat);
  body.position.y = 0.9; // 1.1 + 2 * 0.35 = 1.80 m tall, feet at y = 0
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.2), lambert(0x222222));
  nose.position.set(0, 0.65, 0.32); // marks the facing (+Z), relative to the body center
  body.add(nose);
  return { body, mat };
}

const kitColor = (kit, role) => (role === "keeper" ? KEEPER_COLOR : KIT_COLORS[kit] ?? KIT_COLORS.home_blue);

export async function createPlayer({ role = "field", kit = "home_blue", boots = "basic" } = {}) {
  const object3d = new THREE.Group();
  const { body, mat } = capsuleBody(kitColor(kit, role));
  object3d.add(body);
  let anim = { name: "idle", spec: ANIMATION_SPEC.idle, t: 0, speed: 1, onFinish: null };
  let bootsId = boots;

  return {
    object3d,
    get animationName() {
      return anim.name;
    },
    get boots() {
      return bootsId;
    },
    setAnimation(name, { speed = 1, onFinish } = {}) {
      const spec = ANIMATION_SPEC[name];
      if (!spec) throw new Error(`Unknown animation: ${name}`);
      anim = { name, spec, t: 0, speed, onFinish: onFinish || null };
    },
    setKit(kitId) {
      mat.color.set(kitColor(kitId, role));
    },
    setBoots(id) {
      bootsId = id;
    },
    update(dt) {
      anim.t += dt * anim.speed;
      const { name, spec, t } = anim;
      const p = spec.loop ? 0 : Math.min(1, t / spec.duration);
      // Tiny in-place hints so the stub shows what is happening. Only the inner body moves.
      body.rotation.set(0, 0, 0);
      body.position.y = 0.9;
      if (name === "kick" || name === "pass") body.rotation.x = Math.sin(p * Math.PI) * 0.35;
      else if (name === "tackle") body.rotation.x = Math.sin(p * Math.PI) * 0.9;
      else if (name === "keeper_dive_left") body.rotation.z = -Math.sin(Math.min(1, p * 1.6) * Math.PI / 2) * 1.3;
      else if (name === "keeper_dive_right") body.rotation.z = Math.sin(Math.min(1, p * 1.6) * Math.PI / 2) * 1.3;
      else if (name === "celebrate") body.position.y = 0.9 + Math.abs(Math.sin(t * 8)) * 0.3;
      if (!spec.loop && anim.onFinish && t >= spec.duration) {
        const done = anim.onFinish;
        anim.onFinish = null;
        done();
      }
    },
    dispose() {
      disposeTree(object3d);
    },
  };
}

// ---------- ball ----------
export async function createBall({ ballId = "classic" } = {}) {
  const object3d = new THREE.Group(); // object3d.position = ball center
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), lambert(BALL_COLORS[ballId] ?? BALL_COLORS.classic));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.111, 0.014, 6, 28), lambert(0x222222));
  inner.add(band);
  object3d.add(inner);
  const spin = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const step = new THREE.Quaternion();
  return {
    object3d,
    inner,
    setSpin(wx, wy, wz) {
      spin.set(wx, wy, wz);
    },
    update(dt) {
      const w = spin.length();
      if (w < 1e-6) return;
      axis.copy(spin).divideScalar(w);
      step.setFromAxisAngle(axis, w * dt);
      inner.quaternion.premultiply(step);
    },
    dispose() {
      disposeTree(object3d);
    },
  };
}

// ---------- props ----------
export async function createProp(type) {
  if (!PROPS.includes(type)) throw new Error(`Unknown prop: ${type}`);
  const object3d = new THREE.Group();
  if (type === "cone") {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 16), lambert(0xff7a1a));
    cone.position.y = 0.15;
    object3d.add(cone);
  } else {
    const { body } = capsuleBody(type === "wall_player" ? 0x7a7f8c : 0xa9c4d6);
    object3d.add(body);
  }
  return {
    object3d,
    dispose() {
      disposeTree(object3d);
    },
  };
}

// ---------- effects ----------
export function spawnEffect(type) {
  if (!EFFECTS.includes(type)) throw new Error(`Unknown effect: ${type}`);
}
