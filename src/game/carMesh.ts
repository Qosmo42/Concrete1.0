import * as THREE from 'three';
import { TOKENS } from '../theme/tokens';
import { createNumberRoundelTexture } from './textures';
import type { CarLivery, CarState } from './types';

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Group[];
  brakeMat: THREE.MeshStandardMaterial;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  flameMat: THREE.MeshBasicMaterial;
  bodyMat: THREE.MeshPhysicalMaterial;
  shadowMesh: THREE.Mesh;
  driftGlowLeft: THREE.Mesh;
  driftGlowRight: THREE.Mesh;
  driftGlowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function makeWheelGroup(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  spokeMat: THREE.Material,
  geoms: THREE.BufferGeometry[]
): THREE.Group {
  const wg = new THREE.Group();
  const tireGeom = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeom.rotateZ(Math.PI / 2);
  geoms.push(tireGeom);
  const tire = new THREE.Mesh(tireGeom, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wg.add(tire);

  const rimGeom = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.04, 14);
  rimGeom.rotateZ(Math.PI / 2);
  geoms.push(rimGeom);
  const rim = new THREE.Mesh(rimGeom, rimMat);
  wg.add(rim);

  const hubGeom = new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.09, 10);
  hubGeom.rotateZ(Math.PI / 2);
  geoms.push(hubGeom);
  const hub = new THREE.Mesh(hubGeom, spokeMat);
  wg.add(hub);

  const spokeGeom = new THREE.BoxGeometry(width + 0.07, radius * 0.96, 0.09);
  geoms.push(spokeGeom);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeom, spokeMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    wg.add(spoke);
  }

  return wg;
}

function makeChassisGeometry(): THREE.ExtrudeGeometry {
  // Die-cast coupe profile in (sZ, sY): nose faces +Z (+2.18), rear faces -Z (-2.18)
  const s = new THREE.Shape();
  s.moveTo(-2.14, 0.30);
  s.lineTo(-2.18, 0.74);
  s.lineTo(-1.82, 0.97);
  s.lineTo(0.86, 0.94);
  s.lineTo(2.06, 0.68);
  s.lineTo(2.22, 0.43);
  s.lineTo(2.14, 0.28);
  s.closePath();

  const width = 1.94;
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.07,
    bevelSegments: 3,
  });
  geom.translate(0, 0, -width * 0.5);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function makeCabinGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.46, 0.90);
  s.lineTo(-0.88, 1.40);
  s.lineTo(0.24, 1.40);
  s.lineTo(0.92, 0.90);
  s.closePath();

  const width = 1.56;
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  geom.translate(0, 0, -width * 0.5);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

export function createCarMesh(
  livery: CarLivery,
  shadowDiscMap: THREE.Texture,
  isGhost = false
): CarMeshRig {
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geoms.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const ghostOpacity = 0.42;
  // Clearcoat die-cast enamel chassis material
  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isGhost ? 0x38bdf8 : new THREE.Color(livery.body),
      clearcoat: isGhost ? 0.2 : 0.88,
      clearcoatRoughness: 0.22,
      roughness: isGhost ? 0.25 : 0.36,
      metalness: isGhost ? 0.15 : 0.08,
      envMapIntensity: isGhost ? 0.55 : 0.45,
      transparent: isGhost,
      opacity: isGhost ? ghostOpacity : 1.0,
      depthWrite: !isGhost,
    })
  );

  const stripeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isGhost ? 0xffffff : new THREE.Color(livery.stripe),
      clearcoat: isGhost ? 0.1 : 0.75,
      clearcoatRoughness: 0.24,
      roughness: 0.38,
      metalness: 0.04,
      envMapIntensity: 0.36,
      transparent: isGhost,
      opacity: isGhost ? 0.65 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isGhost ? 0xe0f2fe : new THREE.Color(livery.accent),
      clearcoat: isGhost ? 0.1 : 0.78,
      clearcoatRoughness: 0.22,
      roughness: 0.36,
      metalness: 0.08,
      envMapIntensity: 0.4,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: TOKENS.hex.ink,
      roughness: 0.68,
      metalness: 0.22,
      transparent: isGhost,
      opacity: isGhost ? 0.35 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isGhost ? 0xbae6fd : 0x162232,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      roughness: 0.08,
      metalness: 0.65,
      envMapIntensity: 1.35,
      transparent: isGhost,
      opacity: isGhost ? 0.35 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17191e,
      roughness: 0.92,
      metalness: 0.04,
      transparent: isGhost,
      opacity: isGhost ? 0.28 : 1.0,
      depthWrite: !isGhost,
    })
  );

  // Brushed satin alloy rims
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      roughness: 0.25,
      metalness: 0.78,
      envMapIntensity: 1.0,
      transparent: isGhost,
      opacity: isGhost ? 0.35 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const spokeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b36,
      roughness: 0.38,
      metalness: 0.62,
      transparent: isGhost,
      opacity: isGhost ? 0.28 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xffe4a1,
      emissiveIntensity: isGhost ? 0.4 : 1.15,
      roughness: 0.14,
      transparent: isGhost,
      opacity: isGhost ? 0.4 : 1.0,
      depthWrite: !isGhost,
    })
  );

  const brakeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f1a1a,
      emissive: 0xff2b20,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      transparent: isGhost,
      opacity: isGhost ? 0.35 : 1.0,
      depthWrite: !isGhost,
    })
  );

  // Main clearcoat wedge chassis
  const chassis = new THREE.Mesh(trackGeom(makeChassisGeometry()), bodyMat);
  chassis.castShadow = !isGhost;
  chassis.receiveShadow = !isGhost;
  bodyGroup.add(chassis);

  // Sloped tinted glass cabin
  const cabin = new THREE.Mesh(trackGeom(makeCabinGeometry()), glassMat);
  cabin.castShadow = !isGhost;
  cabin.receiveShadow = !isGhost;
  bodyGroup.add(cabin);

  // Enamel roof cap
  const roof = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.52, 0.08, 1.24)), bodyMat);
  roof.position.set(0, 1.45, -0.30);
  roof.castShadow = !isGhost;
  bodyGroup.add(roof);

  // Twin racing stripes (Ceramic Ivory livery uses vermilion + cobalt twin stripes!)
  const isCeramicDual = livery.id === 'ceramic-ivory';
  const hoodStripeGeom = trackGeom(new THREE.BoxGeometry(0.22, 0.035, 1.32));
  const roofStripeGeom = trackGeom(new THREE.BoxGeometry(0.22, 0.035, 1.26));
  const rearStripeGeom = trackGeom(new THREE.BoxGeometry(0.22, 0.035, 0.78));
  [-0.22, 0.22].forEach((sx, i) => {
    const sMat = isCeramicDual && i === 1 ? accentMat : stripeMat;
    const hs = new THREE.Mesh(hoodStripeGeom, sMat);
    hs.position.set(sx, 0.905, 1.44);
    hs.rotation.x = 0.20;
    bodyGroup.add(hs);

    const rs = new THREE.Mesh(roofStripeGeom, sMat);
    rs.position.set(sx, 1.505, -0.30);
    bodyGroup.add(rs);

    const ts = new THREE.Mesh(rearStripeGeom, sMat);
    ts.position.set(sx, 0.945, -1.78);
    ts.rotation.x = -0.35;
    bodyGroup.add(ts);
  });

  // Circular white side-number roundels painted via procedural CanvasTexture
  if (!isGhost) {
    const roundelTex = createNumberRoundelTexture(livery.number || '01', TOKENS.ink);
    texs.push(roundelTex);
    const roundelMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: roundelTex,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14,
        roughness: 0.35,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const sideRoundelG = trackGeom(new THREE.PlaneGeometry(0.62, 0.62));
    const leftDoor = new THREE.Mesh(sideRoundelG, roundelMat);
    leftDoor.position.set(1.08, 0.64, -0.10);
    leftDoor.rotation.y = Math.PI / 2;
    bodyGroup.add(leftDoor);

    const rightDoor = new THREE.Mesh(sideRoundelG, roundelMat);
    rightDoor.position.set(-1.08, 0.64, -0.10);
    rightDoor.rotation.y = -Math.PI / 2;
    bodyGroup.add(rightDoor);

    // Subtle hood roundel facing up
    const hoodRoundel = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(0.68, 0.68)), roundelMat);
    hoodRoundel.position.set(0, 0.975, 1.24);
    hoodRoundel.rotation.x = -Math.PI / 2 + 0.18;
    bodyGroup.add(hoodRoundel);
  }

  // Front splitter & air intake
  const splitter = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.14, 0.09, 0.44)), trimMat);
  splitter.position.set(0, 0.28, 2.10);
  bodyGroup.add(splitter);

  const grille = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.16, 0.22, 0.08)), trimMat);
  grille.position.set(0, 0.48, 2.25);
  bodyGroup.add(grille);

  // Side skirts
  const skirtGeom = trackGeom(new THREE.BoxGeometry(0.14, 0.15, 2.20));
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeom, trimMat);
    skirt.position.set(side * 1.02, 0.30, 0);
    bodyGroup.add(skirt);
  }

  // Rear diffuser
  const diffuser = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.0, 0.18, 0.28)), trimMat);
  diffuser.position.set(0, 0.30, -2.16);
  bodyGroup.add(diffuser);

  // Sculpted rally rear wing + endplates
  const wingSupportGeom = trackGeom(new THREE.BoxGeometry(0.12, 0.46, 0.28));
  for (const sx of [-0.66, 0.66]) {
    const sup = new THREE.Mesh(wingSupportGeom, trimMat);
    sup.position.set(sx, 1.15, -1.94);
    sup.castShadow = !isGhost;
    bodyGroup.add(sup);
  }
  const wingBlade = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.12, 0.09, 0.48)), accentMat);
  wingBlade.position.set(0, 1.38, -2.02);
  wingBlade.rotation.x = 0.16;
  wingBlade.castShadow = !isGhost;
  bodyGroup.add(wingBlade);

  const endplateGeom = trackGeom(new THREE.BoxGeometry(0.08, 0.30, 0.56));
  for (const sx of [-1.06, 1.06]) {
    const ep = new THREE.Mesh(endplateGeom, trimMat);
    ep.position.set(sx, 1.36, -2.02);
    bodyGroup.add(ep);
  }

  // Headlights (+Z front)
  const hlGeom = trackGeom(new THREE.BoxGeometry(0.44, 0.13, 0.09));
  for (const sx of [-0.68, 0.68]) {
    const hl = new THREE.Mesh(hlGeom, headlightMat);
    hl.position.set(sx, 0.64, 2.22);
    bodyGroup.add(hl);
  }

  // Crisp full-width LED tail light bar set inside dark recessed bezel
  const rearBezel = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.96, 0.23, 0.08)), trimMat);
  rearBezel.position.set(0, 0.76, -2.24);
  bodyGroup.add(rearBezel);

  const tlBar = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.82, 0.075, 0.095)), brakeMat);
  tlBar.position.set(0, 0.76, -2.265);
  bodyGroup.add(tlBar);

  // Dual brushed alloy exhaust pipes (-Z rear)
  const exGeom = trackGeom(new THREE.CylinderGeometry(0.09, 0.10, 0.32, 12));
  exGeom.rotateX(Math.PI / 2);
  for (const sx of [-0.46, 0.46]) {
    const ex = new THREE.Mesh(exGeom, rimMat);
    ex.position.set(sx, 0.34, -2.29);
    bodyGroup.add(ex);
  }

  // Additive exhaust boost flame cones
  const flameGeom = trackGeom(new THREE.ConeGeometry(0.18, 1.3, 10));
  flameGeom.rotateX(-Math.PI / 2);
  flameGeom.translate(0, 0, -0.64);
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: TOKENS.hex.gold,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameLeft = new THREE.Mesh(flameGeom, flameMat);
  flameLeft.position.set(0.46, 0.34, -2.36);
  flameLeft.visible = false;
  bodyGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeom, flameMat);
  flameRight.position.set(-0.46, 0.34, -2.36);
  flameRight.visible = false;
  bodyGroup.add(flameRight);

  // Rear drift-charge glow orbs at rear tire contact points
  const glowGeom = trackGeom(new THREE.SphereGeometry(0.24, 8, 6));
  const driftGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: TOKENS.hex.gold,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const driftGlowLeft = new THREE.Mesh(glowGeom, driftGlowMat);
  driftGlowLeft.position.set(1.06, 0.24, -1.42);
  driftGlowLeft.visible = false;
  root.add(driftGlowLeft);

  const driftGlowRight = new THREE.Mesh(glowGeom, driftGlowMat);
  driftGlowRight.position.set(-1.06, 0.24, -1.42);
  driftGlowRight.visible = false;
  root.add(driftGlowRight);

  // 4 articulated wheels
  const wheelRadius = 0.42;
  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: 1.02, z: 1.38, front: true },
    { x: -1.02, z: 1.38, front: true },
    { x: 1.05, z: -1.36, front: false },
    { x: -1.05, z: -1.36, front: false },
  ];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  for (const wp of wheelPositions) {
    const wg = makeWheelGroup(wheelRadius, wp.front ? 0.34 : 0.40, tireMat, rimMat, spokeMat, geoms);
    if (wp.front) {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wheelRadius, wp.z);
      pivot.add(wg);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      wg.position.set(wp.x, wheelRadius, wp.z);
      root.add(wg);
    }
    wheelMeshes.push(wg);
  }

  // Soft radial contact shadow disc grounded just above road
  const shadowGeom = trackGeom(new THREE.PlaneGeometry(3.5, 5.7));
  shadowGeom.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowDiscMap,
      transparent: true,
      opacity: isGhost ? 0.2 : 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
  shadowMesh.position.set(0, 0.018, 0);
  root.add(shadowMesh);

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelMeshes,
    brakeMat,
    flameLeft,
    flameRight,
    flameMat,
    bodyMat,
    shadowMesh,
    driftGlowLeft,
    driftGlowRight,
    driftGlowMat,
    dispose: () => {
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}

export function syncCarMesh(rig: CarMeshRig, car: CarState, time: number): void {
  rig.root.position.set(car.x, 0, car.z);
  rig.root.rotation.y = car.heading;

  rig.bodyGroup.rotation.z = car.bodyRoll;
  rig.bodyGroup.rotation.x = car.bodyPitch;
  rig.bodyGroup.position.y = car.bodyBounce;

  for (const pivot of rig.frontWheelPivots) {
    pivot.rotation.y = car.steerAngle;
  }
  for (const wheel of rig.wheelMeshes) {
    wheel.rotation.x = car.wheelSpin;
  }

  rig.brakeMat.emissiveIntensity = car.braking || car.drifting ? 2.6 : 0.45;

  const boosting = car.boostTimer > 0;
  rig.flameLeft.visible = boosting;
  rig.flameRight.visible = boosting;
  if (boosting) {
    const flicker = 0.82 + Math.sin(time * 58) * 0.24;
    const tierScale = car.boostActiveTier === 3 ? 1.55 : car.boostActiveTier === 2 ? 1.22 : 0.86;
    rig.flameLeft.scale.set(tierScale * 0.9, tierScale * 0.9, tierScale * flicker);
    rig.flameRight.scale.set(tierScale * 0.9, tierScale * 0.9, tierScale * flicker);
    if (car.boostActiveTier === 3) rig.flameMat.color.setHex(0xfff4bd);
    else if (car.boostActiveTier === 2) rig.flameMat.color.setHex(0xf26b1d);
    else rig.flameMat.color.setHex(TOKENS.hex.gold);
  }

  const showDriftGlow = car.drifting && car.driftTier > 0;
  rig.driftGlowLeft.visible = showDriftGlow;
  rig.driftGlowRight.visible = showDriftGlow;
  if (showDriftGlow) {
    const pulse = 0.85 + Math.sin(time * 40) * 0.32;
    const col = car.driftTier === 3 ? 0xfff8d6 : car.driftTier === 2 ? 0xf26b1d : TOKENS.hex.gold;
    rig.driftGlowMat.color.setHex(col);
    const sz = (0.75 + car.driftTier * 0.28) * pulse;
    rig.driftGlowLeft.scale.setScalar(sz);
    rig.driftGlowRight.scale.setScalar(sz);
  }

  if (car.hitFlash > 0.05) {
    rig.bodyMat.emissive.setHex(0xffffff);
    rig.bodyMat.emissiveIntensity = car.hitFlash * 0.28;
  } else {
    rig.bodyMat.emissive.setHex(0x000000);
    rig.bodyMat.emissiveIntensity = 0;
  }
}
