/**
 * Astra's rigged enemy and boss models (public/models/enemies, public/models/bosses).
 * The procedural enemy from enemies.ts stays as the fallback while files load or if one fails.
 */
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { EnemyEntity } from './enemies';

const BASE = `${import.meta.env.BASE_URL}models/`;

export const ENEMY_MODEL_FILES = [
  'enemies/thug',
  'enemies/brawler',
  'enemies/enforcer',
  'enemies/sniper',
  'enemies/medic',
  'enemies/mobster',
  'enemies/spark',
  'enemies/drone',
  'enemies/mech',
  'bosses/sledge',
  'bosses/krell',
  'bosses/voss',
  'bosses/voss_apex',
] as const;
export type EnemyModelFile = (typeof ENEMY_MODEL_FILES)[number];

interface Loaded {
  gltf: GLTF;
  /** height of the model as authored, for scaling to the enemy's gameplay height */
  height: number;
}

const ready = new Map<string, Loaded | null>();
const pending = new Map<string, Promise<Loaded | null>>();

function load(file: string): Promise<Loaded | null> {
  let p = pending.get(file);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(`${BASE}${file}.glb`)
      .then((gltf) => {
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const loaded = { gltf, height: Math.max(0.3, box.max.y - box.min.y) };
        ready.set(file, loaded);
        return loaded;
      })
      .catch(() => {
        ready.set(file, null);
        return null;
      });
    pending.set(file, p);
  }
  return p;
}

/** Start downloading every enemy model (call once at start). */
export function preloadEnemyModels(): Promise<void> {
  return Promise.all(ENEMY_MODEL_FILES.map(load)).then(() => undefined);
}

export interface EnemyModelState {
  file: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: string;
  /** seconds left of a one-shot clip (attack, hit…) before the state machine takes over */
  oneShot: number;
  lastPos: THREE.Vector3;
  /** procedural parts hidden while the model is shown */
  hidden: THREE.Object3D[];
}

const ONE_SHOT = new Set([
  'attack',
  'attack_heavy',
  'hit',
  'death',
  'stagger',
  'knockdown',
  'getup',
  'slam',
  'roar',
  'cast',
  'heal',
  'shoot',
  'chain_pull',
  'grab',
  'throw',
]);

/** Swap the procedural body for Astra's model, if it has loaded. Returns false to keep the fallback. */
export function attachEnemyModel(e: EnemyEntity, file: EnemyModelFile, keep: THREE.Object3D[]): boolean {
  const loaded = ready.get(file);
  if (!loaded) {
    // not there yet: load it for the next spawn
    void load(file);
    return false;
  }
  if (e.model) detachEnemyModel(e);

  const body = cloneSkinned(loaded.gltf.scene) as THREE.Group;
  const scale = (e.height * 0.98) / loaded.height;
  body.scale.setScalar(scale);
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.frustumCulled = false; // skinned bounds don't follow the animation
    }
  });
  const root = new THREE.Group();
  root.add(body);

  const hidden: THREE.Object3D[] = [];
  for (const child of e.mesh.children) {
    if (keep.includes(child)) continue;
    // keep the ground shadow disc
    if ((child as THREE.Mesh).geometry?.type === 'CircleGeometry') continue;
    if (child.visible) {
      child.visible = false;
      hidden.push(child);
    }
  }
  e.mesh.add(root);

  const mixer = new THREE.AnimationMixer(body);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of loaded.gltf.animations) {
    const a = mixer.clipAction(clip);
    if (ONE_SHOT.has(clip.name)) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    actions.set(clip.name, a);
  }
  e.model = { file, root, mixer, actions, current: '', oneShot: 0, lastPos: e.mesh.position.clone(), hidden };
  playEnemyAnim(e, idleName(e));
  return true;
}

export function detachEnemyModel(e: EnemyEntity) {
  const m = e.model;
  if (!m) return;
  m.mixer.stopAllAction();
  e.mesh.remove(m.root);
  for (const h of m.hidden) h.visible = true;
  e.model = undefined;
}

function idleName(e: EnemyEntity): string {
  const a = e.model?.actions;
  if (e.kind === 'boss_voss' && a?.has('levitate')) return 'levitate';
  return 'idle';
}

/** Play a clip by name. One-shots (attack, hit…) run once, then the walk/idle logic resumes. */
export function playEnemyAnim(e: EnemyEntity, name: string, opts: { force?: boolean; speed?: number } = {}) {
  const m = e.model;
  if (!m) return;
  let action = m.actions.get(name);
  // fallbacks for rigs without a clip
  if (!action && name === 'run') action = m.actions.get('walk');
  if (!action && name === 'move') action = m.actions.get('walk');
  if (!action && (name === 'slam' || name === 'cast' || name === 'shoot' || name === 'heal' || name === 'chain_pull'))
    action = m.actions.get('attack_heavy') ?? m.actions.get('attack');
  if (!action) return;
  const key = action.getClip().name;
  if (key === m.current && !opts.force && !ONE_SHOT.has(key)) return;
  if (m.current === 'death') return; // nothing plays after death
  const prev = m.actions.get(m.current);
  action.reset();
  action.timeScale = opts.speed ?? 1;
  action.setEffectiveWeight(1);
  action.play();
  if (prev && prev !== action) action.crossFadeFrom(prev, 0.15, false);
  m.current = key;
  m.oneShot = ONE_SHOT.has(key) ? action.getClip().duration / (opts.speed ?? 1) : 0;
}

/** Per-frame: advance the animation and pick walk / run / idle / stagger from what the enemy is doing. */
export function updateEnemyModel(e: EnemyEntity, dt: number) {
  const m = e.model;
  if (!m) return;
  const frozen = e.st.frozen > 0;
  m.mixer.timeScale = frozen ? 0 : e.st.chill > 0 ? 0.6 : 1;
  m.mixer.update(dt);

  const moved = Math.hypot(e.mesh.position.x - m.lastPos.x, e.mesh.position.z - m.lastPos.z);
  m.lastPos.copy(e.mesh.position);
  if (m.current === 'death') return;
  if (m.oneShot > 0) {
    m.oneShot -= dt;
    return;
  }
  if (e.staggerTimer > 0.25 && m.actions.has('stagger')) {
    playEnemyAnim(e, 'stagger');
    m.oneShot = Math.min(m.oneShot, e.staggerTimer);
    return;
  }
  const speed = dt > 0 ? moved / dt : 0;
  if (e.kind === 'boss_voss' && m.actions.has('levitate')) {
    playEnemyAnim(e, 'levitate');
  } else if (e.kind === 'drone') {
    playEnemyAnim(e, speed > 0.4 ? 'move' : 'idle');
  } else if (speed > 5.5) {
    playEnemyAnim(e, 'run');
  } else if (speed > 0.35) {
    playEnemyAnim(e, 'walk');
  } else if (e.kind === 'sniper' && e.laserMesh?.visible && m.actions.has('aim')) {
    playEnemyAnim(e, 'aim');
  } else {
    playEnemyAnim(e, 'idle');
  }
}
