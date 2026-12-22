import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import {
  PartCollector,
  addBambooCluster,
  addCourtyardHall,
  addPolygonalRoof,
  addSichuanRoof
} from "./materials";

function buildTianfuSquare(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 210, 175, "warmStone");

  // Outer stone esplanade deck (y = 0..1.4)
  parts.addBoxBase("warmStone", 206, 1.4, 170, 0, 0, 0);

  // Circular sunken Taiji plaza bowl on the south-central forecourt (z = +26)
  const plazaZ = 24;
  const outerR = 54;
  // Concentric stepped amphitheater terraces surrounding the sunken basin
  parts.addCylBase("limestone", outerR + 6, outerR + 8, 1.0, 48, 0, 1.4, plazaZ);
  parts.addCylBase("warmStone", outerR - 4, outerR, 0.8, 48, 0, 1.1, plazaZ);
  parts.addCylBase("waterPool", outerR - 11, outerR - 11, 0.45, 48, 0, 0.9, plazaZ);

  // Sculpted Taiji yin-yang sweeping arcs inside the sunken plaza
  const taijiR = 32;
  const yinShape = new THREE.Shape();
  yinShape.absarc(0, 0, taijiR, -Math.PI * 0.5, Math.PI * 0.5, false);
  yinShape.absarc(0, taijiR * 0.5, taijiR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, true);
  yinShape.absarc(0, -taijiR * 0.5, taijiR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, false);
  const yinGeo = new THREE.ExtrudeGeometry(yinShape, { depth: 0.75, bevelEnabled: false });
  yinGeo.rotateX(-Math.PI / 2);
  parts.add("limestone", yinGeo, { x: 0, y: 1.0, z: plazaZ });

  // Yin & Yang center medallions + warm night ring glow
  parts.addCylBase("limestone", 5.8, 6.2, 1.1, 24, 0, 1.2, plazaZ - taijiR * 0.5);
  parts.addCylBase("warmStone", 5.8, 6.2, 1.1, 24, 0, 1.2, plazaZ + taijiR * 0.5);
  parts.addCylBase("brass", 2.2, 2.4, 1.3, 18, 0, 1.2, plazaZ - taijiR * 0.5);
  parts.addCylBase("emissiveWarm", taijiR + 0.6, taijiR + 0.6, 0.35, 48, 0, 1.35, plazaZ);

  // North side: Sichuan Science & Technology Museum neoclassical building (height = 36m)
  const musZ = -48;
  parts.addBoxBase("limestone", 136, 4.2, 56, 0, 1.4, musZ);
  // Broad ceremonial steps leading down toward the plaza
  for (let s = 0; s < 4; s++) {
    parts.addBoxBase("warmStone", 68 - s * 4, 0.7, 6 + s * 2.5, 0, 1.4 + (3 - s) * 0.7, musZ + 30 + s * 1.6);
  }
  // Main recessed neoclassical facade & upper attic
  parts.addBoxBase("limestone", 122, 24.5, 44, 0, 5.6, musZ - 2);
  parts.addBoxBase("glass", 98, 19, 38, 0, 7.2, musZ + 2);
  parts.addBoxBase("emissiveWarm", 72, 14, 38.4, 0, 8.5, musZ + 2);
  // Monumental portico colonnade (10 fluted columns)
  for (let i = 0; i < 10; i++) {
    const cx = -45 + i * 10;
    parts.addCylBase("limestone", 1.35, 1.6, 22, 12, cx, 5.6, musZ + 21);
  }
  // Portico entablature & stepped museum crown reaching exact 36m
  parts.addBoxBase("limestone", 126, 3.6, 48, 0, 27.6, musZ);
  parts.addBoxBase("warmStone", 94, 4.8, 32, 0, 31.2, musZ - 1);

  return parts;
}

function buildChengduMuseum(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 145, 78, "warmStone");

  // Sculpted stepped granite plinth
  parts.addBoxBase("warmStone", 142, 2.2, 74, 0, 0, 0);

  // Dark glazed architectural core & subtle warm interior lobby light
  parts.addBoxBase("glassDark", 132, 33, 62, -2, 2.2, 0);
  parts.addBoxBase("emissiveWarm", 126, 26, 56, -2, 4.5, 0);

  // Cantilevered stepped upper crown peaking at 46.9m on the west/north-west side
  parts.addBoxBase("glassDark", 78, 9.8, 56, -24, 35.2, 0);
  parts.addBoxBase("limestone", 80, 1.9, 58, -24, 45.0, 0);
  parts.addBoxBase("limestone", 134, 1.8, 64, -2, 33.4, 0);

  // Iconic folded vertical warm-brass copper mesh louver facade wrapping around the volume
  const louverCountX = 28;
  for (let i = 0; i <= louverCountX; i++) {
    const lx = -67 + (130 * i) / louverCountX;
    const isTallCrown = lx < 15;
    const h = isTallCrown ? 43.4 : 31.6;
    const foldOff = (i % 2 === 0 ? 1 : -1) * 1.1;
    parts.addBoxBase("brass", 0.9, h, 2.6, lx, 2.2, 32.0 + foldOff);
    parts.addBoxBase("brass", 0.9, h, 2.6, lx, 2.2, -32.0 - foldOff);
  }
  const louverCountZ = 12;
  for (let j = 0; j <= louverCountZ; j++) {
    const lz = -29 + (58 * j) / louverCountZ;
    parts.addBoxBase("brass", 2.4, 43.4, 0.9, -68.4, 2.2, lz);
    parts.addBoxBase("brass", 2.4, 31.6, 0.9, 64.4, 2.2, lz);
  }

  // Carved diagonal entrance canyon on the east plaza side
  parts.addBoxBase("limestone", 28, 12, 66, 44, 2.2, 0);
  parts.addBoxBase("emissiveWarm", 18, 9, 66.5, 44, 3.0, 0);

  return parts;
}

function buildKuanzhai(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 240, 140, "warmStone");

  // Paved slate-stone historic block deck
  parts.addBoxBase("warmStone", 236, 1.1, 136, 0, 0, 0);

  // 3 parallel East-West alleys (Kuan Alley z=-40, Zhai Alley z=0, Jing Alley z=+40)
  // Built as 4 rows of Sichuan siheyuan courtyard houses + gable firewalls + inner courtyards
  const laneRowsZ = [-53, -24, 24, 53];
  for (let r = 0; r < laneRowsZ.length; r++) {
    const rz = laneRowsZ[r];
    for (let c = 0; c < 8; c++) {
      const rx = -98 + c * 28;
      const w = 22 + ((c + r) % 2) * 2;
      const d = 18;
      const wallH = 4.6 + ((c * 3 + r) % 3) * 0.7;
      const roofH = 3.6 + ((c + r) % 2) * 0.6;
      addCourtyardHall(parts, w, d, wallH, roofH, rx, 1.1, rz, 0, {
        wallMat: (c + r) % 3 === 0 ? "limestone" : "warmStone",
        colMat: "timber",
        plinthH: 0.6,
        glowFacade: true
      });
      // Stepped Sichuan gable firewall (Matouqiang) between siheyuan yards
      parts.addBoxBase("limestone", 1.2, wallH + 2.4, d + 2.6, rx + w * 0.5 + 1.5, 1.1, rz);
      parts.addBoxBase("roofTile", 1.8, 0.6, d + 3.2, rx + w * 0.5 + 1.5, 1.1 + wallH + 2.4, rz);
    }
  }

  // Central Zhai Alley courtyard wings & gateway paifang markers
  for (let c = 0; c < 6; c++) {
    const rx = -80 + c * 32;
    addCourtyardHall(parts, 18, 13, 4.4, 3.4, rx, 1.1, -6.5, Math.PI * 0.5, {
      wallMat: "warmStone",
      colMat: "timber",
      plinthH: 0.5,
      glowFacade: true
    });
    addBambooCluster(parts, rx + 12, 1.1, 6.5, 4, 7.5, 3.2, c + 1);
  }

  // East & West alley entrance gatehouses (peaks at ~11m)
  for (const gx of [-114, 114]) {
    for (const gz of [-38, 0, 38]) {
      addCourtyardHall(parts, 6, 12, 5.4, 3.9, gx, 1.1, gz, Math.PI * 0.5, {
        wallMat: "timber",
        colMat: "crimson",
        plinthH: 0.6,
        glowFacade: true
      });
    }
  }

  return parts;
}

function buildWuhouShrine(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 180, 150, "warmStone");

  // Compound stone terrace
  parts.addBoxBase("warmStone", 176, 1.2, 146, 0, 0, 0);

  // Outer crimson compound walls
  parts.addBoxBase("crimson", 168, 5.2, 2.4, 0, 1.2, 68);
  parts.addBoxBase("crimson", 168, 5.2, 2.4, 0, 1.2, -68);
  parts.addBoxBase("crimson", 2.4, 5.2, 136, -82, 1.2, 0);
  parts.addBoxBase("crimson", 2.4, 5.2, 136, 82, 1.2, 0);

  // Iconic "Red Wall Bamboo Path" (红墙竹影) along the west inner corridor
  parts.addBoxBase("crimson", 2.2, 5.4, 112, -38, 1.2, -4);
  parts.addBoxBase("roofTile", 3.4, 0.9, 113, -38, 6.6, -4);
  parts.addBoxBase("crimson", 2.2, 5.4, 112, -52, 1.2, -4);
  parts.addBoxBase("roofTile", 3.4, 0.9, 113, -52, 6.6, -4);
  for (let i = 0; i < 7; i++) {
    addBambooCluster(parts, -45, 1.2, -52 + i * 17, 5, 9.5, 4.2, i + 10);
  }

  // Huiling Mound garden & circular stone enclosure on far west
  parts.addCylBase("warmStone", 21, 23, 2.2, 24, -64, 1.2, -16);
  parts.addSphere("bambooGreen", 16, 14, 8, -64, 3.2, -16, 1.0, 0.55, 1.0);

  // Axial triple courtyard temple sequence (South Gate -> Han Zhaolie Hall -> Zhuge Liang Hall)
  addCourtyardHall(parts, 34, 15, 6.2, 5.2, 22, 1.2, 52, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.2
  });
  // Main Hall of Liu Bei (Han Zhaolie Temple)
  addCourtyardHall(parts, 52, 22, 7.0, 5.2, 22, 1.2, 14, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.8,
    doubleEave: true
  });
  // Hall of Zhuge Liang (rear axial sanctuary, peaking at ~18m)
  addCourtyardHall(parts, 46, 20, 6.6, 4.8, 22, 1.2, -32, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.6,
    doubleEave: true
  });

  // Side cloister corridors flanking the central courtyards
  for (const sx of [-10, 54]) {
    addCourtyardHall(parts, 10, 48, 4.8, 3.4, sx, 1.2, 14, Math.PI * 0.5, {
      wallMat: "crimson",
      colMat: "timber",
      plinthH: 0.9
    });
  }

  return parts;
}

function buildDufuCottage(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 195, 165, "warmStone");

  // Parkland earthen-stone ground & winding Huanhua Stream
  parts.addBoxBase("warmStone", 190, 1.0, 160, 0, 0, 0);
  // Winding Huanhua stream channel across the south/west edge
  const streamPts: [number, number][] = [
    [-90, 42], [-45, 36], [0, 46], [48, 38], [90, 44],
    [90, 62], [48, 56], [0, 64], [-45, 54], [-90, 60]
  ];
  parts.addPrismXZ("waterPool", streamPts, 0.55, 0.7, 0, 0);

  // Arched stone & timber bridge spanning Huanhua Stream
  parts.addBoxBase("limestone", 12, 2.2, 24, 0, 0.8, 52);
  parts.addBoxBase("timber", 10, 0.9, 26, 0, 3.0, 52);

  // Chai Men (Brushwood Gate)
  addCourtyardHall(parts, 24, 12, 5.2, 4.2, 0, 1.0, 20, 0, {
    wallMat: "timber",
    colMat: "timber",
    roofMat: "terracotta",
    plinthH: 0.8
  });

  // Da Ya Tang (Great Elegance Hall - peaking at 15m)
  addCourtyardHall(parts, 44, 20, 7.6, 5.4, 0, 1.0, -34, 0, {
    wallMat: "warmStone",
    colMat: "timber",
    roofMat: "roofTile",
    plinthH: 1.4
  });

  // Iconic Thatched Cottage (茅屋) on the west garden glade
  const cotX = -46;
  const cotZ = -10;
  parts.addBoxBase("limestone", 32, 0.9, 22, cotX, 1.0, cotZ);
  parts.addBoxBase("warmStone", 26, 4.4, 15, cotX, 1.9, cotZ);
  parts.addBoxBase("emissiveWarm", 18, 2.8, 15.3, cotX, 2.4, cotZ);
  // Thick rustic thatched hip roof in warm terracotta-ochre
  addSichuanRoof(parts, 28, 17, 5.8, cotX, 6.2, cotZ, 0, 2.6, "terracotta", "timber", "timber");
  // Bamboo picket courtyard fence around the cottage
  parts.addBoxBase("timber", 36, 1.5, 0.6, cotX, 1.0, cotZ + 14);
  parts.addBoxBase("timber", 0.6, 1.5, 28, cotX - 18, 1.0, cotZ);

  // Gongbu Shrine & Bamboo Pavilion on the east
  addCourtyardHall(parts, 28, 16, 5.8, 4.6, 48, 1.0, -8, 0, {
    wallMat: "crimson",
    colMat: "timber",
    plinthH: 1.0
  });

  // Lush Sichuan bamboo groves framing the cottage and stream
  addBambooCluster(parts, -72, 1.0, -28, 8, 11, 14, 1);
  addBambooCluster(parts, -66, 1.0, 14, 7, 10, 12, 2);
  addBambooCluster(parts, 68, 1.0, 18, 8, 11, 14, 3);
  addBambooCluster(parts, 62, 1.0, -42, 7, 10.5, 13, 4);
  addBambooCluster(parts, -30, 1.0, -52, 6, 9.8, 11, 5);

  return parts;
}

function buildQingyangPalace(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 120, 135, "warmStone");

  parts.addBoxBase("warmStone", 116, 1.2, 130, 0, 0, 0);

  // Iconic Bagua Pavilion (八卦亭, 20m tall) at center
  const pavZ = 4;
  // Circular carved white-stone Bagua terrace
  parts.addCylBase("limestone", 21, 22.5, 1.6, 8, 0, 1.2, pavZ, Math.PI / 8);
  parts.addCylBase("warmStone", 17, 18, 1.2, 8, 0, 2.8, pavZ, Math.PI / 8);
  const floorY = 4.0;

  // Octagonal lower timber colonnade & inner crimson sanctuary
  parts.addCylBase("crimson", 9.2, 9.4, 5.0, 8, 0, floorY, pavZ, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 9.5, 9.5, 3.0, 8, 0, floorY + 1.0, pavZ, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    parts.addCylBase("crimson", 0.48, 0.55, 5.0, 8, Math.cos(a) * 13.6, floorY, pavZ + Math.sin(a) * 13.6);
  }
  // Lower octagonal upturned eave
  addPolygonalRoof(parts, 8, 17.5, 3.6, 0, floorY + 4.8, pavZ, 0, "roofTile", "brass");

  // Upper octagonal tier + crowning攒尖顶 (20m total)
  const tier2Y = floorY + 7.2;
  parts.addCylBase("crimson", 6.6, 6.8, 3.0, 8, 0, tier2Y, pavZ, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 6.8, 6.8, 1.8, 8, 0, tier2Y + 0.5, pavZ, Math.PI / 8);
  addPolygonalRoof(parts, 8, 12.2, 4.2, 0, tier2Y + 2.8, pavZ, 0, "roofTile", "brass");
  // Gilded brass finial
  parts.addCylBase("brass", 0.3, 1.0, 1.6, 12, 0, tier2Y + 6.8, pavZ);
  parts.addSphere("brass", 0.75, 10, 8, 0, tier2Y + 8.4, pavZ);

  // Sanqing Hall (north) & Lingzu Hall (south gate)
  addCourtyardHall(parts, 52, 20, 6.8, 5.4, 0, 1.2, -44, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.4
  });
  addCourtyardHall(parts, 36, 14, 5.4, 4.2, 0, 1.2, 48, 0, {
    wallMat: "crimson",
    colMat: "crimson",
    plinthH: 1.0
  });

  // Side Taoist cloister wings
  for (const sx of [-42, 42]) {
    addCourtyardHall(parts, 10, 44, 4.8, 3.4, sx, 1.2, -6, Math.PI * 0.5, {
      wallMat: "warmStone",
      colMat: "crimson",
      plinthH: 0.9
    });
  }

  return parts;
}

function buildWenshuMonastery(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 140, 175, "warmStone");

  parts.addBoxBase("warmStone", 136, 1.2, 170, 0, 0, 0);

  // 5-bay axial Buddhist temple progression (South -> North)
  const halls: Array<{ z: number; w: number; d: number; wh: number; rh: number; dbl?: boolean }> = [
    { z: 66, w: 32, d: 13, wh: 5.4, rh: 4.2 },
    { z: 36, w: 42, d: 16, wh: 6.2, rh: 4.8 },
    { z: 2, w: 48, d: 18, wh: 7.4, rh: 5.6, dbl: true },
    { z: -32, w: 50, d: 20, wh: 7.6, rh: 5.8 },
    { z: -64, w: 40, d: 16, wh: 6.4, rh: 4.8 }
  ];

  for (const h of halls) {
    addCourtyardHall(parts, h.w, h.d, h.wh, h.rh, -8, 1.2, h.z, 0, {
      wallMat: "warmStone",
      colMat: "crimson",
      plinthH: 1.2,
      doubleEave: h.dbl
    });
  }

  // Zen courtyard cloister corridors on West & East
  for (const sx of [-46, 30]) {
    addCourtyardHall(parts, 9, 108, 4.6, 3.2, sx, 1.2, 0, Math.PI * 0.5, {
      wallMat: "warmStone",
      colMat: "timber",
      plinthH: 0.9
    });
  }

  // Qianfo Peace Pagoda on the east zen garden (height = 19m)
  const pagX = 50;
  const pagZ = -34;
  parts.addCylBase("limestone", 8.5, 9.2, 1.5, 8, pagX, 1.2, pagZ);
  let curY = 2.7;
  for (let tier = 0; tier < 6; tier++) {
    const rWall = 5.0 - tier * 0.58;
    const hWall = 2.1 - tier * 0.14;
    const rRoof = rWall + 2.1 - tier * 0.2;
    parts.addCylBase("warmStone", rWall, rWall * 1.03, hWall, 8, pagX, curY, pagZ);
    parts.addCylBase("emissiveWarm", rWall + 0.12, rWall + 0.12, hWall * 0.45, 8, pagX, curY + 0.35, pagZ);
    addPolygonalRoof(parts, 8, rRoof, 1.55, pagX, curY + hWall - 0.1, pagZ, 0, "roofTile", "brass");
    curY += hWall + 0.8;
  }
  parts.addCylBase("brass", 0.2, 0.7, 2.2, 10, pagX, curY, pagZ);

  addBambooCluster(parts, 48, 1.2, 22, 6, 9, 8, 7);

  return parts;
}

function buildJinshaSite(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 185, 130, "warmStone");

  // Landscaped archaeological park terrace
  parts.addBoxBase("warmStone", 180, 1.2, 126, 0, 0, 0);

  // West side: Iconic Circular Sloped-Roof Relic Hall (遗迹馆, peaking at 22m)
  const relicX = -40;
  const relicZ = 2;
  parts.addCylBase("limestone", 47, 49, 2.2, 40, relicX, 1.2, relicZ);
  parts.addCylBase("glassDark", 42, 44, 6.2, 40, relicX, 3.4, relicZ);
  parts.addCylBase("emissiveWarm", 41.8, 41.8, 3.4, 40, relicX, 4.4, relicZ);

  // Sculpted asymmetric tilted sloped roof disk (classic Jinsha Relic Hall shell)
  const shellGeo = new THREE.CylinderGeometry(34, 48, 12.2, 40);
  parts.add("concrete", shellGeo, { x: relicX, y: 15.2, z: relicZ, rz: 0.08 });
  // Radial steel ribs across the sloped drum roof
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    parts.addBox("metal", 1.1, 0.9, 44, relicX + Math.cos(a) * 23, 16.0, relicZ + Math.sin(a) * 23, -a + Math.PI * 0.5);
  }
  // Translucent skylight oculus at top (22m peak)
  parts.addCylBase("glass", 14, 15, 1.6, 28, relicX, 20.4, relicZ);

  // East side: Rectilinear Exhibition Hall + Sunbird gold ring emblem
  const exhX = 48;
  const exhZ = -4;
  parts.addBoxBase("limestone", 68, 15.5, 56, exhX, 1.2, exhZ);
  parts.addBoxBase("glassDark", 56, 11.5, 56.6, exhX, 3.0, exhZ);
  parts.addBoxBase("emissiveWarm", 48, 7.5, 56.9, exhX, 4.5, exhZ);
  // Roof parapet & cantilevered canopy
  parts.addBoxBase("warmStone", 72, 1.8, 60, exhX, 16.7, exhZ);

  // Iconic Jinsha Sunbird (太阳神鸟) sculpted brass ring monument on the plaza & roof
  const sunGeo = new THREE.TorusGeometry(9.5, 1.1, 10, 32);
  sunGeo.rotateX(Math.PI / 2);
  parts.add("brass", sunGeo, { x: exhX, y: 19.2, z: exhZ });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.addBox("brass", 0.9, 0.7, 4.4, exhX + Math.cos(a) * 11.4, 19.2, exhZ + Math.sin(a) * 11.4, -a + 0.35);
  }

  // Connecting landscaped pool & bamboo trees
  parts.addBoxBase("waterPool", 36, 0.5, 18, 4, 1.0, 38);
  addBambooCluster(parts, 4, 1.2, -38, 6, 9, 9, 12);

  return parts;
}

export const SHAOCHENG_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "tianfu-square": buildTianfuSquare,
  "chengdu-museum": buildChengduMuseum,
  kuanzhai: buildKuanzhai,
  "wuhou-shrine": buildWuhouShrine,
  "dufu-cottage": buildDufuCottage,
  "qingyang-palace": buildQingyangPalace,
  "wenshu-monastery": buildWenshuMonastery,
  "jinsha-site": buildJinshaSite
};

