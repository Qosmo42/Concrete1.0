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

function addGenerousSkirt(
  parts: PartCollector,
  landmark: LandmarkManifest,
  shape: "rect" | "circle",
  w: number,
  d: number,
  mat: MaterialKey = "warmStone"
): number {
  const baseDepthM = parts.addFoundationSkirt(landmark, shape, w, d, mat);
  const targetDepthM = Math.max(
    7.5,
    Math.max(0, landmark.groundY - landmark.minFootprintY) * 100 + 7.5
  );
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

function addStrut(
  parts: PartCollector,
  mat: MaterialKey,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number
): void {
  const mid = p1.clone().lerp(p2, 0.5);
  const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
  parts.add(mat, new THREE.TubeGeometry(curve, 4, radius, 7, false));
}

// 55. 成都自然博物馆 (220 x 150 x 30 m)
function buildNaturalMuseum(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 220, 150, "warmStone");

  // Landscaped geological museum terrace & shallow reflecting pool
  parts.addBoxBase("warmStone", 214, 2.0, 144, 0, 0, 0);
  parts.addBoxBase("waterPool", 184, 0.6, 28, 0, 1.6, 52);
  parts.addBoxBase("limestone", 190, 1.4, 96, 0, 2.0, -10);

  // 6 Interlocking Angular Faceted Rock-Massif Volumes ("蜀山巨石", peaking at 30m)
  const massifs: Array<{
    pts: [number, number][];
    h: number;
    x: number;
    z: number;
    ry: number;
    capTiltX: number;
    capTiltZ: number;
    mat: MaterialKey;
  }> = [
    {
      pts: [[-28, -22], [18, -28], [32, 6], [6, 26], [-30, 14]],
      h: 19.5,
      x: -48,
      z: -16,
      ry: 0.14,
      capTiltX: 0.14,
      capTiltZ: -0.16,
      mat: "warmStone"
    },
    {
      pts: [[-26, -24], [24, -20], [28, 18], [-18, 26]],
      h: 21.5,
      x: -2,
      z: -20,
      ry: -0.1,
      capTiltX: -0.12,
      capTiltZ: 0.14,
      mat: "limestone"
    },
    {
      pts: [[-22, -20], [28, -24], [32, 14], [-14, 24]],
      h: 20.0,
      x: 48,
      z: -14,
      ry: 0.2,
      capTiltX: 0.16,
      capTiltZ: 0.12,
      mat: "warmStone"
    },
    {
      pts: [[-24, -18], [20, -22], [26, 12], [-18, 22]],
      h: 17.5,
      x: -66,
      z: 18,
      ry: -0.22,
      capTiltX: -0.14,
      capTiltZ: -0.12,
      mat: "limestone"
    },
    {
      pts: [[-24, -18], [24, -18], [28, 16], [-20, 20]],
      h: 19.5,
      x: 4,
      z: 18,
      ry: 0.08,
      capTiltX: 0.12,
      capTiltZ: -0.1,
      mat: "warmStone"
    },
    {
      pts: [[-22, -16], [24, -20], [22, 18], [-22, 16]],
      h: 18.0,
      x: 62,
      z: 16,
      ry: -0.16,
      capTiltX: -0.12,
      capTiltZ: 0.14,
      mat: "limestone"
    }
  ];

  for (const m of massifs) {
    parts.addPrismXZ(m.mat, m.pts, m.h, 3.4, m.x, m.z, m.ry, 0.45);
    parts.addBox(m.mat, 44, 5.2, 34, m.x, 3.4 + m.h, m.z, m.ry, m.capTiltX, m.capTiltZ);
  }

  // Dramatic Glowing Crevice Light Strips & Glazed Atrium Slots between the rock masses
  const crevices: Array<[number, number, number, number, number]> = [
    [-25, -4, 18, 24, 0.35],
    [24, -6, 18, 24, -0.28],
    [-32, 14, 15, 22, -0.45],
    [34, 12, 15, 22, 0.42]
  ];
  for (const [cx, cz, h, len, ry] of crevices) {
    parts.addBoxBase("glassDark", 7.5, h, len, cx, 3.4, cz, ry);
    parts.addBoxBase("emissiveWarm", 5.2, h - 2.0, len + 0.6, cx, 4.4, cz, ry);
  }
  parts.addBoxBase("glassDark", 136, 9.5, 10, 0, 3.4, 34);
  parts.addBoxBase("emissiveWarm", 128, 6.2, 10.4, 0, 4.8, 34);

  return parts;
}

// 56. 东郊记忆 · 红光厂遗存 (240 x 180 x 46 m)
function buildEasternSuburb(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 180, "warmStone");

  // Industrial cultural park paved plaza & open music square
  parts.addBoxBase("warmStone", 234, 1.6, 174, 0, 0, 0);
  parts.addBoxBase("concrete", 96, 0.8, 72, 12, 1.6, 36);

  // Open Music Square Stage Canopy (south-east plaza)
  parts.addBoxBase("metal", 36, 1.4, 24, 12, 2.4, 52);
  parts.addBoxBase("emissiveWarm", 32, 1.0, 18, 12, 11.2, 52);
  parts.addBoxBase("metal", 38, 1.8, 24, 12, 12.2, 52);
  for (const sx of [-4, 28]) {
    for (const sz of [42, 62]) {
      parts.addCylBase("metal", 0.5, 0.65, 9.8, 8, sx, 2.4, sz);
    }
  }

  // Iconic Soviet-era Sawtooth Red-Brick Industrial Factory Halls
  const buildSawtoothHall = (cx: number, cz: number, w: number, d: number, bays: number) => {
    parts.addBoxBase("terracotta", w, 12.5, d, cx, 1.6, cz);
    parts.addBoxBase("emissiveWarm", w - 6, 5.5, d + 0.4, cx, 4.8, cz);
    parts.addBoxBase("limestone", w + 2, 1.1, d + 2, cx, 14.1, cz);
    const bayW = w / bays;
    for (let b = 0; b < bays; b++) {
      const bx = cx - w * 0.5 + (b + 0.5) * bayW;
      parts.addBox("terracotta", bayW * 0.92, 3.6, d + 0.6, bx, 16.4, cz, 0, 0, -0.34);
      parts.addBox("glass", bayW * 0.25, 4.4, d + 0.2, bx + bayW * 0.34, 16.8, cz, 0, 0, 0.16);
    }
  };

  buildSawtoothHall(-58, -32, 92, 54, 5);
  buildSawtoothHall(48, -36, 84, 50, 4);
  buildSawtoothHall(-68, 36, 72, 48, 4);

  // Overhead Steel Pipe Gantry Bridge spanning the central industrial lane
  parts.addBoxBase("metal", 168, 2.4, 5.2, -4, 12.2, 4);
  parts.addBoxBase("terracotta", 168, 1.1, 1.4, -4, 14.8, 2.5);
  parts.addBoxBase("metal", 168, 0.9, 1.2, -4, 14.8, 5.5);
  for (const gx of [-78, -28, 22, 72]) {
    parts.addBoxBase("metal", 2.2, 11.0, 6.0, gx, 1.6, 4);
  }

  // Twin Towering 46m Cylindrical Brick Smokestacks
  for (const [sx, sz, h] of [[-12, -52, 46.0], [18, -56, 43.5]]) {
    parts.addBoxBase("concrete", 10, 4.5, 10, sx, 1.6, sz);
    parts.addCylBase("terracotta", 2.2, 4.2, h - 6.1, 20, sx, 6.1, sz);
    for (const ry of [24, 34, h - 3.5]) {
      const frac = (ry - 6.1) / (h - 6.1);
      const rr = 4.2 * (1 - frac) + 2.2 * frac + 0.35;
      parts.addCylBase("crimson", rr, rr, 1.2, 20, sx, ry, sz);
    }
    parts.addCylBase("emissiveWarm", 2.45, 2.45, 1.4, 20, sx, h - 2.2, sz);
    parts.addCylBase("metal", 2.7, 2.5, 0.8, 20, sx, h - 0.8, sz);
  }

  return parts;
}

// 57. 成都双流国际机场 CTU (960 x 560 x 78 m)
function buildShuangliuAirport(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 960, 560, "concrete");

  // Concrete airfield apron & central transit forecourt
  parts.addBoxBase("concrete", 950, 2.0, 548, 0, 0, 0);
  parts.addBoxBase("warmStone", 380, 1.2, 220, 0, 2.0, 58);

  // Dual Parallel Runways (North-West & South-East flanking the terminal apron)
  for (const rz of [-225, 225]) {
    parts.addBoxBase("glassDark", 910, 0.8, 42, 0, 2.0, rz);
    for (let m = -8; m <= 8; m++) {
      parts.addBoxBase("limestone", 28, 0.95, 2.2, m * 50, 2.05, rz);
    }
    parts.addBoxBase("emissiveWarm", 870, 0.45, 1.2, 0, 2.4, rz - 20);
    parts.addBoxBase("emissiveCool", 870, 0.45, 1.2, 0, 2.4, rz + 20);
  }

  // Sweeping Curved T1 (West) & T2 (East) Concourse Piers with Angled Boarding Fingers
  for (const side of [-1, 1]) {
    const hx = side * 165;
    const segs = 10;
    const arcR = 128;
    for (let i = 0; i < segs; i++) {
      const a = -0.42 * Math.PI + ((i + 0.5) / segs) * 0.84 * Math.PI;
      const segLen = (0.84 * Math.PI * arcR) / segs + 3.0;
      const wx = hx + side * Math.cos(a) * (arcR * 0.36);
      const wz = Math.sin(a) * arcR;
      const rot = side > 0 ? -a : a;

      parts.addBoxBase("glass", 34, 18, segLen, wx, 3.2, wz, rot);
      parts.addBoxBase("emissiveWarm", 30, 10, segLen - 2, wx, 6.2, wz, rot);
      parts.addBoxBase("metal", 42, 3.0, segLen + 3, wx, 21.2, wz, rot);
    }

    // 3 Angled Boarding Concourse Piers per terminal extending onto the apron
    for (let p = -1; p <= 1; p++) {
      const pierAng = p * 0.32;
      const pierLen = p === 0 ? 182 : 158;
      const px = hx + side * (56 + Math.cos(pierAng) * (pierLen * 0.38));
      const pz = Math.sin(pierAng) * (pierLen * 0.48);
      const ry = side > 0 ? -pierAng : pierAng;

      parts.addBoxBase("glass", pierLen, 12.5, 19, px, 3.2, pz, ry);
      parts.addBoxBase("emissiveWarm", pierLen - 6, 6.5, 19.5, px, 5.8, pz, ry);
      parts.addBoxBase("limestone", pierLen + 6, 2.2, 22, px, 15.7, pz, ry);

      for (const j of [-48, -12, 24, 58]) {
        for (const fz of [-1, 1]) {
          const jx = px + Math.cos(ry) * j + Math.sin(ry) * (fz * 15);
          const jz = pz - Math.sin(ry) * j + Math.cos(ry) * (fz * 15);
          parts.addBoxBase("concrete", 4.8, 4.8, 12, jx, 3.2, jz, ry);
        }
      }
    }
  }

  // Central Apron GTC Plaza & Inter-Terminal Skywalk
  parts.addCylBase("limestone", 44, 48, 4.5, 32, 0, 3.2, 82);
  parts.addCylBase("glass", 36, 40, 14, 28, 0, 7.7, 82);
  parts.addCylBase("emissiveWarm", 35, 35, 8, 28, 0, 10.0, 82);
  parts.addCylBase("metal", 42, 36, 2.6, 28, 0, 21.7, 82);
  parts.addBoxBase("glass", 240, 8.5, 16, 0, 9.5, 32);
  parts.addBoxBase("emissiveWarm", 234, 4.5, 16.4, 0, 11.2, 32);

  // Iconic 78m Shuangliu ATC Control Tower
  const atcX = 0;
  const atcZ = -28;
  parts.addCylBase("limestone", 16, 18, 5.0, 24, atcX, 3.2, atcZ);
  parts.addCylBase("limestone", 5.8, 8.6, 56.0, 20, atcX, 8.2, atcZ);
  parts.addCylBase("glassDark", 12.2, 9.4, 7.2, 20, atcX, 64.2, atcZ);
  parts.addCylBase("emissiveCool", 11.8, 9.2, 4.2, 20, atcX, 65.8, atcZ);
  parts.addCylBase("metal", 14.2, 12.2, 2.2, 20, atcX, 71.4, atcZ);
  parts.addCylBase("metal", 0.5, 1.2, 4.4, 10, atcX, 73.6, atcZ);
  parts.addSphere("emissiveWarm", 1.0, 10, 8, atcX, 77.6, atcZ);

  return parts;
}

// 58. 人民公园 · 保路纪念碑与鹤鸣茶社 (185 x 155 x 31.8 m)
function buildPeoplesPark(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 185, 155, "warmStone");

  parts.addBoxBase("warmStone", 180, 1.2, 150, 0, 0, 0);
  parts.addBoxBase("bambooGreen", 172, 0.7, 142, 0, 1.2, 0);

  // Artificial Lake curving across the east & south of the park
  parts.addCylBase("waterPool", 36, 38, 0.8, 32, 34, 1.3, 18);
  parts.addCylBase("waterPool", 28, 30, 0.8, 28, 48, 1.3, -18);
  parts.addBoxBase("limestone", 24, 1.8, 6.2, 40, 1.6, 0, 0.35);

  // Iconic 31.8m Stepped Stone Railway Protection Movement Monument (辛亥秋保路死事纪念碑)
  const mX = -16;
  const mZ = -6;
  parts.addCylBase("warmStone", 24, 26, 1.2, 32, mX, 1.9, mZ);
  parts.addBoxBase("limestone", 18, 1.8, 18, mX, 3.1, mZ);
  parts.addBoxBase("warmStone", 12, 2.2, 12, mX, 4.9, mZ);
  parts.addBoxBase("limestone", 7.4, 3.4, 7.4, mX, 7.1, mZ);
  parts.addCylBase("limestone", 2.0, 4.2, 18.5, 4, mX, 10.5, mZ, Math.PI / 4);
  parts.addBoxBase("emissiveWarm", 2.8, 1.2, 6.2, mX, 8.8, mZ);
  parts.addBoxBase("emissiveWarm", 6.2, 1.2, 2.8, mX, 8.8, mZ);
  parts.addConeBase("warmStone", 2.1, 2.8, 4, mX, 29.0, mZ, Math.PI / 4);

  // Traditional Timber Heming Teahouse (鹤鸣茶社) waterside pavilions
  addCourtyardHall(parts, 34, 16, 4.6, 3.8, 4, 1.9, 28, -0.22, {
    wallMat: "timber",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 0.9,
    doubleEave: true,
    glowFacade: true
  });
  addCourtyardHall(parts, 28, 14, 4.2, 3.4, 16, 1.9, -28, 0.18, {
    wallMat: "timber",
    colMat: "timber",
    roofMat: "roofTile",
    plinthH: 0.8,
    glowFacade: true
  });

  addBambooCluster(parts, -56, 1.9, -38, 6, 9.2, 7, 1);
  addBambooCluster(parts, -52, 1.9, 36, 5, 8.8, 6, 4);
  addBambooCluster(parts, 58, 1.9, 44, 5, 9.0, 6, 7);

  return parts;
}

// 59. 琴台路 · 汉唐坊街 (210 x 85 x 18 m)
function buildQintaiRoad(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 210, 85, "warmStone");

  parts.addBoxBase("warmStone", 206, 1.4, 81, 0, 0, 0);
  parts.addBoxBase("limestone", 198, 0.6, 18, 0, 1.4, 0);

  // Ornate Twin Han-Tang Triple-Bay Ceremonial Archway Gates (牌坊)
  for (const gx of [-86, 86]) {
    for (const pz of [-11.5, -4.2, 4.2, 11.5]) {
      parts.addBoxBase("limestone", 2.2, 1.8, 2.2, gx, 1.4, pz);
      parts.addCylBase("crimson", 0.62, 0.72, 11.2, 10, gx, 3.2, pz);
    }
    parts.addBoxBase("crimson", 2.8, 1.4, 24, gx, 10.6, 0);
    parts.addBoxBase("emissiveWarm", 3.2, 0.9, 9.0, gx, 11.0, 0);
    addSichuanRoof(parts, 8.2, 6.2, 2.8, gx, 11.6, -7.8, Math.PI / 2, 1.0, "roofTile", "brass", "crimson");
    addSichuanRoof(parts, 8.2, 6.2, 2.8, gx, 11.6, 7.8, Math.PI / 2, 1.0, "roofTile", "brass", "crimson");
    parts.addBoxBase("crimson", 3.0, 2.6, 9.2, gx, 12.0, 0);
    addSichuanRoof(parts, 10.4, 6.8, 3.6, gx, 14.4, 0, Math.PI / 2, 1.1, "roofTile", "brass", "crimson");
  }

  for (let i = -2; i <= 2; i++) {
    const bx = i * 32;
    for (const sz of [-1, 1]) {
      const bz = sz * 24;
      addCourtyardHall(parts, 26, 18, 6.2, 4.4, bx, 1.4, bz, 0, {
        wallMat: "warmStone",
        colMat: "crimson",
        roofMat: "roofTile",
        plinthH: 0.8,
        doubleEave: i % 2 === 0,
        glowFacade: true
      });
    }
  }

  return parts;
}

// 60. 九眼桥 (120 x 32 x 14 m)
function buildJiuyanqiao(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 120, 32, "warmStone");

  parts.addBoxBase("waterPool", 118, 0.8, 30, 0, 0, 0);

  const bridgeLen = 108;
  const archCount = 9;
  const spanW = bridgeLen / archCount;
  const bridgeD = 18.0;

  for (let i = 0; i <= archCount; i++) {
    const px = -bridgeLen * 0.5 + i * spanW;
    parts.addBoxBase("warmStone", 3.0, 6.2, bridgeD + 2.0, px, 0.4, 0);
  }

  for (let i = 0; i < archCount; i++) {
    const cx = -bridgeLen * 0.5 + (i + 0.5) * spanW;
    const camber = 2.6 * Math.cos((cx / (bridgeLen * 0.5)) * Math.PI * 0.44);
    const archR = 4.5;
    const segs = 10;
    for (let s = 0; s < segs; s++) {
      const am = ((s + 0.5) / segs) * Math.PI;
      const rx = Math.cos(am) * archR;
      const ry = 3.2 + camber * 0.4 + Math.sin(am) * archR;
      const chord = (archR * Math.PI) / segs + 0.35;
      parts.addBox("warmStone", chord, 1.2, bridgeD, cx + rx, ry, 0, 0, 0, am - Math.PI * 0.5);
      parts.addBox("emissiveWarm", chord * 0.88, 0.42, bridgeD + 0.4, cx + rx, ry - 0.5, 0, 0, 0, am - Math.PI * 0.5);
    }
    const deckY = 8.4 + camber;
    parts.addBoxBase("limestone", spanW + 0.6, 1.6, bridgeD, cx, deckY, 0);
    parts.addBoxBase("warmStone", spanW + 0.4, 1.2, 0.8, cx, deckY + 1.6, -bridgeD * 0.46);
    parts.addBoxBase("warmStone", spanW + 0.4, 1.2, 0.8, cx, deckY + 1.6, bridgeD * 0.46);
    parts.addBoxBase("emissiveWarm", 0.65, 1.0, 0.65, cx, deckY + 2.8, -bridgeD * 0.46);
    parts.addBoxBase("emissiveWarm", 0.65, 1.0, 0.65, cx, deckY + 2.8, bridgeD * 0.46);
  }

  for (const sx of [-1, 1]) {
    parts.addBoxBase("warmStone", 6.5, 8.6, bridgeD + 4, sx * 56.5, 0.4, 0);
  }

  return parts;
}

// 61. 玉林西路 · 城南烟火街区 (195 x 120 x 19 m)
function buildYulinWest(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 195, 120, "warmStone");

  parts.addBoxBase("warmStone", 190, 1.2, 115, 0, 0, 0);
  parts.addBoxBase("concrete", 186, 0.5, 18, 0, 1.2, 0);

  const blocks: Array<[number, number, number, number, number, MaterialKey]> = [
    [-64, -34, 48, 24, 15.5, "terracotta"],
    [-4, -36, 52, 24, 17.0, "warmStone"],
    [62, -34, 48, 24, 15.0, "terracotta"],
    [-58, 34, 52, 24, 16.0, "warmStone"],
    [6, 36, 48, 24, 14.5, "terracotta"],
    [66, 34, 44, 24, 16.5, "warmStone"]
  ];

  for (let i = 0; i < blocks.length; i++) {
    const [bx, bz, w, d, h, wallMat] = blocks[i];
    parts.addBoxBase(wallMat, w, h, d, bx, 1.2, bz);
    parts.addBoxBase("emissiveWarm", w - 4, 3.6, d + 0.5, bx, 1.8, bz);
    parts.addBoxBase("glassDark", w - 6, h - 6.0, d + 0.3, bx, 6.2, bz);
    parts.addBoxBase("limestone", w + 1.2, 0.9, d + 1.2, bx, 1.2 + h, bz);
    addSichuanRoof(parts, w, d, 2.2, bx, 1.2 + h + 0.8, bz, 0, 0.8, "roofTile", "warmStone", "timber");
  }

  addCourtyardHall(parts, 26, 16, 5.4, 3.6, -24, 1.2, 18, 0.08, {
    wallMat: "terracotta",
    colMat: "timber",
    roofMat: "roofTile",
    plinthH: 0.6,
    glowFacade: true
  });

  for (let i = -3; i <= 3; i++) {
    addBambooCluster(parts, i * 26, 1.2, -13, 3, 7.6, 3.2, i + 10);
    addBambooCluster(parts, i * 26 + 8, 1.2, 13, 3, 7.6, 3.2, i + 20);
  }

  return parts;
}

// 62. 望平街 · 猛追湾滨河文创区 (170 x 95 x 24 m)
function buildWangpingStreet(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 170, 95, "warmStone");

  parts.addBoxBase("waterPool", 166, 0.7, 22, 0, 0, -34);
  parts.addBoxBase("warmStone", 166, 2.0, 68, 0, 0, 10);
  parts.addBoxBase("limestone", 162, 1.2, 14, 0, 2.0, -18);
  parts.addBoxBase("timber", 154, 0.8, 10, 0, 1.4, -22);
  parts.addBoxBase("emissiveWarm", 150, 0.4, 0.8, 0, 2.1, -26.5);

  const lofts: Array<[number, number, number, number, number]> = [
    [-52, 12, 46, 32, 15.5],
    [0, 18, 42, 28, 17.6],
    [52, 12, 46, 32, 14.5]
  ];
  for (let i = 0; i < lofts.length; i++) {
    const [lx, lz, w, d, h] = lofts[i];
    parts.addBoxBase("terracotta", w, h, d, lx, 2.0, lz);
    parts.addBoxBase("glassDark", w - 6, h * 0.62, d + 0.4, lx, 4.2, lz);
    parts.addBoxBase("emissiveWarm", w - 10, 4.2, d + 0.6, lx, 3.2, lz);
    parts.addBoxBase("glass", w * 0.68, 3.6, d * 0.65, lx, 2.0 + h, lz);
    parts.addBoxBase("metal", w * 0.72, 0.8, d * 0.7, lx, 5.6 + h, lz);
  }

  for (const ax of [-26, 26]) {
    for (let k = 0; k < 4; k++) {
      const az = -2 + k * 9;
      parts.addBoxBase("timber", 14, 0.45, 0.45, ax, 8.6, az);
      parts.addSphere("emissiveWarm", 0.55, 8, 6, ax - 3, 8.2, az);
      parts.addSphere("emissiveWarm", 0.55, 8, 6, ax + 3, 8.2, az);
    }
  }

  return parts;
}

// 63. 成都万象城 (240 x 175 x 155 m)
function buildMixcChengdu(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 175, "warmStone");

  parts.addBoxBase("warmStone", 234, 2.4, 168, 0, 0, 0);
  parts.addBoxBase("waterPool", 48, 0.6, 36, -12, 2.2, 26);

  parts.addBoxBase("limestone", 174, 24, 58, -22, 2.4, -48);
  parts.addBoxBase("glass", 164, 18, 60, -22, 4.4, -48);
  parts.addBoxBase("emissiveWarm", 156, 11, 60.5, -22, 6.2, -48);

  parts.addBoxBase("limestone", 64, 22, 112, -78, 2.4, 14);
  parts.addBoxBase("glass", 66, 16, 102, -78, 4.4, 14);
  parts.addBoxBase("emissiveWarm", 66.5, 10, 96, -78, 6.2, 14);

  parts.addBoxBase("limestone", 68, 26, 98, 72, 2.4, 12);
  parts.addBoxBase("glass", 70, 18, 88, 72, 4.4, 12);
  parts.addBoxBase("emissiveWarm", 70.5, 11, 82, 72, 6.4, 12);

  parts.addBoxBase("bambooGreen", 54, 1.2, 34, -22, 26.4, -48);
  parts.addBoxBase("limestone", 42, 1.4, 28, -12, 11.5, 26);

  // Sleek 155m Glass-and-Limestone Office Tower
  const tx = 66;
  const tz = -34;
  const shaftH = 126;
  parts.addBoxBase("glass", 42, shaftH, 42, tx, 26.4, tz);
  for (let i = -2; i <= 2; i++) {
    parts.addBoxBase("limestone", 1.5, shaftH + 2, 43.4, tx + i * 9.5, 26.4, tz);
    parts.addBoxBase("limestone", 43.4, shaftH + 2, 1.5, tx, 26.4, tz + i * 9.5);
  }
  parts.addBoxBase("emissiveWarm", 42.6, 4.2, 42.6, tx, 94, tz);
  parts.addBoxBase("emissiveWarm", 42.6, 5.2, 42.6, tx, 144, tz);
  parts.addBoxBase("limestone", 44, 3.6, 44, tx, 151.4, tz);

  return parts;
}

// 64. 电子科技大学 · 清水河主楼 (240 x 160 x 44 m)
function buildUestcQingshuihe(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 160, "warmStone");

  parts.addBoxBase("warmStone", 234, 1.8, 154, 0, 0, 0);
  parts.addBoxBase("waterPool", 84, 0.6, 28, 0, 1.5, 48);
  addBambooCluster(parts, -82, 1.8, 48, 5, 9.0, 7, 2);
  addBambooCluster(parts, 82, 1.8, 48, 5, 9.0, 7, 5);

  const mZ = -22;
  parts.addBoxBase("limestone", 196, 3.2, 54, 0, 1.8, mZ);
  for (const sx of [-1, 1]) {
    const wx = sx * 64;
    parts.addBoxBase("warmStone", 68, 22, 42, wx, 5.0, mZ);
    parts.addBoxBase("glassDark", 60, 15, 42.5, wx, 7.5, mZ);
    parts.addBoxBase("emissiveWarm", 56, 10, 42.8, wx, 9.0, mZ);
    for (let c = -3; c <= 3; c++) {
      parts.addBoxBase("limestone", 1.8, 22, 44.4, wx + c * 9.4, 5.0, mZ);
    }
    parts.addBoxBase("limestone", 72, 2.4, 46, wx, 27.0, mZ);
  }

  parts.addBoxBase("limestone", 62, 33, 50, 0, 5.0, mZ);
  parts.addBoxBase("glass", 52, 26, 51, 0, 7.5, mZ);
  parts.addBoxBase("emissiveWarm", 46, 18, 51.4, 0, 10.0, mZ);
  for (let i = -3; i <= 3; i++) {
    parts.addCylBase("limestone", 0.75, 0.88, 28, 10, i * 7.2, 5.0, mZ + 26.5);
  }
  const crownGeo = new THREE.CylinderGeometry(42, 42, 56, 14, 1, false, 0, Math.PI);
  crownGeo.rotateX(Math.PI / 2);
  parts.add("limestone", crownGeo, { x: 0, y: 37.8, z: mZ, sx: 1.08, sy: 0.148, sz: 1 });
  parts.addBoxBase("brass", 84, 0.8, 54, 0, 38.2, mZ);

  parts.addCylBase("warmStone", 22, 24, 3.0, 8, 0, 1.8, 16, Math.PI / 8);
  parts.addCylBase("glassDark", 17, 19, 11.5, 8, 0, 4.8, 16, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 16.5, 16.5, 6.5, 8, 0, 6.5, 16, Math.PI / 8);
  addPolygonalRoof(parts, 8, 21.5, 4.2, 0, 16.3, 16, 0, "roofTile", "brass");

  return parts;
}

// 65. 温江 · 国色天乡摩天轮 (140 x 110 x 88 m)
function buildGuosetianxiang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 140, 110, "warmStone");

  parts.addBoxBase("waterPool", 136, 0.7, 26, 0, 0, 38);
  parts.addBoxBase("warmStone", 136, 2.0, 82, 0, 0, -12);
  parts.addBoxBase("bambooGreen", 128, 0.8, 74, 0, 2.0, -12);

  for (const [px, pz, mat] of [[-48, -6, "terracotta"], [48, -6, "crimson"]] as [number, number, MaterialKey][]) {
    parts.addBoxBase(mat, 24, 10.5, 22, px, 2.8, pz);
    parts.addBoxBase("emissiveWarm", 18, 5.0, 22.4, px, 4.6, pz);
    addPolygonalRoof(parts, 4, 18.5, 6.5, px, 13.3, pz, Math.PI / 4, "roofTile", "brass");
  }

  // Unmistakable 88-Meter Spoked Panoramic Ferris Wheel
  const wheelX = 0;
  const wheelZ = -10;
  const hubY = 48.0;
  const outerR = 39.2;
  const innerR = 34.4;

  for (const sz of [-11, 11]) {
    for (const sx of [-22, 22]) {
      parts.addBoxBase("limestone", 7.0, 3.2, 7.0, wheelX + sx, 2.8, wheelZ + sz);
      addStrut(
        parts,
        "metal",
        new THREE.Vector3(wheelX + sx, 5.2, wheelZ + sz),
        new THREE.Vector3(wheelX, hubY, wheelZ + sz * 0.72),
        1.15
      );
    }
  }
  const axleGeo = new THREE.CylinderGeometry(3.2, 3.2, 20, 20);
  axleGeo.rotateX(Math.PI / 2);
  parts.add("limestone", axleGeo, { x: wheelX, y: hubY, z: wheelZ });
  const hubGlow = new THREE.CylinderGeometry(3.8, 3.8, 20.6, 20);
  hubGlow.rotateX(Math.PI / 2);
  parts.add("emissiveWarm", hubGlow, { x: wheelX, y: hubY, z: wheelZ });

  for (const oz of [-3.2, 3.2]) {
    parts.add("limestone", new THREE.TorusGeometry(outerR, 0.78, 10, 48), { x: wheelX, y: hubY, z: wheelZ + oz });
    parts.add("metal", new THREE.TorusGeometry(innerR, 0.55, 8, 48), { x: wheelX, y: hubY, z: wheelZ + oz });
  }
  parts.add("emissiveWarm", new THREE.TorusGeometry(outerR - 2.4, 0.48, 8, 48), { x: wheelX, y: hubY, z: wheelZ });

  const spokeCount = 20;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const gx = wheelX + Math.cos(a) * outerR;
    const gy = hubY + Math.sin(a) * outerR;
    for (const oz of [-2.8, 2.8]) {
      addStrut(
        parts,
        "metal",
        new THREE.Vector3(wheelX, hubY, wheelZ + oz),
        new THREE.Vector3(gx, gy, wheelZ + oz),
        0.28
      );
    }
    parts.addBoxBase("glass", 3.4, 3.0, 3.8, gx, gy - 3.6, wheelZ);
    parts.addBoxBase("emissiveWarm", 2.8, 1.6, 4.0, gx, gy - 2.9, wheelZ);
    parts.addBoxBase("terracotta", 3.6, 0.6, 4.0, gx, gy - 0.8, wheelZ);
  }

  return parts;
}

// 66. 崇州 · 街子古镇（字库塔） (180 x 115 x 22 m)
function buildJieziChongzhou(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 180, 115, "warmStone");

  parts.addBoxBase("warmStone", 176, 1.4, 110, 0, 0, 0);
  parts.addBoxBase("waterPool", 172, 0.8, 28, 0, 0.8, 22);
  parts.addBoxBase("bambooGreen", 168, 1.0, 36, 0, 1.4, -36);

  // Covered Wooden Ruilong Bridge (瑞龙廊桥)
  const brX = 34;
  for (const pz of [6, 22, 38]) {
    parts.addBoxBase("warmStone", 8.5, 4.0, 4.5, brX, 0.8, pz);
  }
  parts.addBoxBase("timber", 9.6, 1.2, 42, brX, 4.2, 22);
  for (let i = -3; i <= 3; i++) {
    for (const sx of [-4.0, 4.0]) {
      parts.addCylBase("crimson", 0.28, 0.32, 4.2, 6, brX + sx, 5.4, 22 + i * 5.6);
    }
  }
  parts.addBoxBase("emissiveWarm", 7.8, 1.0, 38, brX, 8.2, 22);
  addSichuanRoof(parts, 41, 10.2, 3.2, brX, 9.6, 22, Math.PI / 2, 1.1, "roofTile", "brass", "timber");

  for (const bx of [-58, -22, 68]) {
    addCourtyardHall(parts, 28, 16, 4.8, 3.2, bx, 1.4, -8, 0, {
      wallMat: "warmStone",
      colMat: "timber",
      roofMat: "roofTile",
      plinthH: 0.6,
      glowFacade: true
    });
  }

  // Hexagonal 5-Tier Qing Dynasty Ziku Pagoda (字库塔) reaching exact 22.0m
  const pagX = -16;
  const pagZ = -24;
  parts.addCylBase("warmStone", 7.5, 8.5, 2.2, 6, pagX, 1.4, pagZ);
  let curY = 3.6;
  for (let t = 0; t < 5; t++) {
    const frac = t / 4;
    const r = 4.6 * (1 - frac * 0.56);
    const h = 2.6 - frac * 0.45;
    parts.addCylBase("warmStone", r * 0.88, r * 0.94, h, 6, pagX, curY, pagZ);
    parts.addCylBase("crimson", r * 0.96, r * 0.96, h * 0.36, 6, pagX, curY + h * 0.32, pagZ);
    parts.addCylBase("emissiveWarm", r * 0.65, r * 0.65, h * 0.3, 6, pagX, curY + h * 0.35, pagZ);
    addPolygonalRoof(parts, 6, r + 1.35, 1.35, pagX, curY + h - 0.1, pagZ, 0, "roofTile", "brass");
    curY += h + (t === 4 ? 1.35 : 0.72);
  }
  parts.addConeBase("brass", 0.48, Math.max(1.0, 22.0 - curY), 8, pagX, curY - 0.1, pagZ);

  addBambooCluster(parts, -68, 1.4, 42, 5, 8.0, 5, 3);
  addBambooCluster(parts, 72, 1.4, -36, 5, 8.5, 5, 8);

  return parts;
}

// 67. 蒲江 · 朝阳湖与明月村 (170 x 120 x 18 m)
function buildChaoyangPujiang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 170, 120, "warmStone");

  parts.addBoxBase("waterPool", 166, 0.8, 56, 0, 0, 28);
  parts.addBoxBase("warmStone", 166, 2.2, 62, 0, 0, -28);
  parts.addBoxBase("bambooGreen", 158, 2.4, 48, 0, 2.2, -32);
  parts.addBoxBase("bambooGreen", 112, 2.6, 26, -12, 4.6, -42);

  const dockPts = [
    new THREE.Vector3(-28, 2.2, -2),
    new THREE.Vector3(-4, 2.0, 20),
    new THREE.Vector3(24, 2.0, 28),
    new THREE.Vector3(46, 2.0, 14)
  ];
  const dockCurve = new THREE.CatmullRomCurve3(dockPts);
  const dockGeo = new THREE.TubeGeometry(dockCurve, 28, 2.4, 6, false);
  dockGeo.scale(1, 0.28, 1);
  dockGeo.translate(0, 2.0 * 0.72, 0);
  parts.add("timber", dockGeo);
  for (let i = 0; i <= 5; i++) {
    const p = dockCurve.getPoint(i / 5);
    parts.addCylBase("timber", 0.45, 0.55, 2.4, 6, p.x, 0.4, p.z);
    parts.addBoxBase("emissiveWarm", 0.45, 0.65, 0.45, p.x, 2.3, p.z + 1.6);
  }

  const studios: Array<[number, number, number, number, number, number, number]> = [
    [-46, -24, 28, 16, 4.6, 7.2, 0.14],
    [4, -36, 34, 18, 7.2, 7.8, -0.08],
    [52, -26, 26, 15, 4.6, 6.8, -0.22],
    [-18, -14, 24, 14, 2.2, 6.2, 0.06]
  ];
  for (const [sx, sz, w, d, baseY, wallH, ry] of studios) {
    parts.addBoxBase("terracotta", w, wallH, d, sx, baseY, sz, ry);
    parts.addBoxBase("emissiveWarm", w * 0.72, wallH * 0.52, d + 0.35, sx, baseY + 1.2, sz, ry);
    addSichuanRoof(parts, w + 1.5, d + 1.5, 3.2, sx, baseY + wallH, sz, ry, 1.6, "roofTile", "timber", "timber");
  }

  addBambooCluster(parts, -66, 4.6, -42, 6, 9.5, 7, 1);
  addBambooCluster(parts, 64, 4.6, -40, 6, 9.5, 7, 5);
  addBambooCluster(parts, 18, 4.6, -46, 5, 8.8, 6, 9);

  return parts;
}

// 68. 新都 · 宝光寺舍利塔 (155 x 175 x 30 m)
function buildBaoguangXindu(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 155, 175, "warmStone");

  parts.addBoxBase("warmStone", 150, 1.4, 170, 0, 0, 0);
  parts.addBoxBase("crimson", 142, 4.2, 2.2, 0, 1.4, -78);
  parts.addBoxBase("crimson", 142, 4.2, 2.2, 0, 1.4, 78);
  parts.addBoxBase("crimson", 2.2, 4.2, 156, -70, 1.4, 0);
  parts.addBoxBase("crimson", 2.2, 4.2, 156, 70, 1.4, 0);

  addCourtyardHall(parts, 38, 16, 5.2, 3.6, 0, 1.4, 58, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 0.9
  });
  addCourtyardHall(parts, 48, 20, 6.2, 4.4, 0, 1.4, -18, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 1.1,
    doubleEave: true
  });
  addCourtyardHall(parts, 52, 20, 6.4, 4.4, 0, 1.4, -56, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 1.1
  });
  for (const sx of [-48, 48]) {
    parts.addBoxBase("warmStone", 12, 5.2, 92, sx, 1.4, -8);
    addSichuanRoof(parts, 92, 13, 2.6, sx, 6.6, -8, Math.PI / 2, 1.0, "roofTile");
  }

  // 30m 13-Tier Closely-Eaved Brick Pagoda ("东方斜塔", tilted ~3 deg = 0.052 rad)
  const pagX = 0;
  const pagZ = 20;
  const leanRad = 0.052;
  parts.addBoxBase("limestone", 18, 2.2, 18, pagX, 1.4, pagZ);
  parts.addBoxBase("warmStone", 13, 1.4, 13, pagX, 3.6, pagZ);

  const pivotY = 5.0;
  const addTiltedCyl = (
    mat: MaterialKey,
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    localYBase: number
  ) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
    g.translate(0, localYBase + h * 0.5, 0);
    parts.add(mat, g, { x: pagX, y: pivotY, z: pagZ, rz: leanRad });
  };

  addTiltedCyl("warmStone", 4.6, 4.9, 5.4, 4, 0);
  addTiltedCyl("terracotta", 4.8, 4.8, 1.6, 4, 1.8);

  let ly = 5.4;
  for (let t = 0; t < 13; t++) {
    const frac = t / 12;
    const bodyR = 4.4 * (1 - frac * 0.56);
    const eaveR = bodyR + 1.05 - frac * 0.42;
    const tierH = 1.42 - frac * 0.34;
    addTiltedCyl("warmStone", bodyR * 0.94, bodyR, tierH * 0.65, 4, ly);
    addTiltedCyl("roofTile", bodyR * 0.92, eaveR, tierH * 0.48, 4, ly + tierH * 0.55);
    if (t % 3 === 0) {
      addTiltedCyl("emissiveWarm", bodyR * 0.98, bodyR * 0.98, 0.35, 4, ly + tierH * 0.25);
    }
    ly += tierH;
  }
  addTiltedCyl("brass", 0.22, 0.95, Math.max(1.8, 25.0 - ly), 10, ly);

  addBambooCluster(parts, -36, 1.4, 40, 4, 8.2, 5, 2);
  addBambooCluster(parts, 36, 1.4, 40, 4, 8.2, 5, 6);

  return parts;
}

// 69. 简阳 · 东来印象 (280 x 210 x 36 m)
function buildDonglaiJianyang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 280, 210, "warmStone");

  parts.addBoxBase("waterPool", 42, 0.7, 202, 116, 0, 0);
  parts.addBoxBase("warmStone", 232, 2.4, 202, -20, 0, 0);
  parts.addBoxBase("limestone", 190, 1.4, 154, -22, 2.4, 0);

  const crystals: Array<{
    pts: [number, number][];
    h: number;
    x: number;
    z: number;
    ry: number;
    roofTiltX: number;
    roofTiltZ: number;
    mat: MaterialKey;
  }> = [
    {
      pts: [[-34, -26], [30, -28], [38, 12], [-8, 30], [-38, 10]],
      h: 23.5,
      x: -54,
      z: -42,
      ry: 0.16,
      roofTiltX: 0.14,
      roofTiltZ: -0.18,
      mat: "limestone"
    },
    {
      pts: [[-36, -24], [32, -20], [34, 22], [-28, 26]],
      h: 21.0,
      x: -52,
      z: 46,
      ry: -0.14,
      roofTiltX: -0.14,
      roofTiltZ: 0.15,
      mat: "metal"
    },
    {
      pts: [[-26, -22], [28, -18], [26, 22], [-22, 24]],
      h: 20.5,
      x: 42,
      z: -38,
      ry: -0.2,
      roofTiltX: 0.16,
      roofTiltZ: 0.14,
      mat: "limestone"
    },
    {
      pts: [[-24, -18], [26, -22], [24, 18], [-22, 20]],
      h: 17.5,
      x: 44,
      z: 42,
      ry: 0.22,
      roofTiltX: -0.15,
      roofTiltZ: -0.12,
      mat: "warmStone"
    }
  ];

  for (const c of crystals) {
    parts.addPrismXZ(c.mat, c.pts, c.h, 3.8, c.x, c.z, c.ry, 0.5);
    parts.addBox("glassDark", 48, c.h * 0.58, 36, c.x, 3.8 + c.h * 0.45, c.z, c.ry);
    parts.addBox("emissiveWarm", 44, c.h * 0.36, 36.6, c.x, 3.8 + c.h * 0.42, c.z, c.ry);
    parts.addBox(c.mat, 58, 4.8, 44, c.x, 3.8 + c.h, c.z, c.ry, c.roofTiltX, c.roofTiltZ);
  }

  parts.addBoxBase("waterPool", 42, 0.5, 42, -6, 3.6, 2);
  parts.addBoxBase("emissiveWarm", 140, 0.4, 2.2, -16, 3.9, 2);

  return parts;
}

// 70. 金堂 · 五凤溪古镇 (180 x 110 x 18 m)
function buildWufengxiJintang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 180, 110, "warmStone");

  parts.addBoxBase("waterPool", 174, 0.8, 36, 0, 0, 34);
  parts.addBoxBase("warmStone", 174, 2.0, 72, 0, 0, -18);
  parts.addBoxBase("warmStone", 164, 2.4, 48, 0, 2.0, -28);
  parts.addBoxBase("bambooGreen", 156, 2.2, 26, 0, 4.4, -38);

  parts.addBoxBase("warmStone", 9.0, 3.2, 38, -12, 0.6, 34);
  parts.addBoxBase("limestone", 9.4, 1.0, 18, -12, 4.0, 34);
  parts.addBoxBase("emissiveWarm", 8.8, 0.6, 16, -12, 3.6, 34);

  addCourtyardHall(parts, 36, 20, 6.2, 4.2, -10, 4.4, -26, 0, {
    wallMat: "warmStone",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 1.0,
    doubleEave: true,
    glowFacade: true
  });
  for (const [hx, hz, baseY] of [[-56, 4, 2.0], [34, 2, 2.0], [-52, -22, 4.4], [48, -22, 4.4]]) {
    addCourtyardHall(parts, 28, 16, 4.8, 3.2, hx, baseY, hz, 0, {
      wallMat: "timber",
      colMat: "timber",
      roofMat: "roofTile",
      plinthH: 0.7,
      glowFacade: true
    });
  }
  parts.addBoxBase("limestone", 8.0, 3.8, 42, 14, 1.4, -12);
  addBambooCluster(parts, -68, 6.6, -40, 5, 8.2, 6, 4);
  addBambooCluster(parts, 68, 6.6, -40, 5, 8.2, 6, 8);

  return parts;
}

// 71. 双流 · 黄龙溪古镇 (210 x 125 x 17 m)
function buildHuanglongxi(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 210, 125, "warmStone");

  parts.addBoxBase("warmStone", 206, 1.4, 120, 0, 0, 0);
  parts.addBoxBase("waterPool", 44, 0.8, 118, 78, 0.8, 0);
  parts.addBoxBase("waterPool", 156, 0.7, 10, -22, 1.0, 0);

  parts.addBoxBase("limestone", 154, 0.6, 12, -22, 1.4, -10);
  parts.addBoxBase("limestone", 154, 0.6, 12, -22, 1.4, 10);

  parts.addBoxBase("timber", 10, 1.2, 18, -12, 2.2, 0);
  for (const sx of [-4.0, 4.0]) {
    for (const sz of [-6, 0, 6]) {
      parts.addCylBase("crimson", 0.26, 0.3, 3.8, 6, -12 + sx, 3.4, sz);
    }
  }
  parts.addBoxBase("emissiveWarm", 8.2, 0.8, 14, -12, 6.4, 0);
  addSichuanRoof(parts, 18, 10.6, 2.8, -12, 7.2, 0, Math.PI / 2, 1.0, "roofTile", "brass", "timber");

  for (const rz of [-36, -18, 18, 36]) {
    for (const sz of [-5, 5]) {
      parts.addCylBase("timber", 0.3, 0.34, 3.6, 6, 56, 0.8, rz + sz);
    }
    parts.addBoxBase("timber", 22, 5.4, 13, 46, 2.2, rz);
    parts.addBoxBase("emissiveWarm", 18, 2.8, 13.4, 46, 3.4, rz);
    addSichuanRoof(parts, 23, 14, 3.0, 46, 7.6, rz, 0, 1.1, "roofTile");
  }

  addCourtyardHall(parts, 36, 22, 5.8, 4.2, -52, 1.4, -34, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 1.0,
    doubleEave: true,
    glowFacade: true
  });
  for (const bx of [-58, -18, 14]) {
    addCourtyardHall(parts, 26, 15, 4.4, 3.0, bx, 1.4, 32, 0, {
      wallMat: "warmStone",
      colMat: "timber",
      roofMat: "roofTile",
      plinthH: 0.6,
      glowFacade: true
    });
  }

  addBambooCluster(parts, -18, 1.4, -36, 6, 9.6, 6, 2);
  addBambooCluster(parts, 44, 1.4, 0, 4, 8.2, 4, 6);

  return parts;
}

// 72. 龙泉驿 · 洛带博客楼 (145 x 145 x 22 m)
function buildLuodaiLongquan(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "circle", 145, 145, "warmStone");

  parts.addCylBase("warmStone", 68, 70, 1.6, 48, 0, 0, 0);
  parts.addCylBase("waterPool", 18, 18, 0.5, 24, 0, 1.4, 54);

  const rOut = 46.0;
  const rIn = 27.0;
  const wallH = 16.5;

  const wallProfile: THREE.Vector2[] = [
    new THREE.Vector2(rIn, 1.6),
    new THREE.Vector2(rIn, 1.6 + wallH),
    new THREE.Vector2(rOut, 1.6 + wallH),
    new THREE.Vector2(rOut, 1.6),
    new THREE.Vector2(rIn, 1.6)
  ];
  parts.add("warmStone", new THREE.LatheGeometry(wallProfile, 48), undefined, true);

  parts.addCylBase("terracotta", rOut + 0.35, rOut + 0.55, 5.2, 48, 0, 1.6, 0);
  parts.addBoxBase("crimson", 12, 8.5, 8.5, 0, 1.6, rOut - 2.0);
  parts.addBoxBase("emissiveWarm", 8.5, 5.8, 9.2, 0, 2.2, rOut - 2.0);

  for (let floor = 1; floor <= 3; floor++) {
    const fy = 1.6 + floor * 4.1;
    const deckRing = new THREE.TorusGeometry(rIn - 1.4, 1.2, 6, 44);
    deckRing.rotateX(Math.PI / 2);
    deckRing.scale(1, 0.32, 1);
    parts.add("timber", deckRing, { x: 0, y: fy, z: 0 });

    const lanternRing = new THREE.TorusGeometry(rIn - 2.2, 0.38, 6, 44);
    lanternRing.rotateX(Math.PI / 2);
    parts.add("emissiveWarm", lanternRing, { x: 0, y: fy + 1.4, z: 0 });
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    parts.addCylBase("crimson", 0.32, 0.36, wallH, 6, Math.cos(a) * (rIn - 2.2), 1.6, Math.sin(a) * (rIn - 2.2));
  }

  const roofProfile: THREE.Vector2[] = [
    new THREE.Vector2(rIn - 3.6, 16.8),
    new THREE.Vector2((rIn + rOut) * 0.5, 22.0),
    new THREE.Vector2(rOut + 2.8, 17.2),
    new THREE.Vector2(rOut + 2.8, 16.4),
    new THREE.Vector2((rIn + rOut) * 0.5, 21.0),
    new THREE.Vector2(rIn - 3.6, 16.0)
  ];
  parts.add("roofTile", new THREE.LatheGeometry(roofProfile, 48), undefined, true);

  const ridgeRing = new THREE.TorusGeometry((rIn + rOut) * 0.5, 0.45, 6, 48);
  ridgeRing.rotateX(Math.PI / 2);
  parts.add("warmStone", ridgeRing, { x: 0, y: 21.8, z: 0 });

  addCourtyardHall(parts, 22, 16, 4.8, 3.6, 0, 1.6, -2, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    roofMat: "roofTile",
    plinthH: 0.8,
    glowFacade: true
  });

  return parts;
}

export const EXTENDED_CHENGDU_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "natural-museum": buildNaturalMuseum,
  "eastern-suburb": buildEasternSuburb,
  "shuangliu-airport": buildShuangliuAirport,
  "peoples-park": buildPeoplesPark,
  "qintai-road": buildQintaiRoad,
  jiuyanqiao: buildJiuyanqiao,
  "yulin-west": buildYulinWest,
  "wangping-street": buildWangpingStreet,
  "mixc-chengdu": buildMixcChengdu,
  "uestc-qingshuihe": buildUestcQingshuihe,
  guosetianxiang: buildGuosetianxiang,
  "jiezi-chongzhou": buildJieziChongzhou,
  "chaoyang-pujiang": buildChaoyangPujiang,
  "baoguang-xindu": buildBaoguangXindu,
  "donglai-jianyang": buildDonglaiJianyang,
  "wufengxi-jintang": buildWufengxiJintang,
  huanglongxi: buildHuanglongxi,
  "luodai-longquan": buildLuodaiLongquan
};

