import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import {
  PartCollector,
  addBambooCluster,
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
    6.5,
    Math.max(0, landmark.groundY - landmark.minFootprintY) * 100 + 6.5
  );
  if (targetDepthM > baseDepthM + 0.1) {
    const extraH = targetDepthM - baseDepthM + 0.6;
    if (shape === "circle") {
      const r = Math.max(w, d) * 0.5;
      parts.addCylBase(mat, r * 1.02, r * 1.05, extraH, 36, 0, -targetDepthM, 0);
    } else {
      parts.addBoxBase(mat, w * 1.02, extraH, d * 1.02, 0, -targetDepthM, 0);
    }
  }
  return Math.max(baseDepthM, targetDepthM);
}

// 43. 成都站 · 火车北站新枢纽 (340 x 210 x 36 m)
function buildNorthStation(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 340, 210, "warmStone");

  // Elevated railway station deck & north/south arrival forecourts
  parts.addBoxBase("warmStone", 334, 3.2, 204, 0, 0, 0);
  parts.addBoxBase("limestone", 318, 2.2, 168, 0, 3.2, 0);

  // 6 parallel rail tracks & passenger platforms running East-West (along X)
  for (const tz of [-52, -32, -12, 12, 32, 52]) {
    parts.addBoxBase("concrete", 326, 0.5, 5.2, 0, 3.2, tz);
    parts.addBoxBase("metal", 326, 0.35, 0.5, 0, 3.7, tz - 0.9);
    parts.addBoxBase("metal", 326, 0.35, 0.5, 0, 3.7, tz + 0.9);
  }
  for (const pz of [-42, -22, 0, 22, 42]) {
    parts.addBoxBase("limestone", 312, 1.4, 8.2, 0, 3.2, pz);
  }

  // Glazed elevated waiting concourse & North/South glass portals
  parts.addBoxBase("glassDark", 252, 16.5, 114, 0, 5.4, 0);
  parts.addBoxBase("emissiveWarm", 244, 10.5, 115, 0, 8.0, 0);

  // Monumental North & South transparent glass arrival portals
  for (const sz of [-1, 1]) {
    const pZ = sz * 66;
    parts.addBoxBase("glass", 148, 18.5, 18, 0, 5.4, pZ);
    parts.addBoxBase("emissiveWarm", 136, 12.0, 18.6, 0, 7.2, pZ);
    // Wide sculptural flared V-piers supporting the overhanging flower eaves
    for (let i = -3; i <= 3; i++) {
      const px = i * 42;
      parts.addBox("limestone", 3.0, 18.5, 2.6, px - 2.2, 14.2, pZ + sz * 11, 0, 0, 0.16);
      parts.addBox("limestone", 3.0, 18.5, 2.6, px + 2.2, 14.2, pZ + sz * 11, 0, 0, -0.16);
      parts.addBoxBase("warmStone", 6.8, 2.2, 4.6, px, 5.4, pZ + sz * 11);
    }
  }

  // Layered flowing "蓉城花开" woven-bamboo overhanging vaulted station roof (reaching exact 36.0m)
  const roofSegX = 28;
  const roofSegZ = 18;
  const roofW = 316;
  const roofD = 176;
  const topPos: number[] = [];
  const soffitPos: number[] = [];

  const evalStationRoofY = (nx: number, nz: number): number => {
    const ax = Math.abs(nx);
    const az = Math.abs(nz);
    // 3 rhythmic hibiscus-petal vaulted lobes across X, sweeping gracefully across Z
    const petalWave = Math.cos(nx * Math.PI * 2.5) * 2.4 * (1 - az * 0.4);
    const mainArch = Math.pow(Math.max(0, 1 - az * az), 0.72) * 11.5;
    const centerCrown = Math.pow(Math.max(0, 1 - ax * ax), 1.1) * 3.8 * (1 - az * 0.5);
    const eaveUpturn = Math.pow(az, 2.8) * 3.2 + Math.pow(ax, 3.0) * 2.0;
    return 20.6 + mainArch + petalWave + centerCrown + eaveUpturn;
  };

  for (let iz = 0; iz < roofSegZ; iz++) {
    const nz0 = -1 + (2 * iz) / roofSegZ;
    const nz1 = -1 + (2 * (iz + 1)) / roofSegZ;
    for (let ix = 0; ix < roofSegX; ix++) {
      const nx0 = -1 + (2 * ix) / roofSegX;
      const nx1 = -1 + (2 * (ix + 1)) / roofSegX;
      const x0 = nx0 * roofW * 0.5;
      const x1 = nx1 * roofW * 0.5;
      const z0 = nz0 * roofD * 0.5;
      const z1 = nz1 * roofD * 0.5;

      const y00 = evalStationRoofY(nx0, nz0);
      const y10 = evalStationRoofY(nx1, nz0);
      const y01 = evalStationRoofY(nx0, nz1);
      const y11 = evalStationRoofY(nx1, nz1);

      topPos.push(x0, y00, z0, x0, y01, z1, x1, y10, z0);
      topPos.push(x1, y10, z0, x0, y01, z1, x1, y11, z1);

      const t = 1.65;
      soffitPos.push(x0, y00 - t, z0, x1, y10 - t, z0, x0, y01 - t, z1);
      soffitPos.push(x1, y10 - t, z0, x1, y11 - t, z1, x0, y01 - t, z1);
    }
  }

  const outerShell = new THREE.BufferGeometry();
  outerShell.setAttribute("position", new THREE.Float32BufferAttribute(topPos, 3));
  outerShell.computeVertexNormals();
  parts.add("limestone", outerShell, undefined, true);

  const wovenSoffit = new THREE.BufferGeometry();
  wovenSoffit.setAttribute("position", new THREE.Float32BufferAttribute(soffitPos, 3));
  wovenSoffit.computeVertexNormals();
  parts.add("timber", wovenSoffit, undefined, true);

  // Exposed woven-bamboo soffit arch ribs + warm night soffit glow bands
  for (let r = -6; r <= 6; r++) {
    const rx = r * 23;
    const nx = rx / (roofW * 0.5);
    const ribPts: THREE.Vector3[] = [];
    const glowPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 14; s++) {
      const nz = -1 + (2 * s) / 14;
      const y = evalStationRoofY(nx, nz);
      ribPts.push(new THREE.Vector3(rx, y - 1.9, nz * roofD * 0.5));
      if (r % 2 === 0) {
        glowPts.push(new THREE.Vector3(rx, y - 2.35, nz * roofD * 0.48));
      }
    }
    parts.add("timber", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 18, 0.65, 6, false));
    if (glowPts.length > 1) {
      parts.add("emissiveWarm", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 18, 0.42, 5, false));
    }
  }

  // Layered upper skylight ridge crest reaching 36m
  parts.addBoxBase("glass", 268, 2.2, 24, 0, 33.4, 0);
  parts.addBoxBase("metal", 272, 0.8, 26, 0, 35.2, 0);

  return parts;
}

// 44. 成都露天音乐公园 · 凤凰穹顶 (210 x 170 x 49 m)
function buildOpenMusicPark(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "circle", 210, 170, "warmStone");

  // Landscaped park base & stepped terraced amphitheater lawn seating (facing North stage at z = -34)
  parts.addCylBase("warmStone", 96, 100, 2.0, 48, 0, 0, 0);
  for (let tier = 0; tier < 5; tier++) {
    const rTop = 86 - tier * 10;
    const rBot = 88 - tier * 10;
    const yTier = 2.0 + (4 - tier) * 1.15;
    parts.addCylBase("bambooGreen", rTop, rBot, 1.15, 42, 0, yTier, 8, 0);
  }
  // Recessed fan-shaped acoustic lawn bowl & central radial walkways
  parts.addCylBase("warmStone", 38, 40, 1.4, 36, 0, 2.0, -24);

  // Lit Semi-Circular Concert Stage & Backstage Acoustic Shell (z = -38)
  const stgZ = -38;
  parts.addCylBase("limestone", 28, 30, 2.8, 32, 0, 2.4, stgZ);
  parts.addBoxBase("timber", 36, 1.0, 18, 0, 5.2, stgZ + 4);
  parts.addBoxBase("glassDark", 42, 11.5, 14, 0, 5.2, stgZ - 14);
  parts.addBoxBase("emissiveWarm", 34, 6.5, 14.5, 0, 6.8, stgZ - 14);
  // Stage footlight arc
  const stageArcPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    stageArcPts.push(new THREE.Vector3(Math.cos(a) * 26, 5.3, stgZ + Math.sin(a) * 16));
  }
  parts.add("emissiveWarm", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stageArcPts), 24, 0.55, 6, false));

  // Unmistakable Soaring 49m Hyperbolic White Membrane "凤凰展翼" Canopy!
  const segU = 32;
  const segV = 22;
  const topPos: number[] = [];
  const botPos: number[] = [];

  const evalPhoenixPoint = (u: number, v: number): [number, number, number] => {
    // u in [-1, 1] across wingspan, v in [0, 1] from rear tail anchor (z=-68) to front soaring wingtips (z=+48)
    const spanW = 46 + Math.pow(v, 0.85) * 48;
    const x = u * spanW;
    const wingSweepZ = Math.pow(Math.abs(u), 1.4) * 28;
    const z = -66 + v * 92 + wingSweepZ * (0.25 + 0.75 * v);

    // Hyperbolic saddle profile: rear anchor -> towering central crest (49m) & swept wingtips
    const archX = 1 - u * u * 0.72;
    const archV = Math.sin(v * Math.PI * 0.78);
    const wingLift = Math.pow(Math.abs(u), 1.8) * Math.pow(v, 1.3) * 24.5;
    const centerSpine = (1 - Math.abs(u) * 0.45) * Math.pow(v, 0.9) * 34.0;
    const y = 10.5 + archX * archV * 20.0 + centerSpine * 0.68 + wingLift;
    return [x, Math.min(49.0, y), z];
  };

  for (let iv = 0; iv < segV; iv++) {
    const v0 = iv / segV;
    const v1 = (iv + 1) / segV;
    for (let iu = 0; iu < segU; iu++) {
      const u0 = -1 + (2 * iu) / segU;
      const u1 = -1 + (2 * (iu + 1)) / segU;

      const p00 = evalPhoenixPoint(u0, v0);
      const p10 = evalPhoenixPoint(u1, v0);
      const p01 = evalPhoenixPoint(u0, v1);
      const p11 = evalPhoenixPoint(u1, v1);

      topPos.push(p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p10[0], p10[1], p10[2]);
      topPos.push(p10[0], p10[1], p10[2], p01[0], p01[1], p01[2], p11[0], p11[1], p11[2]);

      const t = 1.25;
      botPos.push(
        p00[0], p00[1] - t, p00[2],
        p10[0], p10[1] - t, p10[2],
        p01[0], p01[1] - t, p01[2]
      );
      botPos.push(
        p10[0], p10[1] - t, p10[2],
        p11[0], p11[1] - t, p11[2],
        p01[0], p01[1] - t, p01[2]
      );
    }
  }

  const membraneTop = new THREE.BufferGeometry();
  membraneTop.setAttribute("position", new THREE.Float32BufferAttribute(topPos, 3));
  membraneTop.computeVertexNormals();
  parts.add("limestone", membraneTop, undefined, true);

  const membraneBot = new THREE.BufferGeometry();
  membraneBot.setAttribute("position", new THREE.Float32BufferAttribute(botPos, 3));
  membraneBot.computeVertexNormals();
  parts.add("concrete", membraneBot, undefined, true);

  // Sweeping Steel Mega-Arch Ribs & Glowing Night Edge Accent
  for (const uVal of [-0.96, -0.55, 0, 0.55, 0.96]) {
    const ribPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 16; k++) {
      const p = evalPhoenixPoint(uVal, k / 16);
      ribPts.push(new THREE.Vector3(p[0], p[1] - 0.5, p[2]));
    }
    parts.add("metal", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 24, 0.85, 7, false));
  }
  // Leading front wing rim glowing softly at night
  const frontRimPts: THREE.Vector3[] = [];
  for (let k = 0; k <= 24; k++) {
    const u = -1 + (2 * k) / 24;
    const p = evalPhoenixPoint(u, 1.0);
    frontRimPts.push(new THREE.Vector3(p[0], p[1] - 0.8, p[2]));
  }
  parts.add("emissiveWarm", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(frontRimPts), 32, 0.65, 6, false));

  // Rear anchoring stone buttresses + tilted tension cables at wing anchors
  for (const sx of [-1, 1]) {
    parts.addBoxBase("warmStone", 14, 11.5, 16, sx * 36, 2.0, -64, sx * 0.25);
    const wingTip = evalPhoenixPoint(sx * 0.98, 1.0);
    const anchorBase = new THREE.Vector3(sx * 82, 2.0, 26);
    const cableCurve = new THREE.CatmullRomCurve3([
      anchorBase,
      new THREE.Vector3(
        (anchorBase.x + wingTip[0]) * 0.5,
        (anchorBase.y + wingTip[1]) * 0.5,
        (anchorBase.z + wingTip[2]) * 0.5
      ),
      new THREE.Vector3(wingTip[0], wingTip[1] - 0.6, wingTip[2])
    ]);
    parts.add("metal", new THREE.TubeGeometry(cableCurve, 12, 0.45, 6, false));
    parts.addBoxBase("warmStone", 8, 4.5, 8, anchorBase.x, 2.0, anchorBase.z);
  }

  return parts;
}

// 45. 四川大剧院 · 四川省图书馆 (260 x 105 x 44 m)
function buildSichuanGrandTheatre(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 260, 105, "warmStone");

  // Shared ceremonial north-wing civic esplanade & central axis plaza
  parts.addBoxBase("warmStone", 256, 2.4, 100, 0, 0, 0);
  parts.addBoxBase("limestone", 52, 0.8, 72, 0, 2.4, 8);
  parts.addBoxBase("waterPool", 28, 0.5, 42, 0, 2.6, 12);

  // Helper for each monumental symmetrical cultural palace (West: Library, East: Grand Theatre)
  const buildPalace = (cx: number, isTheatre: boolean) => {
    const pw = 96;
    const pd = 82;
    // Stepped ceremonial stone plinth & broad South stairs
    parts.addBoxBase("limestone", pw + 6, 3.6, pd + 6, cx, 2.4, 0);
    parts.addBoxBase("warmStone", pw * 0.72, 2.2, 8, cx, 2.4, pd * 0.5 + 5);

    // Recessed glazed exhibition & foyer atrium core (glowing warmly at night)
    parts.addBoxBase("glassDark", pw - 10, 30, pd - 12, cx, 6.0, 0);
    parts.addBoxBase("emissiveWarm", pw - 14, 24, pd - 11.4, cx, 8.0, 0);

    // Monumental colonnaded stone porticoes wrapping South, North, and outer flank
    const colCount = 9;
    for (let i = 0; i < colCount; i++) {
      const ox = -pw * 0.44 + (pw * 0.88 * i) / (colCount - 1);
      parts.addBoxBase("warmStone", 2.4, 30.5, 3.0, cx + ox, 6.0, pd * 0.46);
      parts.addBoxBase("warmStone", 2.4, 30.5, 3.0, cx + ox, 6.0, -pd * 0.46);
    }
    for (let j = 1; j < 6; j++) {
      const oz = -pd * 0.46 + (pd * 0.92 * j) / 6;
      parts.addBoxBase("warmStone", 3.0, 30.5, 2.4, cx + (isTheatre ? pw * 0.46 : -pw * 0.46), 6.0, oz);
      parts.addBoxBase("warmStone", 2.4, 30.5, 2.4, cx + (isTheatre ? -pw * 0.46 : pw * 0.46), 6.0, oz);
    }

    // Solid stone corner piers anchoring the classical-modern massing
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.addBoxBase("limestone", 12, 32, 12, cx + sx * (pw * 0.42), 6.0, sz * (pd * 0.40));
      }
    }

    // Deep projecting Sichuan-inspired stepped cornice & overhanging flat cultural roof (y = 36..44m)
    parts.addBoxBase("terracotta", pw + 4, 2.2, pd + 4, cx, 36.0, 0);
    parts.addBoxBase("limestone", pw + 12, 3.4, pd + 12, cx, 38.2, 0);
    parts.addBoxBase("emissiveWarm", pw + 5, 0.7, pd + 5, cx, 35.6, 0);

    if (isTheatre) {
      // Grand Theatre sculpted elliptical acoustic fly-tower crown reaching exact 44.0m
      parts.addCylBase("limestone", 24, 26, 2.6, 28, cx, 41.4, -4);
      parts.addBoxBase("brass", 42, 0.8, 32, cx, 43.2, -4);
    } else {
      // Provincial Library stepped clerestory reading pavilion crown reaching 44.0m
      parts.addBoxBase("glass", 56, 2.0, 42, cx, 41.4, 0);
      parts.addBoxBase("limestone", 60, 1.0, 46, cx, 43.0, 0);
    }
  };

  buildPalace(-74, false); // West: Sichuan Provincial Library
  buildPalace(74, true); // East: Sichuan Grand Theatre

  return parts;
}

// 46. 锦江宾馆 (145 x 90 x 48 m)
function buildJinjiangHotel(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 145, 90, "warmStone");

  // Landscaped 1958 heritage garden forecourt & circular driveway fountain
  parts.addBoxBase("warmStone", 142, 1.6, 86, 0, 0, 0);
  parts.addBoxBase("bambooGreen", 42, 0.8, 22, -44, 1.6, 26);
  parts.addBoxBase("bambooGreen", 42, 0.8, 22, 44, 1.6, 26);
  parts.addCylBase("waterPool", 10.5, 11.2, 0.8, 24, 0, 1.4, 28);
  parts.addCylBase("limestone", 2.2, 2.8, 2.2, 16, 0, 1.6, 28);

  // Main Symmetrical Heritage Hotel Body (East & West Flanking Wings, z = -10)
  const mainZ = -10;
  parts.addBoxBase("limestone", 126, 4.2, 34, 0, 1.6, mainZ);
  parts.addBoxBase("warmStone", 122, 31.0, 26, 0, 5.8, mainZ);
  parts.addBoxBase("emissiveWarm", 116, 24.0, 26.5, 0, 7.6, mainZ);

  // Rhythmically spaced vertical limestone pilasters & horizontal heritage facade cornices
  for (let i = -9; i <= 9; i++) {
    parts.addBoxBase("limestone", 1.6, 31.2, 27.2, i * 6.2, 5.8, mainZ);
  }
  for (const cy of [12.0, 21.0, 30.0, 36.8]) {
    parts.addBoxBase("limestone", 125, 1.3, 28.4, 0, cy, mainZ);
  }

  // Symmetrical projecting East & West courtyard end pavilions
  for (const sx of [-1, 1]) {
    parts.addBoxBase("warmStone", 24, 34.0, 40, sx * 52, 5.8, mainZ + 6);
    parts.addBoxBase("emissiveWarm", 18, 25.0, 40.4, sx * 52, 8.0, mainZ + 6);
    parts.addBoxBase("limestone", 26, 1.8, 42, sx * 52, 39.8, mainZ + 6);
  }

  // Arched Ceremonial South Entrance Portico (porte-cochere)
  parts.addBoxBase("limestone", 34, 7.2, 14, 0, 1.6, mainZ + 18);
  parts.addBoxBase("emissiveWarm", 28, 3.8, 14.3, 0, 2.6, mainZ + 18);
  for (const px of [-14, -7, 7, 14]) {
    parts.addCylBase("warmStone", 0.65, 0.75, 6.2, 10, px, 1.6, mainZ + 24.5);
  }
  parts.addBoxBase("crimson", 36, 1.0, 15, 0, 8.8, mainZ + 18);

  // Central Stepped Clock & Crown Tower Block (peaking at exact 48.0m!)
  parts.addBoxBase("warmStone", 32, 37.2, 30, 0, 5.8, mainZ);
  parts.addBoxBase("emissiveWarm", 24, 28.0, 30.4, 0, 8.5, mainZ);
  parts.addBoxBase("limestone", 34, 1.6, 32, 0, 42.4, mainZ);
  // Clock lantern tier (y = 44..48m)
  parts.addBoxBase("limestone", 16, 4.0, 16, 0, 44.0, mainZ);
  parts.addBoxBase("emissiveWarm", 4.6, 2.4, 16.4, 0, 44.8, mainZ);
  parts.addBoxBase("emissiveWarm", 16.4, 2.4, 4.6, 0, 44.8, mainZ);
  parts.addBoxBase("brass", 17.2, 0.8, 17.2, 0, 47.4, mainZ);

  return parts;
}

// 47. 四川大学华西校区 · 钟楼 (130 x 110 x 28 m)
function buildHuaxiClock(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 130, 110, "warmStone");

  // Historic West China Campus green courtyard grounds
  parts.addBoxBase("warmStone", 126, 1.4, 106, 0, 0, 0);
  parts.addBoxBase("bambooGreen", 118, 0.8, 40, 0, 1.4, 26);

  // Serene Lotus Reflecting Pool in front of the Clock Tower (z = +22)
  parts.addBoxBase("waterPool", 68, 0.7, 28, 12, 1.5, 24);
  parts.addBoxBase("limestone", 72, 0.9, 1.4, 12, 1.6, 10);
  parts.addBoxBase("limestone", 72, 0.9, 1.4, 12, 1.6, 38);
  // Stone footbridge crossing the lotus pool
  parts.addBoxBase("limestone", 6.5, 1.8, 32, 12, 1.8, 24);

  // Iconic Historic Sino-Western Grey-Brick Hip-and-Gable Academic Hall (North side, z = -22)
  const hallZ = -22;
  parts.addBoxBase("limestone", 92, 2.2, 34, 6, 1.4, hallZ);
  // Grey-brick main academic hall walls (concrete material = classic Chengdu grey brick)
  parts.addBoxBase("concrete", 84, 11.2, 26, 6, 3.6, hallZ);
  parts.addBoxBase("emissiveWarm", 74, 6.8, 26.4, 6, 5.4, hallZ);
  // Arched verandah colonnade along the south facade
  for (let i = -6; i <= 6; i++) {
    parts.addBoxBase("concrete", 1.5, 11.0, 3.2, 6 + i * 6.2, 3.6, hallZ + 14);
  }
  parts.addBoxBase("crimson", 88, 1.0, 29, 6, 14.4, hallZ);
  // Sweeping Chinese hip-and-gable (歇山顶) roof + central dormer
  addSichuanRoof(parts, 86, 28, 6.4, 6, 15.2, hallZ, 0, 2.0, "roofTile", "warmStone", "crimson");
  addSichuanRoof(parts, 26, 22, 4.6, 6, 16.5, hallZ + 3, 0, 1.4, "roofTile", "warmStone", "crimson");

  // Towering Crimson-Eave Huaxi Clock Tower (华西钟楼, at x = -34, z = +10, reaching exact 28.0m!)
  const twX = -34;
  const twZ = 10;
  parts.addBoxBase("limestone", 16, 2.4, 16, twX, 1.4, twZ);
  // Square grey-brick shaft with warmStone corner quoins
  parts.addBoxBase("concrete", 11.2, 14.2, 11.2, twX, 3.8, twZ);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.addBoxBase("warmStone", 1.4, 14.4, 1.4, twX + sx * 5.2, 3.8, twZ + sz * 5.2);
    }
  }
  // 4 glowing clock dials near top of brick shaft (y = 14.8m)
  parts.addBoxBase("emissiveWarm", 4.0, 4.0, 11.8, twX, 13.0, twZ);
  parts.addBoxBase("emissiveWarm", 11.8, 4.0, 4.0, twX, 13.0, twZ);
  parts.addBoxBase("brass", 4.6, 0.5, 12.0, twX, 17.2, twZ);
  parts.addBoxBase("brass", 12.0, 0.5, 4.6, twX, 17.2, twZ);

  // Tiered overhanging crimson-eave traditional Chinese belfry pavilion (y = 18..28m)
  addSichuanRoof(parts, 12.8, 12.8, 2.8, twX, 17.8, twZ, 0, 2.2, "roofTile", "brass", "crimson");
  parts.addBoxBase("crimson", 8.2, 4.0, 8.2, twX, 20.0, twZ);
  parts.addBoxBase("emissiveWarm", 8.5, 2.2, 8.5, twX, 20.8, twZ);
  addPolygonalRoof(parts, 4, 8.6, 3.8, twX, 23.8, twZ, Math.PI * 0.25, "roofTile", "brass");
  parts.addCylBase("brass", 0.16, 0.55, 1.6, 8, twX, 26.4, twZ);

  addBambooCluster(parts, -48, 1.4, 34, 5, 8.5, 5, 6);
  addBambooCluster(parts, 52, 1.4, 34, 4, 8.0, 4.5, 8);

  return parts;
}

// 48. 成都城市音乐厅 (175 x 130 x 42 m)
function buildCityMusicHall(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 175, 130, "warmStone");

  // Civic music esplanade & stepped waterfront reflecting basin
  parts.addBoxBase("warmStone", 170, 2.4, 124, 0, 0, 0);
  parts.addBoxBase("waterPool", 112, 0.6, 24, 0, 1.9, 44);
  parts.addBoxBase("limestone", 140, 2.2, 92, 0, 2.4, -8);

  // Inner warm amber lantern foyer & acoustic auditorium drum (z = -8)
  const hZ = -8;
  parts.addCylBase("glassDark", 44, 48, 25, 16, 0, 4.6, hZ);
  parts.addCylBase("emissiveWarm", 42, 46, 19, 16, 0, 6.8, hZ);

  // Sculpted faceted warm-terracotta / brass woven-grid outer concert hall skin!
  const ribs = 16;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    const rx = Math.cos(a) * 47;
    const rz = hZ + Math.sin(a) * 39;
    parts.addBox("terracotta", 1.8, 28, 2.4, rx, 18.0, rz, -a, 0, 0.24);
    parts.addBox("brass", 1.4, 28, 2.0, rx * 0.99, 18.0, hZ + Math.sin(a) * 38.6, -a, 0, -0.24);
  }
  // Horizontal terracotta/brass woven bands tying the lattice shell
  for (const ry of [10, 18, 26]) {
    const bandGeo = new THREE.CylinderGeometry(47.5, 47.5, 1.2, 16);
    bandGeo.scale(1.06, 1, 0.86);
    parts.add(ry === 18 ? "brass" : "terracotta", bandGeo, { x: 0, y: ry, z: hZ });
  }

  // Sweeping Cantilevered Acoustic Roof Canopy flaring forward over the plaza (reaching 42.0m!)
  const canopyGeo = new THREE.CylinderGeometry(52, 46, 5.2, 12);
  canopyGeo.scale(1.24, 1, 0.94);
  parts.add("limestone", canopyGeo, { x: 0, y: 31.8, z: hZ + 4, rx: -0.08 });
  // Warm amber soffit illumination under the cantilevered roof overhang
  const soffitGlow = new THREE.CylinderGeometry(48, 44, 1.4, 12);
  soffitGlow.scale(1.2, 1, 0.9);
  parts.add("emissiveWarm", soffitGlow, { x: 0, y: 29.0, z: hZ + 4, rx: -0.08 });

  // Upper symphony fly-tower & sculpted brass acoustic crown reaching exact 42.0m
  parts.addCylBase("terracotta", 28, 32, 7.6, 12, 0, 33.4, hZ - 6);
  parts.addCylBase("brass", 29, 29, 1.2, 12, 0, 40.8, hZ - 6);

  return parts;
}

// 49. 成都南站 (240 x 140 x 26 m)
function buildChengduSouth(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 140, "warmStone");

  // Station viaduct deck & South drop-off plaza
  parts.addBoxBase("warmStone", 236, 3.0, 134, 0, 0, 0);
  parts.addBoxBase("limestone", 224, 1.8, 110, 0, 3.0, -6);

  // 5 parallel railway tracks along X
  for (const tz of [-36, -20, -4, 12, 28]) {
    parts.addBoxBase("concrete", 228, 0.45, 4.4, 0, 3.0, tz);
    parts.addBoxBase("metal", 228, 0.3, 0.45, 0, 3.45, tz - 0.8);
    parts.addBoxBase("metal", 228, 0.3, 0.45, 0, 3.45, tz + 0.8);
  }
  for (const pz of [-28, -12, 4, 20]) {
    parts.addBoxBase("limestone", 216, 1.2, 6.2, 0, 3.0, pz);
  }

  // Elevated glazed departure concourse hall + South drop-off canopy
  parts.addBoxBase("glassDark", 176, 11.5, 44, 0, 4.8, 40);
  parts.addBoxBase("emissiveWarm", 168, 7.2, 44.4, 0, 6.6, 40);
  parts.addBoxBase("limestone", 184, 2.0, 48, 0, 16.3, 40);

  // Streamlined 4-bay curved steel-and-glass railway canopy spanning tracks (peaking at 26.0m)
  const bayZs = [-34, -12, 10, 32];
  for (let b = 0; b < bayZs.length; b++) {
    const bz = bayZs[b];
    const vaultGeo = new THREE.CylinderGeometry(12, 12, 214, 14, 1, false, 0, Math.PI);
    vaultGeo.rotateZ(Math.PI / 2);
    parts.add("metal", vaultGeo, { x: 0, y: 17.8, z: bz, sx: 1, sy: 0.68, sz: 1.0 });
    // Skylight glass ribbon & warm concourse under-lighting
    parts.addBoxBase("glass", 204, 0.9, 6.2, 0, 25.1, bz);
    parts.addBoxBase("emissiveWarm", 196, 0.6, 3.8, 0, 17.5, bz);
  }

  // Sleek steel Y-supports framing the tracks
  for (let i = -3; i <= 3; i++) {
    const px = i * 32;
    for (const pz of [-42, -2, 38]) {
      parts.addCylBase("metal", 0.7, 1.0, 14.2, 8, px, 3.8, pz);
    }
  }

  return parts;
}

// 50. 成都 SKP · 生机之塔 (280 x 190 x 39 m)
function buildChengduSkp(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 280, 190, "warmStone");

  // Sunken Luxury Garden Complex Base (warm stone court + illuminated sunken retail storefronts)
  parts.addBoxBase("warmStone", 274, 2.2, 184, 0, 0, 0);
  parts.addBoxBase("glassDark", 232, 7.2, 142, 0, 2.2, 0);
  parts.addBoxBase("emissiveWarm", 226, 4.8, 142.6, 0, 3.4, 0);

  // Sunken pedestrian courtyard cutouts & grand terraces on North & South approaches
  parts.addBoxBase("limestone", 86, 1.0, 38, -56, 2.2, 66);
  parts.addBoxBase("limestone", 86, 1.0, 38, 56, 2.2, 66);
  parts.addBoxBase("waterPool", 64, 0.6, 22, 0, 2.4, 68);

  // Rolling Green Park Mounds crowning the sunken luxury mall deck (y = 9.4..15.5m)
  parts.addBoxBase("bambooGreen", 244, 1.8, 154, 0, 9.4, 0);
  const mounds: Array<[number, number, number, number]> = [
    [-78, -26, 42, 4.5],
    [-16, -34, 48, 5.2],
    [58, -28, 44, 4.8],
    [-62, 28, 38, 4.0],
    [18, 22, 46, 5.0],
    [86, 26, 36, 4.2]
  ];
  for (const [mx, mz, mr, mh] of mounds) {
    parts.addSphere("bambooGreen", mr, 16, 10, mx, 9.6, mz, 1.15, mh / mr, 0.92);
  }
  addBambooCluster(parts, -96, 11.2, 10, 5, 7.5, 6, 4);
  addBambooCluster(parts, 98, 11.2, -8, 5, 7.5, 6, 9);

  // 6 Soaring Translucent Glass-and-Water Columns ("生机之塔", up to exact 39.0m!)
  const towers: Array<[number, number, number, number]> = [
    [-82, -16, 31.0, 5.2],
    [-46, 16, 35.0, 5.6],
    [-12, -14, 39.0, 6.2],
    [26, 14, 37.5, 5.8],
    [62, -18, 34.0, 5.4],
    [94, 12, 29.5, 5.0]
  ];

  for (const [tx, tz, topH, rad] of towers) {
    const baseY = 10.5;
    const h = topH - baseY;
    // Circular water-curtain basin around column foot
    parts.addCylBase("waterPool", rad * 1.9, rad * 2.0, 0.8, 24, tx, baseY, tz);
    parts.addCylBase("limestone", rad * 2.1, rad * 2.2, 0.6, 24, tx, baseY, tz);

    // Tapered translucent outer glass/water-curtain hyperboloid column
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(rad * 1.25, baseY + 0.6),
      new THREE.Vector2(rad * 0.82, baseY + h * 0.42),
      new THREE.Vector2(rad * 0.72, baseY + h * 0.78),
      new THREE.Vector2(rad * 1.05, topH)
    ];
    parts.add("glass", new THREE.LatheGeometry(profile, 24), { x: tx, y: 0, z: tz }, true);

    // Cool water-stream luminous core + warm crown & base accent ring
    parts.addCylBase("emissiveCool", rad * 0.46, rad * 0.56, h - 1.5, 18, tx, baseY + 0.8, tz);
    parts.addCylBase("emissiveWarm", rad * 1.06, rad * 0.92, 1.2, 24, tx, topH - 1.2, tz);

    // Crisp vertical metal structural mullions cradling the glass water column
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      parts.addBoxBase("metal", 0.45, h, 0.45, tx + Math.cos(a) * rad * 0.88, baseY, tz + Math.sin(a) * rad * 0.88);
    }
  }

  return parts;
}

// 51. 世纪城新国际会展中心 (420 x 260 x 30 m)
function buildCenturyCity(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 420, 260, "warmStone");

  // Sweeping convention plaza apron
  parts.addBoxBase("warmStone", 412, 2.0, 252, 0, 0, 0);

  // Classic Sweeping Fan-Shaped Crescent Arc of 9 Vaulted Exhibition Halls!
  // Focus center at (0, +128) fanning northward across angles -55 deg .. +55 deg
  const focusZ = 128;
  const spineR = 124;
  const hallR = 178;
  const hallCount = 9;
  const startAng = -0.96;
  const endAng = 0.96;

  // Curved Glazed Concourse Spine linking all 9 halls
  const spineSegs = 24;
  for (let i = 0; i < spineSegs; i++) {
    const t = (i + 0.5) / spineSegs;
    const a = startAng + t * (endAng - startAng);
    const sx = Math.sin(a) * spineR;
    const sz = focusZ - Math.cos(a) * spineR;
    const segLen = ((endAng - startAng) * spineR) / spineSegs + 2.5;
    parts.addBoxBase("glass", segLen, 16.5, 22, sx, 2.0, sz, -a);
    parts.addBoxBase("emissiveWarm", segLen - 1, 9.5, 22.4, sx, 4.5, sz, -a);
    parts.addBoxBase("limestone", segLen + 2, 2.6, 25, sx, 18.5, sz, -a);
  }

  // 9 Radial Barrel-Vaulted Exhibition Halls (peaking at exact 30.0m)
  for (let h = 0; h < hallCount; h++) {
    const frac = h / (hallCount - 1);
    const a = startAng + frac * (endAng - startAng);
    const hx = Math.sin(a) * hallR;
    const hz = focusZ - Math.cos(a) * hallR;

    // Hall limestone body + clerestory glazing
    parts.addBoxBase("limestone", 34, 19.5, 76, hx, 2.0, hz, -a);
    parts.addBoxBase("glassDark", 35, 4.8, 70, hx, 14.5, hz, -a);
    parts.addBoxBase("emissiveWarm", 35.4, 2.6, 66, hx, 15.6, hz, -a);

    // Vaulted metal roof shell reaching 30m
    const vaultGeo = new THREE.CylinderGeometry(18, 18, 78, 14, 1, false, 0, Math.PI);
    vaultGeo.rotateX(Math.PI / 2);
    parts.add("metal", vaultGeo, { x: hx, y: 21.4, z: hz, ry: -a, sx: 1, sy: 0.48, sz: 1 });
  }

  // Inner Crescent Central Arrival Rotunda & Reflecting Basin
  parts.addCylBase("limestone", 36, 39, 3.2, 32, 0, 2.0, 62);
  parts.addCylBase("glass", 28, 31, 18.0, 28, 0, 5.2, 62);
  parts.addCylBase("emissiveWarm", 28.4, 28.4, 10.0, 28, 0, 8.0, 62);
  parts.addCylBase("metal", 34, 28, 4.2, 28, 0, 23.2, 62);
  parts.addBoxBase("waterPool", 110, 0.5, 22, 0, 1.8, 104);

  return parts;
}

// 52. 麓湖生态城 · 艺展中心 (165 x 115 x 30 m)
function buildLuhuArt(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 165, 115, "warmStone");

  // LuxeLakes water edge & stepped lakeside sandstone terraces
  parts.addBoxBase("waterPool", 162, 0.8, 112, 0, -0.2, 0);
  parts.addBoxBase("warmStone", 136, 3.2, 86, 0, 0.4, -4);
  parts.addBoxBase("limestone", 112, 2.4, 68, 0, 3.6, -6);

  // Antoine Predock-inspired Angular Red-Sandstone / Terracotta Fractured Rock Prisms (up to 30m)
  // Prism 1: Main Southern Fractured Rock Massif (peaking at 30m)
  const rock1Pts: [number, number][] = [
    [-42, -14],
    [16, -24],
    [34, 6],
    [-4, 28],
    [-46, 16]
  ];
  parts.addPrismXZ("terracotta", rock1Pts, 16.5, 6.0, -8, -4, 0.08, 0.5);
  parts.addBox("terracotta", 44, 6.2, 32, -10, 22.0, -4, 0.14, 0.16, -0.18);

  // Prism 2: Eastern Jagged Sandstone Crest (24m)
  const rock2Pts: [number, number][] = [
    [-16, -18],
    [30, -12],
    [24, 22],
    [-20, 14]
  ];
  parts.addPrismXZ("terracotta", rock2Pts, 16.5, 6.0, 34, -8, -0.18, 0.4);
  parts.addBox("warmStone", 32, 6.0, 26, 34, 21.5, -8, -0.18, -0.2, 0.18);

  // Prism 3: Western Lakeside Cantilevered Exhibition Wing (18m)
  const rock3Pts: [number, number][] = [
    [-28, -16],
    [18, -20],
    [24, 16],
    [-22, 18]
  ];
  parts.addPrismXZ("warmStone", rock3Pts, 11.5, 6.0, -48, 8, 0.25, 0.35);

  // Deep Glowing Canyon Crevices & Glazed Gallery Cuts separating the rock masses!
  parts.addBox("glassDark", 18, 22, 48, 12, 16.5, -4, 0.24, 0, -0.12);
  parts.addBox("emissiveWarm", 15, 18, 48.6, 12, 15.5, -4, 0.24, 0, -0.12);
  parts.addBox("glassDark", 38, 14, 14, -28, 12.5, 16, -0.14, 0.1, 0);
  parts.addBox("emissiveWarm", 34, 10, 14.5, -28, 11.5, 16, -0.14, 0.1, 0);

  // Waterfront viewing deck jutting onto LuxeLakes
  parts.addBoxBase("timber", 54, 1.2, 22, 10, 3.6, 36, 0.08);
  parts.addBoxBase("emissiveWarm", 50, 0.45, 1.2, 10, 4.6, 46, 0.08);

  return parts;
}

// 53. 天府国际会议中心 · 天府之檐 (408 x 125 x 32 m)
function buildTianfuEaves(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 408, 125, "warmStone");

  // Qinhuang Lake waterfront edge & grand stone boardwalk plinth
  parts.addBoxBase("waterPool", 404, 0.7, 34, 0, 0, 44);
  parts.addBoxBase("warmStone", 404, 2.8, 92, 0, 0, -14);
  parts.addBoxBase("limestone", 392, 1.8, 76, 0, 2.8, -14);

  // Colonnaded Glass Conference Halls nestled under the 408m timber roof (y = 4.6..21.0m)
  parts.addBoxBase("glassDark", 356, 16.5, 56, 0, 4.6, -14);
  parts.addBoxBase("emissiveWarm", 344, 11.5, 56.6, 0, 6.8, -14);

  // Perimeter slender colonnade piers along the lakefront & rear facades
  for (let i = -14; i <= 14; i++) {
    const cx = i * 13.4;
    parts.addCylBase("timber", 0.52, 0.62, 18.2, 8, cx, 4.6, 20);
    parts.addCylBase("limestone", 0.52, 0.62, 18.2, 8, cx, 4.6, -48);
  }

  // Unmistakable 408m-long Gently Sweeping Timber-Ribbed Roof ("亚洲最大单体木结构屋盖", peaking at 32.0m!)
  const segX = 40;
  const segZ = 12;
  const roofW = 406;
  const roofD = 96;
  const roofZOff = -14;
  const topPos: number[] = [];
  const botPos: number[] = [];

  const evalEavesY = (nx: number, nz: number): number => {
    const ax = Math.abs(nx);
    const az = Math.abs(nz);
    // Graceful long horizontal ridge with slight Sichuan upturned wingtips & gentle central peak (32m)
    const ridgeCurve = Math.pow(Math.max(0, 1 - az), 1.32) * 8.4;
    const centerHump = Math.cos(nx * Math.PI * 0.5) * 2.2 * (1 - az * 0.6);
    const wingLift = Math.pow(ax, 2.6) * 2.8 + Math.pow(az, 2.6) * 1.4;
    return 21.4 + ridgeCurve + centerHump + wingLift;
  };

  for (let iz = 0; iz < segZ; iz++) {
    const nz0 = -1 + (2 * iz) / segZ;
    const nz1 = -1 + (2 * (iz + 1)) / segZ;
    for (let ix = 0; ix < segX; ix++) {
      const nx0 = -1 + (2 * ix) / segX;
      const nx1 = -1 + (2 * (ix + 1)) / segX;
      const x0 = nx0 * roofW * 0.5;
      const x1 = nx1 * roofW * 0.5;
      const z0 = nz0 * roofD * 0.5 + roofZOff;
      const z1 = nz1 * roofD * 0.5 + roofZOff;

      const y00 = evalEavesY(nx0, nz0);
      const y10 = evalEavesY(nx1, nz0);
      const y01 = evalEavesY(nx0, nz1);
      const y11 = evalEavesY(nx1, nz1);

      topPos.push(x0, y00, z0, x0, y01, z1, x1, y10, z0);
      topPos.push(x1, y10, z0, x0, y01, z1, x1, y11, z1);

      const thick = 1.4;
      botPos.push(x0, y00 - thick, z0, x1, y10 - thick, z0, x0, y01 - thick, z1);
      botPos.push(x1, y10 - thick, z0, x1, y11 - thick, z1, x0, y01 - thick, z1);
    }
  }

  const topRoofGeo = new THREE.BufferGeometry();
  topRoofGeo.setAttribute("position", new THREE.Float32BufferAttribute(topPos, 3));
  topRoofGeo.computeVertexNormals();
  parts.add("roofTile", topRoofGeo, undefined, true);

  const soffitGeo = new THREE.BufferGeometry();
  soffitGeo.setAttribute("position", new THREE.Float32BufferAttribute(botPos, 3));
  soffitGeo.computeVertexNormals();
  parts.add("timber", soffitGeo, undefined, true);

  // Transverse glulam timber truss ribs & warm gold night soffit glow underneath the 408m roof!
  for (let r = -12; r <= 12; r++) {
    const rx = r * 16;
    const nx = rx / (roofW * 0.5);
    const ribPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 10; s++) {
      const nz = -1 + (2 * s) / 10;
      ribPts.push(new THREE.Vector3(rx, evalEavesY(nx, nz) - 1.65, nz * roofD * 0.5 + roofZOff));
    }
    parts.add("timber", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 14, 0.55, 6, false));
  }

  // Continuous warm timber-gold night soffit light ribbons running 396m along front & rear eaves
  for (const nzVal of [-0.72, 0.72]) {
    const glowPts: THREE.Vector3[] = [];
    for (let k = -16; k <= 16; k++) {
      const nx = k / 16;
      glowPts.push(new THREE.Vector3(nx * (roofW * 0.49), evalEavesY(nx, nzVal) - 2.05, nzVal * roofD * 0.5 + roofZOff));
    }
    parts.add("emissiveWarm", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 36, 0.48, 6, false));
  }

  // Crisp 406m ridge beam crowning at 32m
  parts.addBoxBase("brass", 404, 0.7, 1.2, 0, 31.3, roofZOff);

  return parts;
}

// 54. 天府总部商务区 · 秦皇寺天际线 (210 x 170 x 396 m)
function buildTianfuParkCbd(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 210, 170, "warmStone");

  // Y-shaped green corridor (人字绿廊) & urban podium terrace
  parts.addBoxBase("warmStone", 206, 2.4, 166, 0, 0, 0);
  parts.addBoxBase("bambooGreen", 36, 0.9, 152, 0, 2.4, 0);
  parts.addBoxBase("bambooGreen", 124, 0.9, 28, -22, 2.4, 34, 0.55);
  parts.addBoxBase("bambooGreen", 124, 0.9, 28, 22, 2.4, 34, -0.55);
  parts.addBoxBase("waterPool", 14, 0.6, 98, 0, 2.8, 20);

  // 1. Central Flagship 396m Sleek Tapered Faceted Supertall (中海超塔) at (0, -28)
  const mainX = 0;
  const mainZ = -28;
  parts.addBoxBase("limestone", 58, 16, 58, mainX, 2.4, mainZ);
  parts.addBoxBase("glassDark", 52, 12, 59, mainX, 4.0, mainZ);
  parts.addBoxBase("emissiveWarm", 46, 8, 59.4, mainX, 5.5, mainZ);

  // Stacked tapered faceted tiers rising from y=18m to exact 396.0m
  const tiers: Array<{ y0: number; h: number; rBot: number; rTop: number; rot: number }> = [
    { y0: 18, h: 120, rBot: 26.0, rTop: 22.5, rot: Math.PI / 8 },
    { y0: 138, h: 115, rBot: 22.5, rTop: 18.0, rot: Math.PI / 8 },
    { y0: 253, h: 98, rBot: 18.0, rTop: 12.2, rot: Math.PI / 8 },
    { y0: 351, h: 45, rBot: 12.2, rTop: 6.4, rot: Math.PI / 8 }
  ];
  for (const t of tiers) {
    parts.addCylBase("glass", t.rTop, t.rBot, t.h, 8, mainX, t.y0, mainZ, t.rot);
    // Crisp vertical limestone structural ribs on faceted corners
    for (let c = 0; c < 8; c++) {
      const a = t.rot + (c / 8) * Math.PI * 2;
      const rMid = (t.rBot + t.rTop) * 0.5;
      const tilt = Math.atan2(t.rBot - t.rTop, t.h);
      const ribGeo = new THREE.BoxGeometry(1.0, t.h + 1.5, 1.2);
      parts.add("limestone", ribGeo, {
        x: mainX + Math.cos(a) * rMid,
        y: t.y0 + t.h * 0.5,
        z: mainZ + Math.sin(a) * rMid,
        ry: -a,
        rz: tilt
      });
    }
    // Subtle sky-lobby warm/cool glow bands at tier transitions
    parts.addCylBase("emissiveWarm", t.rTop + 0.3, t.rTop + 0.3, 3.6, 8, mainX, t.y0 + t.h - 2, mainZ, t.rot);
  }
  // Sculpted lantern crown reaching 396m
  parts.addCylBase("emissiveCool", 7.2, 9.5, 14, 8, mainX, 376, mainZ, Math.PI / 8);
  parts.addCylBase("limestone", 6.6, 7.2, 6.0, 8, mainX, 390, mainZ, Math.PI / 8);

  // 2. West Companion Tower (220m chamfered glass-and-limestone tower) at (-66, 18)
  const wX = -66;
  const wZ = 18;
  parts.addBoxBase("limestone", 42, 12, 42, wX, 2.4, wZ);
  parts.addCylBase("glassDark", 15.5, 18.5, 198, 8, wX, 14.4, wZ, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 16.0, 16.0, 4.5, 8, wX, 140, wZ, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 15.6, 15.6, 5.5, 8, wX, 206, wZ, Math.PI / 8);
  parts.addCylBase("limestone", 15.8, 16.0, 7.6, 8, wX, 212.4, wZ, Math.PI / 8);

  // 3. East Companion Tower (180m terraced stepped tower) at (+66, 22)
  const eX = 66;
  const eZ = 22;
  parts.addBoxBase("limestone", 40, 12, 40, eX, 2.4, eZ);
  parts.addBoxBase("glass", 30, 108, 30, eX, 14.4, eZ, 0.15);
  parts.addBoxBase("glassDark", 23, 52, 23, eX + 2, 122.4, eZ - 2, 0.15);
  parts.addBoxBase("emissiveWarm", 23.4, 4.8, 23.4, eX + 2, 168, eZ - 2, 0.15);
  parts.addBoxBase("limestone", 24, 5.6, 24, eX + 2, 174.4, eZ - 2, 0.15);

  // Low-rise green-corridor pavilion blocks framing the podium
  addBambooCluster(parts, -32, 3.3, 46, 5, 9.0, 6, 3);
  addBambooCluster(parts, 32, 3.3, 46, 5, 9.0, 6, 7);

  return parts;
}

export const AXIS_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "north-station": buildNorthStation,
  "open-music-park": buildOpenMusicPark,
  "sichuan-grand-theatre": buildSichuanGrandTheatre,
  "jinjiang-hotel": buildJinjiangHotel,
  "huaxi-clock": buildHuaxiClock,
  "city-music-hall": buildCityMusicHall,
  "chengdu-south": buildChengduSouth,
  "chengdu-skp": buildChengduSkp,
  "century-city": buildCenturyCity,
  "luhu-art": buildLuhuArt,
  "tianfu-eaves": buildTianfuEaves,
  "tianfu-park-cbd": buildTianfuParkCbd
};
