import * as THREE from 'three';
import { grassTexture } from './visualPass';
import type { PersonModel } from './peopleModels';
import { buildLandmarks, LANDMARKS, type BuiltLandmarks } from './landmarks';
import { NPCS } from '../data/npcs';
import { getContextualQuestForNpc, getNextMainChapter, PROLOGUE_QUEST, QUESTS } from '../data/missions';
import { PLACES } from '../data/places';
import { CITY_RADIUS, expandCity } from './cityExpansion';
import {
  ActiveQuestState,
  NpcDefinition,
  PlayerProgression,
  QuestTargetKind,
} from '../types/game';
import { CityTextures } from './textures';

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export type DestructibleKind =
  | 'crate'
  | 'barrier'
  | 'relay'
  | 'pylon'
  | 'lamp'
  | 'hydrant'
  | 'vehicle';

export interface DestructibleProp {
  id: number;
  kind: DestructibleKind;
  mesh: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  rewardMoney: number;
  rewardXp: number;
  destroyed: boolean;
  debrisColor: number;
  hitFlashTimer: number;
  questTag?: string;
}

export interface TrafficCar {
  mesh: THREE.Group;
  axis: 'x' | 'z';
  laneCoord: number;
  direction: 1 | -1;
  speed: number;
  limit: number;
  /** custom range along the axis (defaults to ±limit) */
  min?: number;
  max?: number;
  /** knocked over by a blast; physics owns it until it respawns */
  wrecked?: boolean;
}

export interface NpcEntity {
  def: NpcDefinition;
  mesh: THREE.Group;
  markerGroup: THREE.Group;
  markerDiamond: THREE.Mesh;
  markerRing: THREE.Mesh;
  markerMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  markerMode: 'none' | 'main' | 'side' | 'objective';
  model?: PersonModel | null;
}

export interface CivilianEntity {
  mesh: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  position: THREE.Vector3;
  waypointA: THREE.Vector3;
  waypointB: THREE.Vector3;
  goingToB: boolean;
  speed: number;
  phase: number;
  cheerTimer: number;
  fleeTimer: number;
  model?: PersonModel | null;
}

export interface CityWorld {
  group: THREE.Group;
  colliders: BuildingCollider[];
  /** road rectangles for the phone map */
  roads: { x: number; z: number; w: number; d: number }[];
  props: DestructibleProp[];
  traffic: TrafficCar[];
  npcs: NpcEntity[];
  civilians: CivilianEntity[];
  clouds: THREE.Group[];
  boats: { mesh: THREE.Group; baseY: number; phase: number }[];
  fountainWater: THREE.Mesh | null;
  spawnDestructibleProp: (
    kind: DestructibleKind,
    x: number,
    z: number,
    questTag?: string,
  ) => DestructibleProp;
  updateNpcMarkers: (
    prog: PlayerProgression,
    activeQuest: ActiveQuestState | null,
  ) => void;
  worldRadius: number;
  landmarks: BuiltLandmarks;
}

let nextPropId = 1;

export function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildNamedNpcMesh(def: NpcDefinition): {
  root: THREE.Group;
  markerGroup: THREE.Group;
  markerDiamond: THREE.Mesh;
  markerRing: THREE.Mesh;
  markerMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
} {
  const root = new THREE.Group();
  root.position.set(def.position.x, 0, def.position.z);
  root.rotation.y = def.yaw;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: def.primaryColor,
    roughness: 0.62,
    metalness: 0.12,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: def.secondaryColor,
    roughness: 0.68,
    metalness: 0.1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    roughness: 0.35,
    metalness: 0.4,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: def.skinTone,
    roughness: 0.62,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: def.hairColor,
    roughness: 0.72,
  });

  // Ground pedestal shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  // Legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.08, 0.78, 7),
      secondaryMat,
    );
    leg.position.set(side * 0.14, 0.4, 0);
    leg.castShadow = true;
    root.add(leg);
  }

  // Torso
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.21, 0.74, 8),
    primaryMat,
  );
  torso.position.y = 1.15;
  torso.castShadow = true;
  root.add(torso);

  // Outfit-specific details
  if (def.outfitStyle === 'bodega') {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.06), secondaryMat);
    apron.position.set(0, 0.96, 0.21);
    root.add(apron);
  } else if (def.outfitStyle === 'officer') {
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
    badge.position.set(0.12, 1.32, 0.24);
    root.add(badge);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.32), secondaryMat);
    belt.position.set(0, 0.84, 0);
    root.add(belt);
  } else if (def.outfitStyle === 'scientist') {
    const coatTail = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.34), primaryMat);
    coatTail.position.set(0, 0.72, -0.02);
    root.add(coatTail);
    const datapad = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.28, 0.04),
      new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#10b981',
        emissiveIntensity: 1.2,
      }),
    );
    datapad.position.set(0.32, 1.18, 0.24);
    datapad.rotation.x = -0.5;
    root.add(datapad);
  } else if (def.outfitStyle === 'harbor' || def.outfitStyle === 'engineer') {
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.36), secondaryMat);
    vest.position.set(0, 1.18, 0);
    root.add(vest);
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.32, 1.44, 0);
  const lMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.62, 6), primaryMat);
  lMesh.position.y = -0.28;
  leftArm.add(lMesh);
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.32, 1.44, 0);
  const rMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.62, 6), primaryMat);
  rMesh.position.y = -0.28;
  rightArm.add(rMesh);
  root.add(rightArm);

  // Head + Hat/Hair
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), skinMat);
  cranium.castShadow = true;
  head.add(cranium);

  if (def.outfitStyle === 'harbor' || def.outfitStyle === 'engineer') {
    const hardhat = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      accentMat,
    );
    hardhat.position.y = 0.04;
    head.add(hardhat);
  } else if (def.outfitStyle === 'officer') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.1, 8), primaryMat);
    cap.position.y = 0.14;
    head.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.18), secondaryMat);
    brim.position.set(0, 0.1, 0.16);
    head.add(brim);
  } else {
    const hair = new THREE.Mesh(new THREE.DodecahedronGeometry(0.19, 0), hairMat);
    hair.position.set(0, 0.08, -0.02);
    hair.scale.set(1.02, 0.68, 1.02);
    head.add(hair);
  }
  root.add(head);

  // Overhead dynamic quest marker
  const markerGroup = new THREE.Group();
  markerGroup.position.set(0, 2.55, 0);
  const markerMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
  const markerDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), markerMat);
  markerDiamond.scale.set(0.75, 1.35, 0.75);
  markerGroup.add(markerDiamond);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
  });
  const markerRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.08, 22), ringMat);
  markerRing.rotation.x = -Math.PI / 2;
  markerRing.position.y = -2.51;
  markerGroup.add(markerRing);
  root.add(markerGroup);

  return {
    root,
    markerGroup,
    markerDiamond,
    markerRing,
    markerMat,
    ringMat,
    leftArm,
    rightArm,
    head,
  };
}

export function buildCivilianMesh(rand: () => number): {
  root: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
} {
  const root = new THREE.Group();
  const shirtPalette = ['#f97316', '#0ea5e9', '#10b981', '#e11d48', '#eab308', '#8b5cf6', '#f8fafc', '#14b8a6'];
  const pantsPalette = ['#1e293b', '#334155', '#475569', '#3f3f46', '#1e3a8a'];
  const skinPalette = ['#f3cfb6', '#e6b89c', '#c68b65', '#9a6238', '#6b4226'];
  const hairPalette = ['#0f172a', '#451a03', '#78350f', '#d97706', '#64748b'];

  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtPalette[Math.floor(rand() * shirtPalette.length)],
    roughness: 0.72,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsPalette[Math.floor(rand() * pantsPalette.length)],
    roughness: 0.78,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinPalette[Math.floor(rand() * skinPalette.length)],
    roughness: 0.65,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairPalette[Math.floor(rand() * hairPalette.length)],
    roughness: 0.75,
  });

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.12, 0.72, 0);
  const lLegM = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), pantsMat);
  lLegM.position.y = -0.36;
  leftLeg.add(lLegM);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.12, 0.72, 0);
  const rLegM = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), pantsMat);
  rLegM.position.y = -0.36;
  rightLeg.add(rLegM);
  root.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.64, 0.24), shirtMat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  root.add(torso);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 1.32, 0);
  const lArmM = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.54, 0.11), shirtMat);
  lArmM.position.y = -0.24;
  leftArm.add(lArmM);
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 1.32, 0);
  const rArmM = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.54, 0.11), shirtMat);
  rArmM.position.y = -0.24;
  rightArm.add(rArmM);
  root.add(rightArm);

  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.155, 0), skinMat);
  head.position.y = 1.56;
  root.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.28), hairMat);
  hair.position.set(0, 1.66, -0.02);
  root.add(hair);

  const scale = 0.92 + rand() * 0.14;
  root.scale.setScalar(scale);

  return { root, leftLeg, rightLeg, leftArm, rightArm };
}

export function buildCityWorld(textures: CityTextures): CityWorld {
  const group = new THREE.Group();
  const colliders: BuildingCollider[] = [];
  const roads: { x: number; z: number; w: number; d: number }[] = [];
  const props: DestructibleProp[] = [];
  const traffic: TrafficCar[] = [];
  const npcs: NpcEntity[] = [];
  const civilians: CivilianEntity[] = [];
  const clouds: THREE.Group[] = [];
  const boats: { mesh: THREE.Group; baseY: number; phase: number }[] = [];
  const rand = seededRandom(2026);
  const worldRadius = CITY_RADIUS;

  // =========================================================================
  // 1. BASE URBAN GROUND + COASTAL BAY OCEAN + HARBORFRONT TIMBER DECK
  // =========================================================================
  const cityGround = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 210),
    new THREE.MeshStandardMaterial({
      map: textures.plazaTileMap,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.set(0, 0, -25);
  cityGround.receiveShadow = true;
  group.add(cityGround);

  // Sparkling coastal turquoise-blue harbor bay (South: z > 66)
  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 180),
    new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      roughness: 0.18,
      metalness: 0.35,
    }),
  );
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(0, -0.75, 145);
  group.add(oceanMesh);

  // Concrete seawall edge along z = 64
  const seawall = new THREE.Mesh(
    new THREE.BoxGeometry(220, 1.4, 3.2),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.82 }),
  );
  seawall.position.set(0, -0.55, 65.5);
  group.add(seawall);

  // Harborfront sunlit timber boardwalk apron (z = 36..66)
  const boardwalk = new THREE.Mesh(
    new THREE.BoxGeometry(190, 0.16, 30),
    new THREE.MeshStandardMaterial({
      map: textures.harborWoodMap,
      roughness: 0.82,
    }),
  );
  boardwalk.position.set(0, 0.02, 51);
  boardwalk.receiveShadow = true;
  group.add(boardwalk);

  // Two wooden finger piers extending over the bay
  for (const pierX of [-24, 24]) {
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.35, 22),
      new THREE.MeshStandardMaterial({
        map: textures.harborWoodMap,
        roughness: 0.85,
      }),
    );
    pier.position.set(pierX, 0.05, 76);
    pier.receiveShadow = true;
    group.add(pier);

    // Timber pilings
    for (const px of [-7, 7]) {
      for (const pz of [69, 76, 84]) {
        const piling = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.36, 2.2, 7),
          new THREE.MeshStandardMaterial({ color: '#6f4e30', roughness: 0.9 }),
        );
        piling.position.set(pierX + px, 0.1, pz);
        group.add(piling);
      }
    }
  }

  // Harborfront Coastal Lighthouse (SW point of bay)
  const lhGroup = new THREE.Group();
  lhGroup.position.set(-54, 0, 74);
  const lhBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 3.8, 7, 10),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 }),
  );
  lhBase.position.y = 3.5;
  lhBase.castShadow = true;
  lhGroup.add(lhBase);
  const lhStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.8, 5.5, 10),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 }),
  );
  lhStripe.position.y = 9.75;
  lhGroup.add(lhStripe);
  const lhTop = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.3, 4.5, 10),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 }),
  );
  lhTop.position.y = 14.75;
  lhGroup.add(lhTop);
  const lhLamp = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.3, 2.0, 10),
    new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fbbf24',
      emissiveIntensity: 1.8,
    }),
  );
  lhLamp.position.y = 17.8;
  lhGroup.add(lhLamp);
  const lhRoof = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 2.4, 10),
    new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45 }),
  );
  lhRoof.position.y = 19.9;
  lhGroup.add(lhRoof);
  group.add(lhGroup);

  // Yellow Dockside Gantry Cranes along Harborfront
  for (const craneX of [4, 42]) {
    const crane = new THREE.Group();
    crane.position.set(craneX, 0, 62);
    const yellowSteel = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.4,
      metalness: 0.55,
    });
    for (const sx of [-2.4, 2.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 15, 0.65), yellowSteel);
      leg.position.set(sx, 7.5, 0);
      leg.castShadow = true;
      crane.add(leg);
    }
    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 18), yellowSteel);
    boom.position.set(0, 15.2, 4.5);
    boom.castShadow = true;
    crane.add(boom);
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.8, 2.4),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35 }),
    );
    cab.position.set(0, 13.8, 2.2);
    crane.add(cab);
    group.add(crane);
  }

  // Stylized bobbing sailboats & harbor tugs on the coastal bay
  const boatCoords: [number, number, number][] = [
    [-40, 88, 0.4],
    [-4, 96, -0.3],
    [40, 92, 0.7],
    [66, 86, -0.8],
  ];
  boatCoords.forEach(([bx, bz, rot], idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, -0.3, bz);
    bGroup.rotation.y = rot;
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.1, 7.2),
      new THREE.MeshStandardMaterial({
        color: idx % 2 === 0 ? '#f8fafc' : '#dc2626',
        roughness: 0.45,
      }),
    );
    hull.position.y = 0.5;
    bGroup.add(hull);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 6.2, 6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1' }),
    );
    mast.position.y = 3.8;
    bGroup.add(mast);
    const sail = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 4.8, 3),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.7 }),
    );
    sail.scale.set(0.16, 1, 1);
    sail.position.set(0, 4.1, 0.6);
    bGroup.add(sail);
    group.add(bGroup);
    boats.push({ mesh: bGroup, baseY: -0.3, phase: idx * 1.4 });
  });

  // =========================================================================
  // 2. SUNLIT MAIN AVENUES (OFFSET BY +0.04 TO PREVENT Z-FIGHTING)
  // =========================================================================
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMap,
    roughness: 0.85,
    metalness: 0.06,
  });
  const roadCrossMat = roadMat.clone();
  roadCrossMat.map = textures.asphaltMap.clone();
  roadCrossMat.map.rotation = Math.PI / 2;
  roadCrossMat.map.center.set(0.5, 0.5);
  roadCrossMat.map.needsUpdate = true;

  // N-S Avenues at x = -48, 0 (south of plaza), +32
  const nsRoads: [number, number, number][] = [
    [-48, -10, 120],
    [0, 22, 34],
    [32, -8, 126],
  ];
  for (const [rx, rz, len] of nsRoads) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(10.5, len), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(rx, 0.045, rz);
    road.receiveShadow = true;
    group.add(road);
    roads.push({ x: rx, z: rz, w: 10.5, d: len });
  }
  // E-W Avenues at z = -26, z = 14, z = 36
  const ewRoads: [number, number, number][] = [
    [0, -26, 168],
    [0, 14, 168],
    [0, 36, 168],
  ];
  for (const [rx, rz, len] of ewRoads) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(len, 10.5), roadCrossMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(rx, 0.055, rz);
    road.receiveShadow = true;
    group.add(road);
    roads.push({ x: rx, z: rz, w: len, d: 10.5 });
  }

  // =========================================================================
  // 3. MIDTOWN CENTRAL SCULPTURE PLAZA (0, 0) — FINALE ARENA
  // =========================================================================
  const plazaRing = new THREE.Mesh(
    new THREE.CylinderGeometry(16.5, 17.0, 0.14, 28),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 }),
  );
  plazaRing.position.set(0, 0.07, 0);
  plazaRing.receiveShadow = true;
  group.add(plazaRing);

  const plazaTrim = new THREE.Mesh(
    new THREE.TorusGeometry(13.5, 0.14, 6, 36),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.65 }),
  );
  plazaTrim.rotation.x = Math.PI / 2;
  plazaTrim.position.set(0, 0.15, 0);
  group.add(plazaTrim);

  // Iconic Genesis Spire Monument in center (small footprint so combat flows around it)
  const monumentBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 2.2, 1.0, 8),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 }),
  );
  monumentBase.position.set(0, 0.5, 0);
  monumentBase.castShadow = true;
  group.add(monumentBase);
  const monumentArc = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.22, 8, 20),
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.25, metalness: 0.75 }),
  );
  monumentArc.position.set(0, 3.6, 0);
  monumentArc.castShadow = true;
  group.add(monumentArc);
  colliders.push({ minX: -2.0, maxX: 2.0, minZ: -2.0, maxZ: 2.0, height: 6.2 });

  // =========================================================================
  // 4. MERIDIAN GREEN PARK DISTRICT (NORTH: z = -34..-84)
  // =========================================================================
  const parkLawn = new THREE.Mesh(
    new THREE.BoxGeometry(82, 0.18, 52),
    new THREE.MeshStandardMaterial({ map: grassTexture(20, 13), roughness: 0.95, name: 'park_grass' }),
  );
  parkLawn.position.set(0, 0.02, -59);
  parkLawn.receiveShadow = true;
  group.add(parkLawn);

  // Stone Fountain Rotunda at (0, -56)
  const fountainOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 6.0, 0.85, 18),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.6 }),
  );
  fountainOuter.position.set(0, 0.45, -56);
  fountainOuter.castShadow = true;
  fountainOuter.receiveShadow = true;
  group.add(fountainOuter);

  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(5.0, 5.0, 0.15, 18),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.25,
    }),
  );
  fountainWater.position.set(0, 0.78, -56);
  group.add(fountainWater);

  const fountainSpire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.95, 2.8, 10),
    new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.48 }),
  );
  fountainSpire.position.set(0, 1.85, -56);
  group.add(fountainSpire);
  colliders.push({ minX: -5.4, maxX: 5.4, minZ: -61.4, maxZ: -50.6, height: 3.2 });

  // Reflecting Pond & Arched Wooden Footbridge at (-20, -68)
  const pond = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 8.5, 0.1, 20),
    new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.15, metalness: 0.3 }),
  );
  pond.scale.set(1.3, 1, 0.72);
  pond.position.set(-20, 0.12, -68);
  group.add(pond);

  const bridgeDeck = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.28, 13.5),
    new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.8 }),
  );
  bridgeDeck.position.set(-20, 0.55, -68);
  group.add(bridgeDeck);

  // Park Timber Gazebo at (24, -68)
  const gazeboBase = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.6, 0.4, 8),
    new THREE.MeshStandardMaterial({ color: '#d6d3cb', roughness: 0.75 }),
  );
  gazeboBase.position.set(24, 0.22, -68);
  group.add(gazeboBase);
  const gazeboRoof = new THREE.Mesh(
    new THREE.ConeGeometry(5.1, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.65 }),
  );
  gazeboRoof.position.set(24, 4.9, -68);
  gazeboRoof.castShadow = true;
  group.add(gazeboRoof);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 3.6, 6),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 }),
    );
    pillar.position.set(24 + Math.cos(a) * 3.7, 2.1, -68 + Math.sin(a) * 3.7);
    group.add(pillar);
  }

  // =========================================================================
  // 5. DISTRICT ARCHITECTURE (OLD BRICK QUARTER, MIDTOWN, INDUSTRIAL RAIL YARD)
  // =========================================================================
  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brickFacadeMap,
    roughness: 0.76,
    metalness: 0.05,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.glassTowerMap,
    roughness: 0.28,
    metalness: 0.42,
  });
  const indMat = new THREE.MeshStandardMaterial({
    map: textures.industrialMetalMap,
    roughness: 0.52,
    metalness: 0.48,
  });

  const addBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    style: 'brick' | 'midtown' | 'industrial' | 'harbor',
    awningColor?: string,
  ) => {
    const mat =
      style === 'brick'
        ? brickMat
        : style === 'midtown'
          ? glassMat
          : style === 'industrial'
            ? indMat
            : new THREE.MeshStandardMaterial({
                color: '#0369a1',
                roughness: 0.55,
                metalness: 0.25,
              });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.set(cx, h * 0.5, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Architectural roofline details
    if (style === 'brick') {
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5),
        new THREE.MeshStandardMaterial({ color: '#e7ddd0', roughness: 0.72 }),
      );
      cornice.position.set(cx, h + 0.25, cz);
      group.add(cornice);

      if (awningColor) {
        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.82, 0.3, 1.9),
          new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.65 }),
        );
        awning.position.set(cx, 3.2, cz + d * 0.5 + 0.9);
        awning.rotation.x = 0.24;
        awning.castShadow = true;
        group.add(awning);
      }
    } else if (style === 'midtown') {
      // Setback upper crown + spire/helipad
      const crownH = Math.max(4, h * 0.28);
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.7, crownH, d * 0.7),
        glassMat,
      );
      crown.position.set(cx, h + crownH * 0.5, cz);
      crown.castShadow = true;
      group.add(crown);

      const trimCap = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.74, 0.4, d * 0.74),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 }),
      );
      trimCap.position.set(cx, h + crownH + 0.2, cz);
      group.add(trimCap);
    } else if (style === 'industrial') {
      const vent = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.2, 2.8, 8),
        new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.6 }),
      );
      vent.position.set(cx - w * 0.2, h + 1.4, cz);
      group.add(vent);
    }

    colliders.push({
      minX: cx - w * 0.5 - 0.35,
      maxX: cx + w * 0.5 + 0.35,
      minZ: cz - d * 0.5 - 0.35,
      maxZ: cz + d * 0.5 + 0.35,
      height: h + 1,
    });
  };

  // --- OLD BRICK QUARTER (SW): Warm neighborhood brownstones + Bell's Corner Market ---
  // Iconic Bell's Corner Market right behind Marcus (-16, 22)
  addBuilding(-24, 24, 11, 10, 9.5, 'brick', '#ea580c');
  // Market neon/sunlit sign board
  const marketSign = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.35, 0.35),
    new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#f59e0b',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    }),
  );
  marketSign.position.set(-24, 4.4, 29.2);
  group.add(marketSign);

  // Neighboring brick storefronts with colorful café awnings
  addBuilding(-38, 24, 11, 10, 11, 'brick', '#0d9488');
  addBuilding(-62, 24, 12, 11, 12.5, 'brick', '#b91c1c');
  addBuilding(-64, 4, 12, 12, 13, 'brick', '#d97706');
  addBuilding(-38, 4, 10, 10, 10.5, 'brick', '#2563eb');
  addBuilding(-62, 42, 12, 10, 9, 'harbor');

  // Café patio umbrellas in Old Brick Quarter
  const umbrellaCoords: [number, number, string][] = [
    [-20, 19, '#ef4444'],
    [-28, 19, '#f59e0b'],
    [-35, 19, '#0ea5e9'],
  ];
  for (const [ux, uz, col] of umbrellaCoords) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6),
      new THREE.MeshStandardMaterial({ color: '#475569' }),
    );
    pole.position.set(ux, 1.15, uz);
    group.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }),
    );
    canopy.position.set(ux, 2.35, uz);
    canopy.castShadow = true;
    group.add(canopy);
  }

  // --- MIDTOWN FINANCIAL CORE (Center/NW): Sunlit Skyscrapers ---
  addBuilding(-62, -16, 13, 13, 30, 'midtown');
  addBuilding(-36, -14, 11, 10, 26, 'midtown');
  addBuilding(-62, -44, 14, 14, 34, 'midtown');
  addBuilding(-62, -68, 14, 14, 28, 'midtown');
  addBuilding(17, -14, 11, 10, 32, 'midtown');
  addBuilding(17, 24, 10, 9, 22, 'midtown');
  // Skybridge linking Midtown towers overhead
  const skybridge = new THREE.Mesh(
    new THREE.BoxGeometry(24, 3.2, 4.2),
    new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      roughness: 0.2,
      metalness: 0.5,
      transparent: true,
      opacity: 0.78,
    }),
  );
  skybridge.position.set(-49, 16.5, -15);
  group.add(skybridge);

  // --- INDUSTRIAL RAIL YARD (EAST: x > 36) ---
  addBuilding(52, 26, 13, 10, 10, 'industrial');
  addBuilding(72, 12, 14, 14, 13, 'industrial');
  addBuilding(74, -40, 14, 14, 12, 'industrial');
  addBuilding(52, -42, 12, 11, 11, 'industrial');

  // Elevated Steel Transit Viaduct running N-S through the Rail Yard (x = 42)
  const viaductMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.5,
    metalness: 0.55,
  });
  const viaductDeck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.85, 110), viaductMat);
  viaductDeck.position.set(42, 7.6, -12);
  viaductDeck.castShadow = true;
  group.add(viaductDeck);
  for (let vz = -56; vz <= 36; vz += 18) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.6, 1.4), viaductMat);
    pier.position.set(42, 3.8, vz);
    pier.castShadow = true;
    group.add(pier);
    colliders.push({
      minX: 41.1,
      maxX: 42.9,
      minZ: vz - 0.9,
      maxZ: vz + 0.9,
      height: 8.2,
    });
  }

  // Industrial Water Tower & Silos at (76, -8)
  for (const [sx, sz] of [
    [76, -6],
    [76, -16],
  ]) {
    const silo = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.4, 11, 12),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.5 }),
    );
    silo.position.set(sx, 5.5, sz);
    silo.castShadow = true;
    group.add(silo);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 }),
    );
    dome.position.set(sx, 11, sz);
    group.add(dome);
    colliders.push({ minX: sx - 3.6, maxX: sx + 3.6, minZ: sz - 3.6, maxZ: sz + 3.6, height: 14 });
  }

  // =========================================================================
  // 6. INSTANCED STYLIZED TREES (MERIDIAN GREEN + STREET BOULEVARDS)
  // =========================================================================
  const treeSpots: [number, number, number][] = [
    // Meridian Green Park clusters
    [-34, -40, 1.2], [-26, -42, 1.05], [-12, -38, 1.15], [14, -38, 1.1], [28, -40, 1.25],
    [-36, -56, 1.3], [-32, -74, 1.15], [-8, -76, 1.25], [10, -76, 1.1], [34, -52, 1.2],
    [35, -72, 1.15], [-16, -50, 1.0], [18, -50, 1.1],
    // Old Brick Quarter & Midtown sidewalk trees
    [-12, 8, 0.95], [-30, 10, 0.9], [-12, 30, 0.95], [12, 8, 1.0],
    [-16, -20, 0.95], [12, -20, 0.95], [-40, 32, 0.9], [20, 32, 0.9],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.34, 2.5, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 });
  const crownGeo = new THREE.DodecahedronGeometry(1.75, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: '#3f9443', roughness: 0.85 });

  // keep doorsteps clear: no tree within 8 m of a door you can use
  for (let i = treeSpots.length - 1; i >= 0; i--) {
    const [tx, tz] = treeSpots[i];
    if (PLACES.some((p) => Math.hypot(tx - p.door.x, tz - p.door.z) < 8)) treeSpots.splice(i, 1);
  }
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeSpots.length);
  trunkInst.castShadow = true;
  crownInst.castShadow = true;

  const dummy = new THREE.Object3D();
  treeSpots.forEach(([tx, tz, sc], i) => {
    dummy.position.set(tx, 1.25 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 3.4 * sc, tz);
    dummy.scale.set(sc * 1.05, sc * 1.15, sc * 1.05);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // =========================================================================
  // 7. DRIFTING LOW-POLY SUNLIT CLOUDS OVERHEAD
  // =========================================================================
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    metalness: 0,
  });
  for (let i = 0; i < 10; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.2 + (p === 1 ? 1.5 : 0), 0),
        cloudMat,
      );
      puff.position.set((p - 1) * 3.4, p === 1 ? 1.1 : 0, (p % 2) * 1.6);
      puff.scale.set(1.3, 0.72, 1.0);
      cloud.add(puff);
    }
    cloud.position.set(
      (rand() - 0.5) * 180,
      46 + rand() * 14,
      (rand() - 0.5) * 160,
    );
    group.add(cloud);
    clouds.push(cloud);
  }

  // =========================================================================
  // 8. DESTRUCTIBLE PROPS FACTORY + WORLD SCATTER
  // =========================================================================
  const spawnDestructibleProp = (
    kind: DestructibleKind,
    x: number,
    z: number,
    questTag?: string,
  ): DestructibleProp => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    let radius = 1.0;
    let height = 1.4;
    let hp = 45;
    let rewardMoney = 16;
    let rewardXp = 12;
    let debrisColor = 0xf59e0b;

    if (kind === 'crate') {
      radius = 1.05;
      height = 1.3;
      hp = 40;
      rewardMoney = 20;
      rewardXp = 14;
      debrisColor = 0xd97706;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 1.25, 1.35),
        new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.65 }),
      );
      box.position.y = 0.625;
      box.castShadow = true;
      root.add(box);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(1.42, 0.18, 1.42),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 }),
      );
      band.position.y = 0.625;
      root.add(band);
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.18, 0.42),
        new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#f59e0b',
          emissiveIntensity: 1.4,
        }),
      );
      beacon.position.y = 1.32;
      root.add(beacon);
    } else if (kind === 'barrier') {
      radius = 1.45;
      height = 1.25;
      hp = 65;
      rewardMoney = 24;
      rewardXp = 18;
      debrisColor = 0x94a3b8;
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.15, 0.72),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.8 }),
      );
      wall.position.y = 0.58;
      wall.castShadow = true;
      root.add(wall);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.64, 0.24, 0.76),
        new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.5 }),
      );
      stripe.position.y = 0.92;
      root.add(stripe);
    } else if (kind === 'relay') {
      radius = 1.25;
      height = 4.2;
      hp = 115;
      rewardMoney = 55;
      rewardXp = 45;
      debrisColor = 0xef4444;
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.1, 1.4),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.6 }),
      );
      base.position.y = 0.55;
      base.castShadow = true;
      root.add(base);
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7),
        new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.6 }),
      );
      mast.position.y = 2.6;
      root.add(mast);
      const emitter = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#ef4444',
          emissiveIntensity: 2.0,
        }),
      );
      emitter.position.y = 4.25;
      root.add(emitter);
    } else if (kind === 'pylon') {
      // Boss Shield Pylon — glowing blue energy spire that protects Krell & Voss!
      radius = 1.35;
      height = 4.6;
      hp = 130;
      rewardMoney = 45;
      rewardXp = 40;
      debrisColor = 0x38bdf8;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.25, 1.0, 8),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 }),
      );
      base.position.y = 0.5;
      base.castShadow = true;
      root.add(base);
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 3.1, 8),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 2.2,
          roughness: 0.15,
        }),
      );
      core.position.y = 2.55;
      root.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.82, 0.08, 6, 16),
        new THREE.MeshStandardMaterial({
          color: '#bae6fd',
          emissive: '#38bdf8',
          emissiveIntensity: 1.8,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 3.2;
      root.add(ring);
    } else if (kind === 'lamp') {
      radius = 0.55;
      height = 4.6;
      hp = 30;
      rewardMoney = 8;
      rewardXp = 6;
      debrisColor = 0x64748b;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.13, 4.5, 6),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.6 }),
      );
      pole.position.y = 2.25;
      root.add(pole);
      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 6),
        new THREE.MeshStandardMaterial({
          color: '#fef08a',
          emissive: '#fde047',
          emissiveIntensity: 1.1,
        }),
      );
      globe.position.y = 4.6;
      root.add(globe);
    } else if (kind === 'hydrant') {
      radius = 0.5;
      height = 0.9;
      hp = 25;
      rewardMoney = 10;
      rewardXp = 6;
      debrisColor = 0xef4444;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.24, 0.78, 8),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 }),
      );
      body.position.y = 0.39;
      root.add(body);
    } else {
      // Parked destructible vehicle
      radius = 1.85;
      height = 1.5;
      hp = 110;
      rewardMoney = 30;
      rewardXp = 22;
      const carColors = [0xef4444, 0x2563eb, 0xf59e0b, 0x10b981, 0xf8fafc];
      debrisColor = carColors[Math.floor(rand() * carColors.length)];
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.72, 3.7),
        new THREE.MeshStandardMaterial({ color: debrisColor, roughness: 0.35, metalness: 0.4 }),
      );
      chassis.position.y = 0.55;
      chassis.castShadow = true;
      root.add(chassis);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.62, 1.95),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.5 }),
      );
      cabin.position.set(0, 1.15, -0.15);
      root.add(cabin);
    }

    group.add(root);
    const prop: DestructibleProp = {
      id: nextPropId++,
      kind,
      mesh: root,
      position: new THREE.Vector3(x, 0, z),
      radius,
      height,
      hp,
      maxHp: hp,
      rewardMoney,
      rewardXp,
      destroyed: false,
      debrisColor,
      hitFlashTimer: 0,
      questTag,
    };
    props.push(prop);
    return prop;
  };

  // Ambient city props (crates, hydrants, street lamps, parked cars)
  const lampSpots: [number, number][] = [
    [-10, 8], [-10, 22], [-30, 18], [10, 8], [10, 22],
    [-10, -20], [10, -20], [26, 8], [26, 22], [-18, 42], [18, 42],
  ];
  lampSpots.forEach(([lx, lz]) => spawnDestructibleProp('lamp', lx, lz));

  const ambientCrates: [number, number][] = [
    [-16, 48], [14, 52], [32, 52], [50, 4], [54, -18], [-32, 30],
  ];
  ambientCrates.forEach(([cx, cz]) => spawnDestructibleProp('crate', cx, cz));

  const parkedCars: [number, number][] = [
    [-16, 10], [-36, 18], [16, 10], [26, 30], [-28, -22], [18, -32],
  ];
  parkedCars.forEach(([vx, vz]) => spawnDestructibleProp('vehicle', vx, vz));

  // =========================================================================
  // 9. ANIMATED TRAFFIC CARS
  // =========================================================================
  const trafficConfigs: { axis: 'x' | 'z'; lane: number; dir: 1 | -1; speed: number; col: string; start: number }[] = [
    { axis: 'x', lane: 11.8, dir: 1, speed: 12, col: '#2563eb', start: -50 },
    { axis: 'x', lane: 16.2, dir: -1, speed: 13, col: '#f59e0b', start: 42 },
    { axis: 'x', lane: -23.8, dir: 1, speed: 14, col: '#10b981', start: -20 },
    { axis: 'x', lane: -28.2, dir: -1, speed: 11, col: '#e11d48', start: 35 },
    { axis: 'z', lane: 29.8, dir: 1, speed: 12.5, col: '#f8fafc', start: -35 },
    { axis: 'z', lane: 34.2, dir: -1, speed: 13.5, col: '#0ea5e9', start: 25 },
    { axis: 'z', lane: -45.8, dir: 1, speed: 11.5, col: '#a855f7', start: -30 },
  ];

  for (const cfg of trafficConfigs) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.7, 3.6),
      new THREE.MeshStandardMaterial({ color: cfg.col, roughness: 0.32, metalness: 0.42 }),
    );
    body.position.y = 0.55;
    body.castShadow = true;
    car.add(body);
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.58, 1.85),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.5 }),
    );
    cabin.position.set(0, 1.12, -0.15);
    car.add(cabin);
    const hlMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    for (const sx of [-0.6, 0.6]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
      hl.position.set(sx, 0.62, 1.82);
      car.add(hl);
    }

    if (cfg.axis === 'x') {
      car.position.set(cfg.start, 0.05, cfg.lane);
      car.rotation.y = cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      car.position.set(cfg.lane, 0.05, cfg.start);
      car.rotation.y = cfg.dir > 0 ? 0 : Math.PI;
    }
    group.add(car);
    traffic.push({
      mesh: car,
      axis: cfg.axis,
      laneCoord: cfg.lane,
      direction: cfg.dir,
      speed: cfg.speed,
      limit: 78,
    });
  }

  // =========================================================================
  // 10. NAMED STORY & DISTRICT NPCs
  // =========================================================================
  for (const def of NPCS) {
    const built = buildNamedNpcMesh(def);
    group.add(built.root);
    npcs.push({
      def,
      mesh: built.root,
      markerGroup: built.markerGroup,
      markerDiamond: built.markerDiamond,
      markerRing: built.markerRing,
      markerMat: built.markerMat,
      ringMat: built.ringMat,
      leftArm: built.leftArm,
      rightArm: built.rightArm,
      head: built.head,
      markerMode: 'none',
    });
  }

  const updateNpcMarkers = (
    prog: PlayerProgression,
    activeQuest: ActiveQuestState | null,
  ) => {
    const nextMain = getNextMainChapter(prog);
    const activeTargetNpcIds = new Set<string>();
    if (activeQuest && !activeQuest.completed) {
      for (const obj of activeQuest.objectives) {
        if (obj.targetKind === 'talk_npc' && obj.targetNpcId && obj.current < obj.required) {
          activeTargetNpcIds.add(obj.targetNpcId);
        }
      }
    }

    for (const npc of npcs) {
      const shown = prog.completedMainChapters >= (npc.def.appearsAfterChapter ?? 0) && (prog.prologueDone || !npc.def.appearsAfterChapter);
      npc.mesh.visible = shown;
      if (!shown) {
        npc.markerMode = 'none';
        npc.markerGroup.visible = false;
        continue;
      }
      if (activeTargetNpcIds.has(npc.def.id)) {
        npc.markerMode = 'objective';
        npc.markerGroup.visible = true;
        npc.markerMat.color.set('#10b981');
        npc.ringMat.color.set('#10b981');
      } else if (
        prog.prologueDone &&
        nextMain &&
        nextMain.giverNpcId === npc.def.id &&
        activeQuest?.questId !== nextMain.id
      ) {
        npc.markerMode = 'main';
        npc.markerGroup.visible = true;
        npc.markerMat.color.set('#f59e0b');
        npc.ringMat.color.set('#f59e0b');
      } else {
        const contextual = getContextualQuestForNpc(
          npc.def.id,
          prog,
          activeQuest?.questId ?? null,
        );
        if (contextual && contextual.category === 'secondary') {
          npc.markerMode = 'side';
          npc.markerGroup.visible = true;
          npc.markerMat.color.set('#06b6d4');
          npc.ringMat.color.set('#06b6d4');
        } else {
          npc.markerMode = 'none';
          npc.markerGroup.visible = false;
        }
      }
    }
  };

  // =========================================================================
  // 11. 28 STROLLING ANIMATED CIVILIANS ACROSS DISTRICTS
  // =========================================================================
  const civRoutes: [number, number, number, number][] = [
    // Old Brick Quarter sidewalks
    [-14, 19, -32, 19], [-18, 29, -34, 29], [-12, 8, -28, 8], [-22, 6, -22, 20],
    [-34, 10, -34, 26], [-15, 24, -15, 34],
    // Harborfront Boardwalk strollers
    [-32, 46, 8, 46], [-12, 54, 34, 54], [-24, 60, 12, 60], [18, 46, 48, 46],
    [-24, 66, -24, 82], [24, 66, 24, 82],
    // Midtown Plaza commuters
    [-12, -8, 12, -8], [-12, 6, 12, 6], [-10, -16, -26, -16], [10, -16, 26, -16],
    [-18, -6, -18, 6], [14, -6, 14, 6],
    // Meridian Green park visitors
    [-24, -46, 24, -46], [-14, -56, -14, -72], [14, -56, 14, -72],
    [-20, -60, -20, -76], [8, -42, 26, -62], [-28, -44, -8, -50],
    // Industrial Rail Yard workers
    [46, 4, 46, 22], [48, -12, 62, -12], [38, 18, 56, 18], [46, -28, 62, -28],
  ];

  civRoutes.forEach(([ax, az, bx, bz], idx) => {
    const built = buildCivilianMesh(rand);
    const t = rand();
    const startX = ax + (bx - ax) * t;
    const startZ = az + (bz - az) * t;
    built.root.position.set(startX, 0, startZ);
    group.add(built.root);
    civilians.push({
      mesh: built.root,
      leftLeg: built.leftLeg,
      rightLeg: built.rightLeg,
      leftArm: built.leftArm,
      rightArm: built.rightArm,
      position: new THREE.Vector3(startX, 0, startZ),
      waypointA: new THREE.Vector3(ax, 0, az),
      waypointB: new THREE.Vector3(bx, 0, bz),
      goingToB: idx % 2 === 0,
      speed: 2.1 + rand() * 0.9,
      phase: rand() * Math.PI * 2,
      cheerTimer: 0,
      fleeTimer: 0,
    });
  });

  // =========================================================================
  // 12. THE WIDER CITY: street grid, dense blocks, skyline, traffic, crowds
  // =========================================================================
  // places with a building of their own
  const placeBuildings: { x: number; z: number; r: number }[] = [];
  for (const p of PLACES) {
    const b = p.building;
    if (!b) continue;
    const fx = Math.sin(p.door.yaw);
    const fz = Math.cos(p.door.yaw);
    const cx = p.door.x - fx * (b.d / 2 + 0.4);
    const cz = p.door.z - fz * (b.d / 2 + 0.4);
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = p.door.yaw;
    const wallMat = new THREE.MeshStandardMaterial({ map: textures.glassTowerMap.clone(), color: b.color, roughness: 0.35, metalness: 0.3 });
    wallMat.map!.repeat.set(b.w / 8, b.h / 8);
    wallMat.map!.needsUpdate = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
    body.position.y = b.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    // glowing base band and entrance canopy
    const accent = new THREE.MeshStandardMaterial({ color: b.signColor, emissive: b.signColor, emissiveIntensity: 0.6 });
    const band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, 0.5, b.d + 0.2), accent);
    band.position.y = 4.6;
    g.add(band);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 2.2), accent);
    canopy.position.set(0, 3.4, b.d / 2 + 1.1);
    g.add(canopy);
    // sign
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = b.signColor;
    ctx.font = 'bold 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.sign, 256, 50);
    const signTex = new THREE.CanvasTexture(c);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 1.9),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.9 }),
    );
    sign.position.set(0, 6.4, b.d / 2 + 0.06);
    g.add(sign);
    group.add(g);
    const hw = Math.abs(fx) > 0.5 ? b.d / 2 : b.w / 2;
    const hd = Math.abs(fx) > 0.5 ? b.w / 2 : b.d / 2;
    colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, height: b.h });
    placeBuildings.push({ x: cx, z: cz, r: Math.max(b.w, b.d) / 2 + 2 });
  }

  const protectedSpots: { x: number; z: number; r: number }[] = [
    ...placeBuildings,
    ...NPCS.map((n) => ({ x: n.position.x, z: n.position.z, r: 5 })),
    ...PLACES.map((p) => ({ x: p.door.x, z: p.door.z, r: 4 })),
    // keep a clear path from each door to the street
    ...PLACES.flatMap((p) => [6, 11].map((k) => ({ x: p.door.x + Math.sin(p.door.yaw) * k, z: p.door.z + Math.cos(p.door.yaw) * k, r: 3 }))),
    ...LANDMARKS.map((l) => ({ x: l.x, z: l.z, r: l.r })),
    ...[PROLOGUE_QUEST, ...QUESTS].flatMap((q) => q.steps.map((s) => ({ x: s.waypoint.x, z: s.waypoint.z, r: 8 }))),
  ];
  const landmarks = buildLandmarks(group, colliders);
  expandCity({ group, colliders, roads, traffic, civilians, rand, textures, protectedSpots, buildCivilian: buildCivilianMesh });

  return {
    group,
    colliders,
    roads,
    props,
    traffic,
    npcs,
    civilians,
    clouds,
    boats,
    fountainWater,
    spawnDestructibleProp,
    updateNpcMarkers,
    worldRadius,
    landmarks,
  };
}

export function isDestructibleTargetKind(
  kind: QuestTargetKind,
): kind is Extract<QuestTargetKind, DestructibleKind> {
  return (
    kind === 'crate' ||
    kind === 'barrier' ||
    kind === 'relay' ||
    kind === 'pylon' ||
    kind === 'vehicle'
  );
}
