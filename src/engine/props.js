import * as THREE from 'three';
import {
  createTeaCafeSignTexture,
  createAwningTexture,
  createVendingMachineTexture
} from './textures.js';

export const PASSENGER_STYLES = [
  { id: 'none', name: 'Solo Drive', desc: 'No passenger' },
  { id: 'elena', name: 'Elena', desc: 'Racing Jacket · Brunette', jacket: '#8f242c', scarf: '#e6ded3', hair: '#2a1d17', skin: '#e8c2a6', hairStyle: 'ponytail' },
  { id: 'yuki', name: 'Yuki', desc: 'Tokyo Hoodie · Sleek Bob', jacket: '#d98da8', scarf: '#252b38', hair: '#15161a', skin: '#f0d2bc', hairStyle: 'bob' },
  { id: 'sofia', name: 'Sofia', desc: 'Evening Chic · Chestnut', jacket: '#233c36', scarf: '#d6bc8b', hair: '#4a2b1c', skin: '#e5bc9c', hairStyle: 'long' }
];

// ═══════════════════════ STYLIZED 3D PASSENGER CO-DRIVER ═══════════════════════
export function createPassenger(styleId = 'none', cockpitPos = [0.34, 1.05, 0.06], useLight = true) {
  const root = new THREE.Group();
  root.name = 'passenger_root';
  const def = PASSENGER_STYLES.find((p) => p.id === styleId);
  if (!def || def.id === 'none') {
    root.visible = false;
    return { root, update() {} };
  }

  // Passenger sits on RIGHT side of car (-X when driver is +X and car faces +Z)
  const px = -cockpitPos[0];
  root.position.set(px, 0.42, cockpitPos[2] + 0.14);

  const skinMat = new THREE.MeshStandardMaterial({ color: def.skin, roughness: 0.62, metalness: 0.02 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: def.jacket, roughness: 0.52, metalness: 0.12 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: def.scarf, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: def.hair, roughness: 0.46, metalness: 0.08 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.75 });

  const swayGrp = new THREE.Group();
  root.add(swayGrp);

  // Seated hips & thighs
  const hip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.24), pantsMat);
  hip.position.set(0, 0.06, 0.02);
  swayGrp.add(hip);
  [-0.08, 0.08].forEach((lx) => {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.34, 10), pantsMat);
    thigh.rotation.x = Math.PI / 2 - 0.1;
    thigh.position.set(lx, 0.08, 0.22);
    swayGrp.add(thigh);
  });

  // Sculpted torso jacket
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.38, 12), jacketMat);
  torso.scale.set(1.22, 1, 0.76);
  torso.position.set(0, 0.29, 0.0);
  torso.rotation.x = -0.10;
  swayGrp.add(torso);

  // Cozy scarf collar
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.028, 8, 16), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.48, 0.01);
  swayGrp.add(scarf);

  // Relaxed shoulders & arms
  [-0.16, 0.16].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.28, 10), jacketMat);
    arm.position.set(ax, 0.32, 0.06);
    arm.rotation.set(0.55, 0, ax > 0 ? -0.22 : 0.22);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), skinMat);
    hand.position.set(ax * 0.72, 0.20, 0.17);
    swayGrp.add(arm, hand);
  });

  // Head pivot for realistic cornering/driver-glance animation
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.56, 0.01);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.09, 10), skinMat);
  neck.position.set(0, -0.04, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  headPivot.add(neck, head);

  // Stylish hair silhouette
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.098, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.position.set(0, 0.012, -0.01);
  hairCap.rotation.x = -0.25;
  headPivot.add(hairCap);

  if (def.hairStyle === 'ponytail') {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.044, 0.18, 10), hairMat);
    tail.position.set(0, -0.02, -0.10);
    tail.rotation.x = 0.5;
    headPivot.add(tail);
  } else if (def.hairStyle === 'bob') {
    [-0.078, 0.078].forEach((hx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.14, 0.11), hairMat);
      side.position.set(hx, -0.02, -0.01);
      headPivot.add(side);
    });
  } else {
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.092, 0.24, 12), hairMat);
    back.scale.set(1.15, 1, 0.55);
    back.position.set(0, -0.08, -0.06);
    headPivot.add(back);
  }

  // Subtle dark eyes + tasteful aviator sunglasses
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.1, metalness: 0.85 });
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.02), glassMat);
  shades.position.set(0, 0.012, 0.082);
  headPivot.add(shades);

  // Subtle warm cabin light accent (optional for low-end PCs)
  if (useLight) {
    const cabinGlow = new THREE.PointLight(0xffdfba, 0.55, 1.5, 2);
    cabinGlow.position.set(-0.08, 0.65, 0.28);
    root.add(cabinGlow);
  }

  swayGrp.add(headPivot);

  function update(time, roll, pitch) {
    swayGrp.rotation.z = -roll * 0.6;
    swayGrp.rotation.x = pitch * 0.5;
    // Gentle lively glance toward the road & occasionally toward the driver!
    headPivot.rotation.y = Math.sin(time * 0.65) * 0.26 + 0.14;
    headPivot.rotation.x = Math.sin(time * 1.1) * 0.04;
  }

  return { root, update };
}

// ═══════════════════════ ANIMATED ROADSIDE WILDLIFE ═══════════════════════
export function createAnimal(type = 'deer') {
  const grp = new THREE.Group();
  let headRef = null;
  let tailRef = null;

  if (type === 'deer') {
    const coat = new THREE.MeshStandardMaterial({ color: 0x8d633c, roughness: 0.86 });
    const belly = new THREE.MeshStandardMaterial({ color: 0xdccbb2, roughness: 0.9 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0x5c4c3a, roughness: 0.8 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.30, 1.25, 12), coat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.96, 0);
    body.castShadow = true;
    grp.add(body);

    const legGeo = new THREE.CylinderGeometry(0.055, 0.042, 0.92, 8);
    [[-0.2, 0.46, 0.42], [0.2, 0.46, 0.42], [-0.2, 0.46, -0.42], [0.2, 0.46, -0.42]].forEach(([x, y, z]) => {
      const l = new THREE.Mesh(legGeo, coat);
      l.position.set(x, y, z);
      grp.add(l);
    });

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), belly);
    tail.position.set(0, 1.04, -0.66);
    grp.add(tail);
    tailRef = tail;

    const neck = new THREE.Group();
    neck.position.set(0, 1.08, 0.56);
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.58, 10), coat);
    neckMesh.position.set(0, 0.25, 0.12);
    neckMesh.rotation.x = 0.45;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.40), coat);
    head.position.set(0, 0.52, 0.32);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1e1a18 }));
    nose.position.set(0, 0.50, 0.52);
    // Antlers
    [-0.12, 0.12].forEach((ax) => {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.42, 6), antlerMat);
      stem.position.set(ax, 0.78, 0.22);
      stem.rotation.set(-0.2, 0, ax > 0 ? -0.45 : 0.45);
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 6), antlerMat);
      fork.position.set(ax * 1.6, 0.88, 0.28);
      fork.rotation.set(0.5, 0, ax > 0 ? -0.2 : 0.2);
      neck.add(stem, fork);
    });
    neck.add(neckMesh, head, nose);
    grp.add(neck);
    headRef = neck;
  } else if (type === 'fox' || type === 'shiba') {
    const isShiba = type === 'shiba';
    const furColor = isShiba ? 0xc98a45 : 0xb85224;
    const coat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.82 });
    const white = new THREE.MeshStandardMaterial({ color: 0xefe9de, roughness: 0.86 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.78), coat);
    body.position.set(0, 0.46, 0);
    grp.add(body);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.30), white);
    chest.position.set(0, 0.40, 0.28);
    grp.add(chest);

    const legGeo = new THREE.CylinderGeometry(0.045, 0.036, 0.34, 8);
    [[-0.13, 0.17, 0.26], [0.13, 0.17, 0.26], [-0.13, 0.17, -0.26], [0.13, 0.17, -0.26]].forEach(([x, y, z]) => {
      const l = new THREE.Mesh(legGeo, isShiba ? white : coat);
      l.position.set(x, y, z);
      grp.add(l);
    });

    const head = new THREE.Group();
    head.position.set(0, 0.62, 0.40);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), coat);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.18), white);
    snout.position.set(0, -0.05, 0.18);
    [-0.09, 0.09].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 4), coat);
      ear.position.set(ex, 0.16, 0);
      head.add(ear);
    });
    head.add(skull, snout);
    grp.add(head);
    headRef = head;

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.50, 8), coat);
    tail.position.set(0, isShiba ? 0.64 : 0.48, -0.48);
    tail.rotation.x = isShiba ? -0.65 : 1.15;
    if (!isShiba) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), white);
      tip.position.set(0, -0.24, 0);
      tail.add(tip);
    }
    grp.add(tail);
    tailRef = tail;
  } else {
    // Graceful white Crane
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), white);
    body.scale.set(0.85, 0.72, 1.35);
    body.position.set(0, 0.88, 0);
    grp.add(body);
    [-0.09, 0.09].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.78, 6), dark);
      leg.position.set(lx, 0.39, 0);
      grp.add(leg);
    });
    const neck = new THREE.Group();
    neck.position.set(0, 1.0, 0.24);
    const nMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.52, 8), white);
    nMesh.position.set(0, 0.24, 0.06);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.20, 6), new THREE.MeshStandardMaterial({ color: 0xe68b2e }));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.50, 0.18);
    neck.add(nMesh, beak);
    grp.add(neck);
    headRef = neck;
  }

  const phase = Math.random() * Math.PI * 2;
  return {
    grp,
    type,
    update(time) {
      if (headRef) headRef.rotation.y = Math.sin(time * 1.4 + phase) * 0.28;
      if (tailRef && (type === 'fox' || type === 'shiba')) {
        tailRef.rotation.z = Math.sin(time * 5.2 + phase) * 0.25;
      }
      grp.position.y += 0; // animated externally on spawn ground
    }
  };
}

// ═══════════════════════ COZY GLOWING ROADSIDE TEA CAFÉ ═══════════════════════
export function createTeaCafe(isTokyo = false, useDynamicLight = false) {
  const grp = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({ color: isTokyo ? 0x452d1f : 0x5c422c, roughness: 0.85 });
  const darkRoofMat = new THREE.MeshStandardMaterial({ color: isTokyo ? 0x1d2026 : 0x3b2c20, roughness: 0.72 });
  const awningMat = new THREE.MeshStandardMaterial({
    map: createAwningTexture(isTokyo ? '#a82222' : '#962f26', isTokyo ? '#2b1c1c' : '#f2e8d4'),
    roughness: 0.8,
    side: THREE.DoubleSide
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: createTeaCafeSignTexture(isTokyo),
    emissive: isTokyo ? 0xff7744 : 0xf4b631,
    emissiveIntensity: 0.85,
    roughness: 0.35
  });

  // Base timber deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 3.4), woodMat);
  deck.position.set(0, 0.09, 0);
  grp.add(deck);

  // Back wall & counter
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.5, 0.22), woodMat);
  backWall.position.set(0, 1.35, -1.35);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.96, 0.85), woodMat);
  counter.position.set(0, 0.66, 0.55);
  grp.add(backWall, counter);

  // Corner posts
  [[-2.45, -1.3], [2.45, -1.3], [-2.45, 0.9], [2.45, 0.9]].forEach(([x, z]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.75, 0.16), darkRoofMat);
    post.position.set(x, 1.48, z);
    grp.add(post);
  });

  // Slanted cozy roof + striped awning
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.20, 3.8), darkRoofMat);
  roof.position.set(0, 2.86, -0.15);
  roof.rotation.x = 0.14;
  grp.add(roof);

  const awning = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.25), awningMat);
  awning.position.set(0, 2.28, 1.55);
  awning.rotation.x = 0.72;
  grp.add(awning);

  // Glowing signboard on roof edge
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.82, 0.14), signMat);
  sign.position.set(0, 3.28, 1.15);
  grp.add(sign);

  // Warm glowing hanging lanterns (Red Chochin in Tokyo, Warm Amber Edison in Italy!)
  const lanternMat = new THREE.MeshStandardMaterial({
    color: isTokyo ? 0xff3b24 : 0xffca66,
    emissive: isTokyo ? 0xff2b16 : 0xffa833,
    emissiveIntensity: 3.4,
    roughness: 0.3
  });
  for (let i = -2; i <= 2; i++) {
    const l = new THREE.Mesh(
      isTokyo ? new THREE.SphereGeometry(0.18, 12, 10) : new THREE.SphereGeometry(0.11, 10, 10),
      lanternMat
    );
    if (isTokyo) l.scale.set(0.85, 1.25, 0.85);
    l.position.set(i * 1.05, 2.15, 1.22);
    grp.add(l);
  }

  // Steaming ceramic teapot + cups on counter
  const potMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.25, metalness: 0.1 });
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), potMat);
  pot.position.set(-0.6, 1.26, 0.56);
  const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.11, 10), potMat);
  cup1.position.set(0.2, 1.20, 0.62);
  const cup2 = cup1.clone();
  cup2.position.x = 0.52;
  grp.add(pot, cup1, cup2);

  // Outdoor stool / seating
  [-1.1, 0, 1.1].forEach((sx) => {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.18, 0.52, 10), darkRoofMat);
    stool.position.set(sx, 0.34, 1.48);
    grp.add(stool);
  });

  // Glowing Japanese vending machine next to Tokyo Tea Café!
  if (isTokyo) {
    const vmMat = new THREE.MeshStandardMaterial({
      map: createVendingMachineTexture(),
      emissive: 0xffffff,
      emissiveMap: createVendingMachineTexture(),
      emissiveIntensity: 0.95,
      roughness: 0.25
    });
    const vm = new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.98, 0.78), [
      darkRoofMat, darkRoofMat, darkRoofMat, darkRoofMat, vmMat, darkRoofMat
    ]);
    vm.position.set(3.45, 1.08, -0.4);
    grp.add(vm);
  }

  // Lightweight warm additive ground glow pool (ZERO GPU PointLight cost!)
  const poolGlow = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 20),
    new THREE.MeshBasicMaterial({
      color: isTokyo ? 0xff7040 : 0xffbe66,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  poolGlow.rotation.x = -Math.PI / 2;
  poolGlow.position.set(0, 0.05, 2.2);
  grp.add(poolGlow);

  // Optional real PointLight only on High preset
  if (useDynamicLight) {
    const warmLight = new THREE.PointLight(isTokyo ? 0xff7b47 : 0xffbe66, 14, 22, 1.8);
    warmLight.position.set(0, 2.2, 1.8);
    grp.add(warmLight);
  }

  return grp;
}
