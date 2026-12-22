import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import {
  PartCollector,
  addBambooCluster,
  addCourtyardHall,
  addPolygonalRoof,
  addSichuanRoof
} from "./materials";

function buildIfsChengdu(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 165, 145, "warmStone");

  // Wide terraced retail podium (155m x 136m x 34m)
  parts.addBoxBase("limestone", 156, 32, 136, 0, 0, 0);
  parts.addBoxBase("glass", 148, 22, 138, 0, 4, 0);
  parts.addBoxBase("emissiveWarm", 142, 14, 138.4, 0, 6, 0);
  // Rooftop sky-garden terrace parapet at y = 32..34m
  parts.addBoxBase("warmStone", 158, 2.2, 138, 0, 32, 0);
  parts.addBoxBase("bambooGreen", 46, 1.8, 34, 0, 34.2, 24);

  // Helper for crisp chamfered luxury office tower
  const addIfsTower = (x: number, z: number, w: number, d: number, topH: number) => {
    const shaftH = topH - 34;
    parts.addBoxBase("glass", w, shaftH, d, x, 34, z);
    // Vertical limestone structural fins
    for (let i = -2; i <= 2; i++) {
      const off = (i / 2) * (w * 0.44);
      parts.addBoxBase("limestone", 1.5, shaftH, d + 1.2, x + off, 34, z);
    }
    for (let j = -1; j <= 1; j++) {
      const offZ = j * (d * 0.38);
      parts.addBoxBase("limestone", w + 1.2, shaftH, 1.5, x, 34, z + offZ);
    }
    // Mechanical tiers & night warm crown bands
    parts.addBoxBase("emissiveWarm", w + 0.5, 4.5, d + 0.5, x, topH - 18, z);
    parts.addBoxBase("emissiveWarm", w + 0.5, 3.8, d + 0.5, x, topH * 0.56, z);
    parts.addBoxBase("limestone", w + 1.6, 4.2, d + 1.6, x, topH - 4.2, z);
  };

  // Twin 248m Main Towers (Tower 1 & Tower 2) on the west/south-west frontage
  addIfsTower(-44, -22, 34, 34, 248);
  addIfsTower(-44, 24, 34, 34, 248);

  // Secondary Towers (Tower 3: 198m, Tower 4: 188m) on east side
  addIfsTower(38, -28, 30, 30, 198);
  addIfsTower(40, 26, 28, 28, 188);

  // Iconic Giant Climbing Panda sculpture clinging to the South-East podium facade corner!
  // Positioned at corner (x = +62, z = +68) peeking over the y = 34m rooftop terrace!
  const px = 56;
  const pz = 68.5;
  // Plump white torso hugging the podium wall
  parts.addSphere("pandaWhite", 6.2, 16, 12, px, 27.5, pz + 1.8, 1.05, 1.22, 0.85);
  // Large round white head peeking above the rooftop parapet (y = 35..41m)
  parts.addSphere("pandaWhite", 5.2, 16, 12, px - 0.5, 36.4, pz - 0.4, 1.08, 0.96, 1.0);
  // Black shoulder & chest saddle band
  parts.addSphere("pandaBlack", 5.8, 14, 10, px, 30.8, pz + 1.3, 1.06, 0.55, 0.86);
  // Black ears
  parts.addSphere("pandaBlack", 1.75, 10, 8, px - 4.2, 40.2, pz - 0.6);
  parts.addSphere("pandaBlack", 1.75, 10, 8, px + 3.2, 40.2, pz - 0.6);
  // Black eye patches + snout nose
  parts.addSphere("pandaBlack", 1.4, 10, 8, px - 2.3, 36.8, pz - 4.8, 1.15, 0.88, 0.6);
  parts.addSphere("pandaBlack", 1.4, 10, 8, px + 1.3, 36.8, pz - 4.8, 1.15, 0.88, 0.6);
  parts.addSphere("pandaBlack", 0.85, 8, 6, px - 0.5, 35.3, pz - 5.2, 1.2, 0.8, 0.8);
  // Black front arms reaching over the rooftop terrace edge
  parts.addSphere("pandaBlack", 2.3, 10, 8, px - 5.6, 33.8, pz - 1.5, 0.75, 1.25, 1.1);
  parts.addSphere("pandaBlack", 2.3, 10, 8, px + 4.8, 33.8, pz - 1.5, 0.75, 1.25, 1.1);
  // Black hind legs braced against the facade wall + tail
  parts.addSphere("pandaBlack", 2.6, 10, 8, px - 4.4, 21.5, pz + 2.8, 0.85, 1.2, 0.95);
  parts.addSphere("pandaBlack", 2.6, 10, 8, px + 4.4, 21.5, pz + 2.8, 0.85, 1.2, 0.95);
  parts.addSphere("pandaBlack", 1.35, 8, 6, px, 23.0, pz + 6.4);

  return parts;
}

function buildTaikooLi(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 210, 175, "warmStone");

  // Pedestrian stone-paved district plaza
  parts.addBoxBase("warmStone", 206, 1.2, 170, 0, 0, 0);

  // Ancient Daci Temple (大慈寺) crimson-walled sanctuary preserved right in the center!
  const tx = 0;
  const tz = -4;
  parts.addBoxBase("crimson", 64, 4.4, 78, tx, 1.2, tz);
  parts.addBoxBase("warmStone", 58, 4.6, 72, tx, 1.2, tz);
  addCourtyardHall(parts, 36, 16, 6.2, 4.8, tx, 1.2, tz + 18, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.0
  });
  addCourtyardHall(parts, 42, 18, 7.2, 5.8, tx, 1.2, tz - 12, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.2,
    doubleEave: true
  });

  // Modern low-rise Sichuan pitched-roof lane pavilions (Kuai Li & Man Li) wrapping all 4 sides
  const pavilions: Array<[number, number, number, number, number]> = [
    // West flank (Kuai Li)
    [-68, -56, 36, 20, 0],
    [-68, -20, 34, 22, 0],
    [-68, 18, 36, 20, 0],
    [-68, 54, 34, 22, 0],
    // East flank (Man Li)
    [68, -54, 34, 22, 0],
    [68, -16, 36, 20, 0],
    [68, 22, 34, 22, 0],
    [68, 56, 36, 20, 0],
    // North & South border blocks
    [-22, -62, 40, 20, 0],
    [24, -62, 38, 20, 0],
    [-24, 60, 38, 20, 0],
    [24, 60, 40, 20, 0]
  ];

  for (let i = 0; i < pavilions.length; i++) {
    const [px, pz, w, d, ry] = pavilions[i];
    const wallH = 8.4 + (i % 3) * 1.4;
    const roofH = 4.4 + (i % 2) * 0.9;
    // Contemporary glass + warm stone / timber retail ground floor
    parts.addBoxBase("glass", w, wallH, d, px, 1.2, pz, ry);
    parts.addBoxBase("emissiveWarm", w * 0.92, wallH * 0.58, d + 0.3, px, 2.0, pz, ry);
    parts.addBoxBase("warmStone", w + 0.8, 1.2, d + 0.8, px, 1.2 + wallH * 0.5, pz, ry);
    addSichuanRoof(parts, w, d, roofH, px, 1.2 + wallH, pz, ry, 1.8, "roofTile", "metal", "timber");
  }

  addBambooCluster(parts, -36, 1.2, 24, 5, 9, 6, 3);
  addBambooCluster(parts, 36, 1.2, -26, 5, 9, 6, 4);

  return parts;
}

function buildPandaTower339(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 72, 72, "warmStone");

  // Circular terraced podium base (R = 26m)
  parts.addCylBase("limestone", 27, 30, 6, 32, 0, 0, 0);
  parts.addCylBase("glass", 22, 24, 8, 32, 0, 6, 0);
  parts.addCylBase("emissiveWarm", 22.3, 22.3, 3.5, 32, 0, 8, 0);

  // Central concrete elevator core shaft (rising to 248m)
  parts.addCylBase("concrete", 5.2, 8.6, 244, 20, 0, 6, 0);

  // 4 soaring tapered curving concrete structural legs/ribs (TubeGeometry)
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const curvePts: THREE.Vector3[] = [];
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const y = 4 + t * 204;
      // Graceful hyperbolic taper inward toward observation pods
      const r = 7.4 + Math.pow(1 - t, 1.85) * 14.5;
      curvePts.push(new THREE.Vector3(cosA * r, y, sinA * r));
    }
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 2.2, 8, false);
    parts.add("concrete", tubeGeo);
  }

  // Structural horizontal bracing rings along the shaft
  for (const ringY of [58, 108, 156, 192]) {
    const t = ringY / 208;
    const rr = 7.6 + Math.pow(1 - t, 1.85) * 14.5;
    const ringGeo = new THREE.TorusGeometry(rr, 0.85, 8, 24);
    ringGeo.rotateX(Math.PI / 2);
    parts.add("limestone", ringGeo, { x: 0, y: ringY, z: 0 });
  }

  // Twin Stacked Flying-Saucer Observation Pods (y = 200m..224m)
  // Lower saucer pod (R = 23m)
  parts.addCylBase("concrete", 22.5, 12.0, 5.5, 32, 0, 198, 0);
  parts.addCylBase("glassDark", 23.0, 23.0, 4.8, 32, 0, 203.5, 0);
  parts.addCylBase("emissiveWarm", 23.4, 23.4, 1.8, 32, 0, 205.0, 0);
  parts.addCylBase("limestone", 14.0, 22.5, 3.2, 32, 0, 208.3, 0);

  // Upper revolving dining pod (R = 17.5m)
  parts.addCylBase("concrete", 17.0, 10.5, 4.2, 32, 0, 212, 0);
  parts.addCylBase("glassDark", 17.5, 17.5, 4.2, 32, 0, 216.2, 0);
  parts.addCylBase("emissiveWarm", 17.9, 17.9, 1.4, 32, 0, 217.6, 0);
  parts.addCylBase("limestone", 8.5, 17.0, 3.6, 32, 0, 220.4, 0);

  // Upper broadcast equipment mast & slender needle spire reaching exact 339m!
  parts.addCylBase("metal", 4.6, 7.2, 26, 16, 0, 224, 0);
  parts.addCylBase("metal", 2.0, 4.2, 42, 14, 0, 250, 0);
  parts.addCylBase("metal", 0.7, 1.8, 45, 12, 0, 292, 0);
  parts.addSphere("emissiveWarm", 1.4, 10, 8, 0, 338.2, 0);

  return parts;
}

function buildAnshunBridge(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 96, 26, "warmStone");

  // Jinjiang water channel strip under the bridge arches
  parts.addBoxBase("waterPool", 94, 0.8, 28, 0, 0, 0);

  // 4 stone masonry piers supporting the triple arches
  const pierXs = [-39, -13, 13, 39];
  for (const px of pierXs) {
    parts.addBoxBase("warmStone", 5.8, 8.8, 19.5, px, 0.5, 0);
    parts.addBoxBase("limestone", 6.4, 1.2, 21.0, px, 8.6, 0);
  }

  // Triple stone arches + arched spandrel masonry deck (spanning x = -44..+44)
  const archCenters = [-26, 0, 26];
  const archW = 20.5;
  for (const ax of archCenters) {
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI;
      const a1 = ((i + 1) / segs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const rx = Math.cos(am) * (archW * 0.5);
      const ry = 2.6 + Math.sin(am) * 5.6;
      const chord = (archW * 0.5 * Math.PI) / segs + 0.4;
      parts.addBox("warmStone", chord, 1.4, 18.2, ax + rx, ry, 0, 0, 0, am - Math.PI * 0.5);
      // Warm night lantern strip tracing the arch soffit
      parts.addBox("emissiveWarm", chord * 0.85, 0.5, 18.6, ax + rx, ry - 0.55, 0, 0, 0, am - Math.PI * 0.5);
    }
  }

  // Bridge carriageway deck & carved limestone balustrades
  parts.addBoxBase("limestone", 94, 1.6, 19.2, 0, 8.4, 0);
  parts.addBoxBase("warmStone", 94, 1.1, 0.8, 0, 10.0, 9.1);
  parts.addBoxBase("warmStone", 94, 1.1, 0.8, 0, 10.0, -9.1);

  // Central Ming-Qing Covered Bridge Pavilion (peaking at 22m)
  addCourtyardHall(parts, 44, 14.5, 4.6, 4.2, 0, 10.0, 0, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 0.9,
    doubleEave: true,
    glowFacade: true
  });

  // Flanking approach gate pavilions
  for (const gx of [-32, 32]) {
    addCourtyardHall(parts, 12, 12, 4.2, 3.2, gx, 10.0, 0, 0, {
      wallMat: "crimson",
      colMat: "timber",
      plinthH: 0.6,
      glowFacade: true
    });
  }

  return parts;
}

function buildWangjiangTower(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 34, 34, "warmStone");

  // Stone riverside terrace
  parts.addBoxBase("limestone", 32, 1.6, 32, 0, 0, 0);
  parts.addBoxBase("warmStone", 24, 1.4, 24, 0, 1.6, 0);

  // Lower 2 Square Tiers of Chongli Pavilion (崇丽阁)
  // Tier 1 (Square, y = 3..9.5)
  parts.addBoxBase("crimson", 15, 6.2, 15, 0, 3.0, 0);
  parts.addBoxBase("emissiveWarm", 15.3, 3.4, 15.3, 0, 4.2, 0);
  for (const sx of [-8.8, -3, 3, 8.8]) {
    for (const sz of [-8.8, 8.8]) {
      parts.addCylBase("crimson", 0.32, 0.36, 6.2, 8, sx, 3.0, sz);
    }
  }
  addPolygonalRoof(parts, 4, 14.2, 3.2, 0, 9.0, 0, Math.PI * 0.25, "roofTile", "brass");

  // Tier 2 (Square, y = 11.4..16.2)
  parts.addBoxBase("crimson", 11.8, 4.8, 11.8, 0, 11.4, 0);
  parts.addBoxBase("emissiveWarm", 12.1, 2.5, 12.1, 0, 12.4, 0);
  addPolygonalRoof(parts, 4, 11.8, 2.8, 0, 16.0, 0, Math.PI * 0.25, "roofTile", "brass");

  // Upper 2 Octagonal Tiers (transition from square to octagon!)
  // Tier 3 (Octagonal, y = 18.0..21.6)
  parts.addCylBase("crimson", 5.2, 5.4, 3.6, 8, 0, 18.0, 0, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 5.35, 5.35, 2.0, 8, 0, 18.7, 0, Math.PI / 8);
  addPolygonalRoof(parts, 8, 9.6, 2.6, 0, 21.4, 0, 0, "roofTile", "brass");

  // Tier 4 (Octagonal top tier + gilded finial reaching 27.9m)
  parts.addCylBase("crimson", 3.6, 3.8, 2.5, 8, 0, 23.0, 0, Math.PI / 8);
  addPolygonalRoof(parts, 8, 7.2, 3.2, 0, 25.2, 0, 0, "roofTile", "brass");
  parts.addCylBase("brass", 0.16, 0.55, 1.5, 10, 0, 26.4, 0);

  // Iconic Wangjiang Park bamboo grove accents around the terrace
  addBambooCluster(parts, -12, 1.6, -12, 4, 8, 3.5, 1);
  addBambooCluster(parts, 12, 1.6, 12, 4, 8, 3.5, 2);

  return parts;
}

function buildHejiangPavilion(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 36, 36, "warmStone");

  // Chamfered riverside stone promontory
  parts.addCylBase("warmStone", 17.5, 19.0, 2.2, 8, 0, 0, 0, Math.PI / 8);
  parts.addBoxBase("limestone", 30, 1.2, 26, 0, 2.2, 0);

  // Twin joined pavilions (10-column traditional riverfront twin pavilion, height = 16m)
  for (const px of [-6.2, 6.2]) {
    parts.addCylBase("crimson", 4.6, 4.8, 5.8, 8, px, 3.4, 0, Math.PI / 8);
    parts.addCylBase("emissiveWarm", 4.8, 4.8, 3.0, 8, px, 4.6, 0, Math.PI / 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.addCylBase("crimson", 0.28, 0.32, 5.8, 8, px + Math.cos(a) * 6.5, 3.4, Math.sin(a) * 6.5);
    }
    addPolygonalRoof(parts, 6, 8.8, 3.2, px, 9.0, 0, 0, "roofTile", "brass");
    // Upper crown pavilion tier
    parts.addCylBase("crimson", 3.2, 3.4, 2.2, 6, px, 11.4, 0);
    addPolygonalRoof(parts, 6, 6.2, 2.6, px, 13.4, 0, 0, "roofTile", "brass");
  }
  // Connecting covered corridor roof between the twin pavilions
  parts.addBoxBase("crimson", 10, 4.6, 5.5, 0, 3.4, 0);
  addSichuanRoof(parts, 10, 6.4, 2.6, 0, 8.0, 0, 0, 1.1, "roofTile", "brass", "timber");

  return parts;
}

function buildScuWangjiang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 145, 75, "warmStone");

  // Formal campus forecourt & lotus pond
  parts.addBoxBase("warmStone", 142, 1.2, 72, 0, 0, 0);
  parts.addBoxBase("waterPool", 68, 0.5, 22, 0, 0.9, 22);
  parts.addBoxBase("limestone", 72, 0.9, 1.2, 0, 1.2, 10.5);
  parts.addBoxBase("limestone", 72, 0.9, 1.2, 0, 1.2, 33.5);

  // Historic Red-Brick Administration Building (Mingde Building, height = 26m)
  const bZ = -14;
  parts.addBoxBase("limestone", 122, 2.4, 34, 0, 1.2, bZ);
  // Flanking terracotta red-brick wings + limestone colonnade bays
  parts.addBoxBase("terracotta", 114, 14.5, 28, 0, 3.6, bZ);
  parts.addBoxBase("emissiveWarm", 104, 10.2, 28.4, 0, 5.2, bZ);
  // Central projecting grand portico
  parts.addBoxBase("terracotta", 36, 16.5, 34, 0, 3.6, bZ + 1);
  for (let i = -3; i <= 3; i++) {
    parts.addCylBase("limestone", 0.65, 0.78, 13.5, 10, i * 4.5, 3.6, bZ + 17.5);
  }
  // Limestone window pilasters along the wings
  for (let i = -8; i <= 8; i++) {
    if (Math.abs(i) <= 2) continue;
    parts.addBoxBase("limestone", 1.3, 14.2, 29.0, i * 6.2, 3.6, bZ);
  }

  // Sweeping glazed Sichuan hip-and-gable roof (歇山顶, reaching 26m)
  addSichuanRoof(parts, 118, 30, 6.8, 0, 18.1, bZ, 0, 2.2, "roofTile", "brass", "limestone");
  // Central clock-tower pediment dormer roof
  addSichuanRoof(parts, 38, 22, 6.2, 0, 19.8, bZ + 1, 0, 1.8, "roofTile", "brass", "limestone");

  return parts;
}

export const JINJIANG_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "ifs-chengdu": buildIfsChengdu,
  "taikoo-li": buildTaikooLi,
  "panda-tower-339": buildPandaTower339,
  "anshun-bridge": buildAnshunBridge,
  "wangjiang-tower": buildWangjiangTower,
  "hejiang-pavilion": buildHejiangPavilion,
  "scu-wangjiang": buildScuWangjiang
};

