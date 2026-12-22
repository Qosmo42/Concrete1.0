import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import {
  PartCollector,
  addBambooCluster,
  addCourtyardHall,
  addPolygonalRoof,
  addSichuanRoof,
  type MaterialKey
} from "./materials";

/**
 * Ensures foundation skirts extend generously on steep mountain DEM slopes:
 * at least Math.max(0.08, (groundY - minFootprintY) + 0.08) scene units (>= 8m below minFootprintY).
 */
function addGenerousSkirt(
  parts: PartCollector,
  landmark: LandmarkManifest,
  shape: "rect" | "circle",
  w: number,
  d: number,
  mat: MaterialKey = "warmStone"
): number {
  const baseDepthM = parts.addFoundationSkirt(landmark, shape, w, d, mat);
  const targetDepthM = Math.max(8.0, Math.max(0, landmark.groundY - landmark.minFootprintY) * 100 + 8.0);
  if (targetDepthM > baseDepthM + 0.1) {
    const extraH = targetDepthM - baseDepthM + 0.6;
    if (shape === "circle") {
      const r = Math.max(w, d) * 0.5;
      parts.addCylBase(mat, r * 1.02, r * 1.06, extraH, 36, 0, -targetDepthM, 0);
    } else {
      parts.addBoxBase(mat, w * 1.02, extraH, d * 1.02, 0, -targetDepthM, 0);
    }
  }
  return Math.max(baseDepthM, targetDepthM);
}

// 1. 都江堰水利工程 · 南桥 (280 x 120 x 24 m)
function buildDujiangyan(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  const skirtM = addGenerousSkirt(parts, landmark, "rect", 280, 120, "warmStone");

  // Riverbed slab & Minjiang water split channel
  parts.addBoxBase("warmStone", 276, 1.4, 116, 0, -0.4, 0);
  parts.addBoxBase("waterPool", 270, 0.9, 92, 0, 0.55, 0);

  // North & South stone flood embankments
  parts.addBoxBase("limestone", 272, 3.6, 14, 0, 0.8, -49);
  parts.addBoxBase("limestone", 272, 3.6, 14, 0, 0.8, 49);
  parts.addBoxBase("warmStone", 272, 1.2, 4, 0, 4.4, -44);
  parts.addBoxBase("warmStone", 272, 1.2, 4, 0, 4.4, 44);

  // Iconic Fish-Mouth (鱼嘴) triangular stone diversion levee splitting Inner & Outer rivers
  const fishMouthPts: [number, number][] = [
    [-118, 0],
    [-82, -13],
    [16, -11],
    [22, 0],
    [16, 11],
    [-82, 13]
  ];
  parts.addPrismXZ("warmStone", fishMouthPts, 4.6, 0.8, 0, 0);
  const fishMouthCap: [number, number][] = [
    [-112, 0],
    [-80, -9.5],
    [12, -8],
    [17, 0],
    [12, 8],
    [-80, 9.5]
  ];
  parts.addPrismXZ("limestone", fishMouthCap, 1.1, 5.4, 0, 0);

  // Traditional bamboo-cage stone gabions (竹笼/杩槎) guarding the Fish-Mouth nose
  for (let i = 0; i < 5; i++) {
    const gx = -114 + i * 7;
    const gz = (i % 2 === 0 ? 1 : -1) * (2.5 + i * 1.4);
    parts.addCylBase("timber", 1.2, 1.35, 3.4, 8, gx, 1.2, gz);
  }
  addBambooCluster(parts, -30, 6.4, 0, 5, 6.2, 6, 11);

  // Flying Sand Weir (飞沙堰) curved low overflow spillway on the south-east flank
  const weirPts: [number, number][] = [
    [14, 12],
    [48, 22],
    [54, 28],
    [10, 19]
  ];
  parts.addPrismXZ("limestone", weirPts, 2.2, 0.8, 0, 0);

  // Anlan Suspension Cable Bridge (安澜索桥) spanning across the river channels at x = -28
  const anlanX = -28;
  for (const bz of [-44, 0, 44]) {
    parts.addBoxBase("warmStone", 7.2, 7.5, 7.2, anlanX, 0.8, bz);
    parts.addBoxBase("crimson", 5.2, 5.5, 5.2, anlanX, 8.3, bz);
    addSichuanRoof(parts, 6.4, 6.4, 3.4, anlanX, 13.8, bz, 0, 1.0, "roofTile", "brass", "timber");
  }
  // Catenary suspension deck & cables across the two spans (-44..0 and 0..+44)
  for (const spanDir of [-1, 1]) {
    const zStart = spanDir > 0 ? 2 : -42;
    const zEnd = spanDir > 0 ? 42 : -2;
    const deckPts: THREE.Vector3[] = [];
    const cableLPts: THREE.Vector3[] = [];
    const cableRPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const z = zStart + (zEnd - zStart) * t;
      const sag = Math.sin(t * Math.PI) * 1.6;
      const yDeck = 8.4 - sag;
      deckPts.push(new THREE.Vector3(anlanX, yDeck, z));
      cableLPts.push(new THREE.Vector3(anlanX - 2.1, yDeck + 2.4 - sag * 0.5, z));
      cableRPts.push(new THREE.Vector3(anlanX + 2.1, yDeck + 2.4 - sag * 0.5, z));
    }
    const deckGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(deckPts), 18, 1.6, 6, false);
    deckGeo.scale(1.1, 0.25, 1);
    deckGeo.translate(0, 8.0 * (1 - 0.25), 0);
    parts.add("timber", deckGeo);
    parts.add("metal", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cableLPts), 18, 0.22, 5, false));
    parts.add("metal", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cableRPts), 18, 0.22, 5, false));
  }

  // Iconic Ornate Ming-Qing Covered South Bridge (南桥) spanning Inner River at x = +86 (height = 24m)
  const nanX = 86;
  for (const pz of [-40, -14, 14, 40]) {
    parts.addBoxBase("limestone", 14, 7.6 + Math.min(skirtM, 4), 7.5, nanX, -Math.min(skirtM, 4), pz);
  }
  parts.addBoxBase("limestone", 14.4, 2.2, 94, nanX, 7.2, 0);
  for (let i = -8; i <= 8; i++) {
    const cz = i * 5.2;
    for (const sx of [-5.8, 5.8]) {
      parts.addCylBase("crimson", 0.34, 0.38, 6.2, 8, nanX + sx, 9.4, cz);
    }
  }
  parts.addBoxBase("emissiveWarm", 12.2, 1.6, 88, nanX, 13.6, 0);
  addSichuanRoof(parts, 92, 14.8, 4.6, nanX, 15.4, 0, Math.PI / 2, 1.5, "roofTile", "brass", "timber");

  // Ornate central multi-tier Nanqiao gatehouse pavilion peaking at exact 24.0m
  parts.addBoxBase("crimson", 15.2, 3.6, 22, nanX, 16.5, 0);
  parts.addBoxBase("emissiveWarm", 15.6, 1.4, 19, nanX, 17.8, 0);
  addSichuanRoof(parts, 23, 15.6, 4.0, nanX, 20.0, 0, Math.PI / 2, 1.6, "roofTile", "brass", "timber");

  addBambooCluster(parts, 64, 4.4, -49, 5, 8.2, 6, 3);
  addBambooCluster(parts, 110, 4.4, 49, 5, 8.2, 6, 7);

  return parts;
}

// 2. 青城山 · 老君阁 (46 x 46 x 33 m) — Octagonal 9-tier summit pagoda
function buildQingchengLaojun(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "circle", 46, 46, "warmStone");

  // Stepped circular/octagonal carved stone mountain summit podium (y = 0..4.8m)
  parts.addCylBase("warmStone", 22.5, 24.5, 2.6, 16, 0, 0, 0);
  parts.addCylBase("limestone", 17.5, 19.0, 2.2, 8, 0, 2.6, 0, Math.PI / 8);

  // 4 cardinal stone approach stairs
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2;
    parts.addBoxBase("limestone", 5.2, 2.0, 6.5, Math.sin(a) * 18.5, 2.6, Math.cos(a) * 18.5, a);
  }

  // 9-tier soaring octagonal Taoist pagoda (y = 4.8..33.0m)
  const tiers = 9;
  let curY = 4.8;
  const baseRadius = 11.4;
  const topRadius = 3.4;

  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const tierR = baseRadius * (1 - frac) + topRadius * frac;
    const wallH = t === 0 ? 3.2 : 2.1 - frac * 0.45;
    const roofH = t === tiers - 1 ? 2.8 : 1.55 - frac * 0.25;
    const eaveR = tierR + (t === 0 ? 2.5 : 1.9 - frac * 0.5);

    parts.addCylBase("warmStone", tierR * 0.82, tierR * 0.86, wallH, 8, 0, curY, 0, Math.PI / 8);
    parts.addCylBase("emissiveWarm", tierR * 0.85, tierR * 0.85, wallH * 0.48, 8, 0, curY + wallH * 0.24, 0, Math.PI / 8);

    parts.addCylBase("timber", tierR * 1.02, tierR * 1.02, 0.45, 8, 0, curY, 0, Math.PI / 8);
    for (let c = 0; c < 8; c++) {
      const ca = (c / 8) * Math.PI * 2 + Math.PI / 8;
      parts.addCylBase("crimson", 0.24, 0.28, wallH, 6, Math.cos(ca) * (tierR * 0.94), curY, Math.sin(ca) * (tierR * 0.94));
    }

    addPolygonalRoof(parts, 8, eaveR, roofH, 0, curY + wallH - 0.15, 0, 0, "roofTile", "brass");

    curY += wallH + (t === tiers - 1 ? roofH : roofH * 0.56);
  }

  // Golden Taoist lotus finial & spire reaching exact 33.0m
  const spireBase = curY - 0.3;
  const spireH = Math.max(1.2, 33.0 - spireBase);
  parts.addCylBase("brass", 0.9, 1.5, spireH * 0.38, 12, 0, spireBase, 0);
  parts.addConeBase("brass", 0.65, spireH * 0.65, 12, 0, spireBase + spireH * 0.35, 0);

  addBambooCluster(parts, -16, 2.6, 13, 4, 6.8, 3.6, 5);
  addBambooCluster(parts, 16, 2.6, -13, 4, 6.8, 3.6, 9);

  return parts;
}

// 3. 西岭雪山 · 日月坪 (110 x 75 x 28 m)
function buildXilingSnow(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  const skirtM = addGenerousSkirt(parts, landmark, "rect", 110, 75, "warmStone");

  // High-altitude alpine ridge terraced stone platform
  parts.addBoxBase("warmStone", 104, 3.2, 66, 0, 0, 0);
  parts.addBoxBase("limestone", 86, 2.0, 52, -4, 3.2, -2);

  // Main Alpine Ridge Timber-and-Stone Viewing Lodge
  const lodgeX = -12;
  const lodgeZ = -6;
  parts.addBoxBase("warmStone", 42, 5.2, 26, lodgeX, 5.2, lodgeZ);
  parts.addBoxBase("timber", 38, 5.6, 22, lodgeX, 10.4, lodgeZ);
  parts.addBoxBase("glassDark", 34, 4.4, 22.8, lodgeX, 10.8, lodgeZ);
  parts.addBoxBase("emissiveWarm", 28, 3.4, 23.1, lodgeX, 11.2, lodgeZ);
  addSichuanRoof(parts, 41, 25, 4.8, lodgeX, 16.0, lodgeZ, 0, 1.8, "roofTile", "timber", "timber");

  // Cantilevered Cliff Skywalk Viewing Deck projecting west/south-west
  const deckX = -40;
  const deckZ = 16;
  parts.addBoxBase("timber", 34, 1.1, 14, deckX, 5.4, deckZ, -0.18);
  parts.addBoxBase("glass", 34, 1.3, 14.2, deckX, 6.5, deckZ, -0.18);
  parts.addBoxBase("emissiveWarm", 32, 0.45, 13.4, deckX, 5.0, deckZ, -0.18);
  for (const sx of [-50, -38, -26]) {
    parts.addBox("metal", 1.1, 10.5, 1.1, sx, 1.6, deckZ - 2, -0.18, 0.45, 0);
    parts.addBoxBase("warmStone", 3.6, Math.min(skirtM, 7), 3.6, sx, -Math.min(skirtM, 7), deckZ - 6);
  }

  // Cable-car Upper Terminal Station + 28.0m Pylon & Steel Guide Cables
  const termX = 28;
  const termZ = -4;
  parts.addBoxBase("limestone", 24, 9.5, 22, termX, 5.2, termZ);
  parts.addBoxBase("glass", 18, 6.2, 22.5, termX, 7.0, termZ);
  parts.addBoxBase("emissiveWarm", 14, 4.8, 22.8, termX, 7.6, termZ);
  addSichuanRoof(parts, 26, 24, 3.6, termX, 14.7, termZ, 0, 1.3, "metal", "brass", "timber");

  const pylonX = 46;
  const pylonZ = 8;
  parts.addBoxBase("warmStone", 9, 4.2, 9, pylonX, 3.2, pylonZ);
  for (const px of [-2.4, 2.4]) {
    parts.addBox("metal", 1.1, 20.5, 1.1, pylonX + px, 17.0, pylonZ, 0, 0, px > 0 ? 0.08 : -0.08);
  }
  parts.addBoxBase("metal", 12, 1.4, 3.2, pylonX, 26.6, pylonZ);
  parts.addCylBase("brass", 1.6, 1.6, 0.8, 12, pylonX - 3.6, 26.8, pylonZ);
  parts.addCylBase("brass", 1.6, 1.6, 0.8, 12, pylonX + 3.6, 26.8, pylonZ);

  for (const offset of [-3.2, 3.2]) {
    const cablePts = [
      new THREE.Vector3(termX + offset * 0.4, 13.5, termZ),
      new THREE.Vector3(pylonX + offset, 26.8, pylonZ),
      new THREE.Vector3(pylonX + 18 + offset, 12.0, pylonZ + 18)
    ];
    const curve = new THREE.CatmullRomCurve3(cablePts);
    parts.add("metal", new THREE.TubeGeometry(curve, 24, 0.24, 5, false));

    const p = curve.getPoint(0.68);
    parts.addBoxBase("terracotta", 2.8, 2.6, 2.8, p.x, p.y - 3.2, p.z);
    parts.addBoxBase("emissiveWarm", 2.4, 1.3, 2.9, p.x, p.y - 2.6, p.z);
  }

  return parts;
}

// 4. 安仁古镇 · 建川博物馆 (240 x 170 x 20 m)
function buildAnrenTown(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 170, "warmStone");

  parts.addBoxBase("warmStone", 236, 1.4, 166, 0, 0, 0);

  // WEST SIDE: Republican-era Sichuan Grey-Tile Mansion Courtyards (刘氏庄园)
  parts.addBoxBase("warmStone", 94, 5.2, 2.2, -62, 1.4, -72);
  parts.addBoxBase("warmStone", 94, 5.2, 2.2, -62, 1.4, 72);
  parts.addBoxBase("warmStone", 2.2, 5.2, 144, -108, 1.4, 0);
  parts.addBoxBase("warmStone", 11, 13.5, 11, -102, 1.4, -64);
  addSichuanRoof(parts, 12, 12, 2.6, -102, 14.9, -64, 0, 1.1, "roofTile");

  addCourtyardHall(parts, 42, 24, 5.2, 3.6, -64, 1.4, -46, 0, {
    wallMat: "warmStone",
    colMat: "timber",
    roofMat: "roofTile"
  });
  addCourtyardHall(parts, 38, 22, 5.0, 3.4, -64, 1.4, 2, 0, {
    wallMat: "warmStone",
    colMat: "crimson",
    roofMat: "roofTile"
  });
  addCourtyardHall(parts, 44, 22, 4.8, 3.4, -64, 1.4, 48, 0, {
    wallMat: "warmStone",
    colMat: "timber",
    roofMat: "roofTile"
  });
  parts.addBoxBase("warmStone", 10, 4.4, 96, -94, 1.4, 2);
  addSichuanRoof(parts, 11, 96, 2.5, -94, 5.8, 2, Math.PI / 2, 1.0, "roofTile");
  parts.addBoxBase("warmStone", 10, 4.4, 96, -30, 1.4, 2);
  addSichuanRoof(parts, 11, 96, 2.5, -30, 5.8, 2, Math.PI / 2, 1.0, "roofTile");
  addBambooCluster(parts, -64, 1.4, -22, 4, 6.5, 5, 2);

  // CENTRAL COMMEMORATIVE PLAZA
  parts.addBoxBase("limestone", 28, 0.8, 128, 2, 1.4, 0);
  parts.addBoxBase("waterPool", 16, 0.5, 36, 2, 1.9, 28);
  parts.addBoxBase("terracotta", 6.5, 13.5, 6.5, 2, 2.2, -32);
  parts.addBoxBase("brass", 2.4, 2.4, 2.4, 2, 15.7, -32);
  parts.addBoxBase("emissiveWarm", 18, 0.5, 110, 2, 1.9, 0);

  // EAST SIDE: Modern Jianchuan Museum Red-Brick / Terracotta Geometric Pavilions (up to 20.0m)
  parts.addBoxBase("terracotta", 62, 14.5, 52, 66, 1.4, -34);
  parts.addBoxBase("concrete", 66, 2.4, 56, 66, 15.9, -34);
  parts.addCylBase("terracotta", 21, 22, 3.8, 32, 66, 16.2, -34);
  parts.addBoxBase("glass", 48, 4.2, 53.2, 66, 8.2, -34);
  parts.addBoxBase("emissiveWarm", 44, 3.0, 53.5, 66, 8.8, -34);

  for (const gx of [44, 88]) {
    parts.addBoxBase("terracotta", 36, 11.5, 56, gx, 1.4, 34);
    parts.addBoxBase("emissiveWarm", 28, 3.2, 56.5, gx, 5.2, 34);
    for (let b = -1; b <= 1; b++) {
      parts.addBox("concrete", 38, 2.6, 14, gx, 14.2, 34 + b * 18, 0, -0.26, 0);
      parts.addBox("glass", 36, 2.2, 4, gx, 14.5, 34 + b * 18 + 6, 0, -0.26, 0);
    }
  }

  return parts;
}

// 5. 平乐古镇 · 乐善桥 (190 x 90 x 18 m)
function buildPingleTown(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 190, 90, "warmStone");

  // Baimo River (白沫江) flowing North-South across Z
  parts.addBoxBase("warmStone", 186, 1.2, 86, 0, -0.4, 0);
  parts.addBoxBase("waterPool", 104, 0.9, 86, 0, 0.4, 0);

  for (const side of [-1, 1]) {
    parts.addBoxBase("limestone", 42, 3.4, 86, side * 72, 0.4, 0);
  }

  // Iconic 7-Arch Leshan Stone Bridge (乐善桥) spanning x = -54..+54 at z = 0
  const bridgeLen = 108;
  const spanCount = 7;
  const spanW = bridgeLen / spanCount;
  const bridgeD = 10.6;

  for (let i = 0; i <= spanCount; i++) {
    const px = -bridgeLen * 0.5 + i * spanW;
    const archRise = 2.4 * Math.cos(((px / (bridgeLen * 0.5)) * Math.PI) * 0.45);
    parts.addBoxBase("warmStone", 3.6, 4.6 + archRise * 0.4, bridgeD + 2.2, px, 0.4, 0);
  }
  for (let i = 0; i < spanCount; i++) {
    const x0 = -bridgeLen * 0.5 + i * spanW;
    const x1 = x0 + spanW;
    const xm = (x0 + x1) * 0.5;
    const crownY = 7.4 + 2.8 * Math.cos(((xm / (bridgeLen * 0.5)) * Math.PI) * 0.45);

    parts.addBoxBase("limestone", spanW + 1.2, 1.9, bridgeD, xm, crownY - 0.6, 0);
    parts.addBoxBase("warmStone", 3.2, crownY - 4.2, bridgeD - 0.6, x0 + 2.2, 3.8, 0);
    parts.addBoxBase("warmStone", 3.2, crownY - 4.2, bridgeD - 0.6, x1 - 2.2, 3.8, 0);
    parts.addBoxBase("limestone", spanW + 0.6, 1.15, 0.85, xm, crownY + 1.3, -bridgeD * 0.45);
    parts.addBoxBase("limestone", spanW + 0.6, 1.15, 0.85, xm, crownY + 1.3, bridgeD * 0.45);
    parts.addBoxBase("emissiveWarm", 0.7, 0.9, 0.7, xm, crownY + 2.45, -bridgeD * 0.45);
    parts.addBoxBase("emissiveWarm", 0.7, 0.9, 0.7, xm, crownY + 2.45, bridgeD * 0.45);
  }

  // Traditional Sichuan Timber Stilted Houses (吊脚楼) along both banks
  for (const side of [-1, 1]) {
    const bankX = side * 66;
    const waterEdgeX = side * 53;
    for (let r = -2; r <= 2; r++) {
      if (r === 0) continue;
      const rz = r * 16.5;
      for (const sz of [-5.2, 5.2]) {
        parts.addCylBase("timber", 0.32, 0.36, 4.6, 6, waterEdgeX, 0.4, rz + sz);
      }
      parts.addBoxBase("timber", 22, 6.2, 13.5, bankX - side * 4, 3.8, rz);
      parts.addBoxBase("emissiveWarm", 18, 3.4, 13.8, bankX - side * 4, 5.2, rz);
      addSichuanRoof(parts, 23, 14.5, 3.4, bankX - side * 4, 10.0, rz, 0, 1.2, "roofTile");
    }
    if (side < 0) {
      addCourtyardHall(parts, 22, 16, 8.6, 4.4, -74, 3.8, 0, Math.PI / 2, {
        wallMat: "timber",
        colMat: "crimson",
        roofMat: "roofTile",
        doubleEave: true
      });
    } else {
      addBambooCluster(parts, 76, 3.8, 0, 5, 8.2, 5.5, 4);
    }
  }

  return parts;
}

// 6. 彭州 · 白鹿龙门山门户 (165 x 110 x 28 m)
function buildBailuPengzhou(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 165, 110, "warmStone");

  parts.addBoxBase("warmStone", 162, 2.2, 106, 0, 0, 0);
  parts.addBoxBase("waterPool", 158, 0.8, 18, 0, 1.5, 39);
  parts.addBoxBase("limestone", 154, 1.8, 74, 0, 2.2, -14);

  // Curved valley stone bridge across the stream
  parts.addBoxBase("limestone", 14, 2.2, 24, 0, 2.0, 39);
  parts.addBoxBase("limestone", 14, 1.0, 24, 0, 4.2, 39);
  parts.addBoxBase("emissiveWarm", 1.0, 1.4, 20, -6.4, 4.4, 39);
  parts.addBoxBase("emissiveWarm", 1.0, 1.4, 20, 6.4, 4.4, 39);

  // Neo-Gothic Twin-Tower / Spired French Valley Church (上书院, height = 28.0m)
  const chX = 0;
  const chZ = -20;
  parts.addBoxBase("limestone", 24, 12.5, 42, chX, 4.0, chZ);
  parts.addBoxBase("emissiveWarm", 24.4, 5.5, 32, chX, 7.2, chZ);
  addSichuanRoof(parts, 25, 43, 5.2, chX, 16.5, chZ, Math.PI / 2, 0.6, "roofTile", "limestone", "limestone");
  parts.addCylBase("emissiveWarm", 3.4, 3.4, 1.0, 16, chX, 12.0, chZ + 21.2);
  parts.addBoxBase("warmStone", 10, 8.5, 3.2, chX, 4.0, chZ + 21.8);

  for (const side of [-1, 1]) {
    const tx = chX + side * 10.2;
    const tz = chZ + 17.5;
    parts.addBoxBase("limestone", 6.8, 16.8, 6.8, tx, 4.0, tz);
    parts.addBoxBase("emissiveWarm", 4.6, 3.8, 7.1, tx, 15.2, tz);
    parts.addBoxBase("limestone", 7.2, 1.1, 7.2, tx, 20.8, tz);
    parts.addConeBase("roofTile", 4.2, 5.8, 4, tx, 21.9, tz, Math.PI / 4);
    parts.addBoxBase("brass", 0.45, 1.4, 0.45, tx, 26.6, tz);
    parts.addBoxBase("brass", 1.2, 0.35, 0.35, tx, 27.3, tz);
  }

  // Stepped European-style mansard valley pavilions flanking the plaza
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const px = side * (42 + i * 26);
      const pz = -10 + i * 16;
      const bodyH = 8.4 - i * 1.2;
      parts.addBoxBase(i === 0 ? "terracotta" : "warmStone", 20, bodyH, 24, px, 4.0, pz);
      parts.addBoxBase("emissiveWarm", 16, bodyH * 0.45, 24.4, px, 5.4, pz);
      parts.addCylBase("roofTile", 9.5, 14.2, 3.8, 4, px, 4.0 + bodyH, pz, Math.PI / 4);
    }
  }

  addBambooCluster(parts, -68, 2.2, -40, 5, 8.5, 6, 8);
  addBambooCluster(parts, 68, 2.2, -40, 5, 8.5, 6, 12);

  return parts;
}

// 7. 新津 · 天府农博园主展馆 (340 x 180 x 32 m) — 5-span monumental glulam timber arch pavilions
function buildTianfuAgroExpo(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 340, 180, "warmStone");

  parts.addBoxBase("warmStone", 336, 1.8, 176, 0, 0, 0);
  parts.addBoxBase("waterPool", 310, 0.5, 20, 0, 1.5, 68);
  for (const px of [-115, -40, 40, 115]) {
    parts.addBoxBase("bambooGreen", 54, 0.9, 26, px, 1.8, -68);
  }

  // Central glazed arrival concourse spine linking all 5 arch bays
  parts.addBoxBase("limestone", 316, 4.2, 22, 0, 1.8, 42);
  parts.addBoxBase("emissiveWarm", 304, 2.4, 22.4, 0, 2.8, 42);

  const spanCentersX = [-124, -62, 0, 62, 124];
  const spanHeights = [23.5, 27.8, 32.0, 27.8, 23.5];
  const spanWidths = [50, 54, 58, 54, 50];
  const bayLenZ = 112;

  for (let s = 0; s < spanCentersX.length; s++) {
    const cx = spanCentersX[s];
    const peakH = spanHeights[s];
    const halfW = spanWidths[s] * 0.5;
    const baseY = 1.8;
    const archRise = peakH - baseY;

    const shellSegs = 14;
    const shellPos: number[] = [];
    const innerPos: number[] = [];
    const z0 = -bayLenZ * 0.5;
    const z1 = bayLenZ * 0.5;

    for (let i = 0; i < shellSegs; i++) {
      const u0 = -1 + (2 * i) / shellSegs;
      const u1 = -1 + (2 * (i + 1)) / shellSegs;
      const x0 = cx + u0 * halfW;
      const x1 = cx + u1 * halfW;
      const y0 = baseY + (1 - u0 * u0) * archRise;
      const y1 = baseY + (1 - u1 * u1) * archRise;

      shellPos.push(x0, y0, z0, x1, y1, z0, x0, y0, z1);
      shellPos.push(x1, y1, z0, x1, y1, z1, x0, y0, z1);

      const iy0 = baseY + (1 - u0 * u0) * (archRise - 2.0);
      const iy1 = baseY + (1 - u1 * u1) * (archRise - 2.0);
      const ix0 = cx + u0 * (halfW - 2.2);
      const ix1 = cx + u1 * (halfW - 2.2);
      innerPos.push(ix0, iy0, z0 + 3, ix1, iy1, z0 + 3, ix0, iy0, z1 - 3);
      innerPos.push(ix1, iy1, z0 + 3, ix1, iy1, z1 - 3, ix0, iy0, z1 - 3);
    }

    const glassGeo = new THREE.BufferGeometry();
    glassGeo.setAttribute("position", new THREE.Float32BufferAttribute(shellPos, 3));
    glassGeo.computeVertexNormals();
    parts.add("glass", glassGeo, undefined, true);

    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute("position", new THREE.Float32BufferAttribute(innerPos, 3));
    glowGeo.computeVertexNormals();
    parts.add("emissiveWarm", glowGeo, undefined, true);

    // 7 exposed sweeping glulam timber arch ribs per span
    for (let r = 0; r < 7; r++) {
      const rz = -52 + (104 * r) / 6;
      const ribPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 12; k++) {
        const u = -1 + (2 * k) / 12;
        ribPts.push(new THREE.Vector3(cx + u * (halfW + 0.5), baseY + (1 - u * u) * (archRise + 0.35), rz));
      }
      const ribCurve = new THREE.CatmullRomCurve3(ribPts);
      parts.add("timber", new THREE.TubeGeometry(ribCurve, 20, 0.72, 6, false));
    }

    parts.addBoxBase("glassDark", halfW * 1.45, archRise * 0.48, 2.0, cx, baseY, z1 - 1.5);
    parts.addBoxBase("emissiveWarm", halfW * 1.25, archRise * 0.34, 2.3, cx, baseY + 1.2, z1 - 1.5);
    parts.addBoxBase("glassDark", halfW * 1.45, archRise * 0.48, 2.0, cx, baseY, z0 + 1.5);
  }

  return parts;
}

export const WESTMOUNT_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  dujiangyan: buildDujiangyan,
  "qingcheng-laojun": buildQingchengLaojun,
  "xiling-snow": buildXilingSnow,
  "anren-town": buildAnrenTown,
  "pingle-town": buildPingleTown,
  "bailu-pengzhou": buildBailuPengzhou,
  "tianfu-agro-expo": buildTianfuAgroExpo
};
