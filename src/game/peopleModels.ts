/**
 * Astra's rigged people (public/models/people): 10 civilians and the story cast.
 * The procedural body built in cityWorld / interiors stays as the fallback until a file loads.
 */
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const BASE = `${import.meta.env.BASE_URL}models/people/`;

export const CIV_FILES = ['civ_01', 'civ_02', 'civ_03', 'civ_04', 'civ_05', 'civ_06', 'civ_07', 'civ_08', 'civ_09', 'civ_10'];
export const CAST_FILES = ['marcus', 'vance', 'rosa', 'thorne', 'dev', 'kai', 'jules', 'silk', 'officer', 'clerk'];

/** story NPC id → model file */
export const NPC_MODEL: Record<string, string> = {
  npc_marcus: 'marcus',
  npc_vance: 'vance',
  npc_rosa: 'rosa',
  npc_thorne: 'thorne',
  npc_dev: 'dev',
  npc_kai: 'kai',
  npc_jules: 'jules',
  npc_silk: 'silk',
};

const ONE_SHOT = new Set(['hit', 'death', 'cheer']);

interface Loaded {
  gltf: GLTF;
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
        const l = { gltf, height: Math.max(0.3, box.max.y - box.min.y) };
        ready.set(file, l);
        return l;
      })
      .catch(() => {
        ready.set(file, null);
        return null;
      });
    pending.set(file, p);
  }
  return p;
}

export function preloadPeopleModels(): Promise<void> {
  return Promise.all([...CIV_FILES, ...CAST_FILES].map(load)).then(() => undefined);
}

export interface PersonModel {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: string;
}

/**
 * Put a person model inside `holder` (the procedural body's group) and hide the procedural parts,
 * except the objects in `keep` and the ground shadow disc. Returns null if the file isn't loaded.
 */
export function attachPerson(holder: THREE.Group, file: string, height: number, keep: THREE.Object3D[] = []): PersonModel | null {
  const l = ready.get(file);
  if (!l) return null;
  const body = cloneSkinned(l.gltf.scene) as THREE.Group;
  body.scale.setScalar(height / l.height);
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.frustumCulled = false;
      // the phone prop is only for the filming clip
      if (o.name.toLowerCase().includes('phone')) o.visible = false;
    }
  });
  for (const c of holder.children) {
    if (keep.includes(c)) continue;
    if ((c as THREE.Mesh).geometry?.type === 'CircleGeometry') continue;
    c.visible = false;
  }
  const root = new THREE.Group();
  root.add(body);
  holder.add(root);
  const mixer = new THREE.AnimationMixer(body);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of l.gltf.animations) {
    const a = mixer.clipAction(clip);
    if (ONE_SHOT.has(clip.name)) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    actions.set(clip.name, a);
  }
  const pm: PersonModel = { root, mixer, actions, current: '' };
  playPerson(pm, 'idle');
  // stagger idle loops so crowds don't move in sync
  mixer.update(Math.random() * 2);
  return pm;
}

export function playPerson(pm: PersonModel, name: string, speed = 1) {
  const a = pm.actions.get(name) ?? (name === 'cower' || name === 'flee' ? pm.actions.get('run') : undefined);
  if (!a) return;
  const key = a.getClip().name;
  if (key === pm.current) {
    a.timeScale = speed;
    return;
  }
  const prev = pm.actions.get(pm.current);
  a.reset();
  a.timeScale = speed;
  a.play();
  if (prev) a.crossFadeFrom(prev, 0.2, false);
  pm.current = key;
  // show the phone only while filming
  pm.root.traverse((o) => {
    if (o.name.toLowerCase().includes('phone')) o.visible = key === 'phone_film';
  });
}
