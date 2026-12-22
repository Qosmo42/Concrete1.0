import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import { PartCollector, addBambooCluster, type MaterialKey } from "./materials";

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

// 1. 成都天府国际机场 TFU (1200 x 760 x 99 m)
function buildTianfuAirport(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 1200, 760, "concrete");

  // Main airfield concrete apron & forecourt esplanade
  parts.addBoxBase("concrete", 1188, 2.2, 748, 0, 0, 0);
  parts.addBoxBase("warmStone", 620, 1.4, 420, 0, 2.2, 40);

  // Architectural North & South parallel runways with clean centerline strips & warm edge beacons
  for (const rz of [-315, 315]) {
    parts.addBoxBase("glassDark", 1140, 0.8, 52, 0, 2.2, rz);
    for (let m = -9; m <= 9; m++) {
      parts.addBoxBase("limestone", 32, 0.95, 2.6, m * 56, 2.25, rz);
    }
    parts.addBoxBase("emissiveWarm", 1080, 0.5, 1.4, 0, 2.6, rz - 25);
    parts.addBoxBase("emissiveCool", 1080, 0.5, 1.4, 0, 2.6, rz + 25);
  }

  // Twin sweeping curved "太阳神鸟" (Sunbird) spread-wing T1 (west) & T2 (east) terminals
  for (const side of [-1, 1]) {
    const cx = side * 245;
    const cz = 10;

    // Curved crescent terminal headhouse sculpted from arc segments (curving outward like spread wings)
    const arcSegs = 12;
    const wingSpanR = 148;
    for (let i = 0; i < arcSegs; i++) {
      const t0 = -0.44 * Math.PI + ((i + 0.5) / arcSegs) * 0.88 * Math.PI;
      const arcLen = (0.88 * Math.PI * wingSpanR) / arcSegs + 3.5;
      const wx = cx - side * Math.cos(t0) * wingSpanR * 0.42;
      const wz = cz + Math.sin(t0) * wingSpanR;
      const rot = side > 0 ? t0 : -t0;

      // Glass concourse body + warm interior glow + swept Sunbird roof canopy
      parts.addBoxBase("glass", 42, 22, arcLen, wx, 3.6, wz, rot);
      parts.addBoxBase("emissiveWarm", 38, 12, arcLen - 2, wx, 7.5, wz, rot);
      parts.addBoxBase("limestone", 52, 3.6, arcLen + 4, wx, 25.6, wz, rot);
      parts.addBoxBase("brass", 53, 1.0, arcLen + 4, wx, 29.2, wz, rot);
    }

    // 3 radiating Sunbird feather concourse piers extending onto the airfield apron
    for (let p = -1; p <= 1; p++) {
      const pierAngle = p * 0.34;
      const pierLen = p === 0 ? 215 : 192;
      const dirX = side;
      const px = cx + dirX * (Math.cos(pierAngle) * (pierLen * 0.5 - 24));
      const pz = cz + Math.sin(pierAngle) * (pierLen * 0.5 + 16);
      const ry = side > 0 ? -pierAngle : pierAngle;

      parts.addBoxBase("glass", pierLen, 14.5, 22, px, 3.6, pz, ry);
      parts.addBoxBase("emissiveWarm", pierLen - 8, 7.5, 22.6, px, 6.8, pz, ry);
      parts.addBoxBase("metal", pierLen + 8, 2.8, 26, px, 18.1, pz, ry);

      // Aircraft loading jetbridge fingers along each pier
      for (const j of [-52, -12, 28, 66]) {
        for (const fz of [-1, 1]) {
          const jx = px + Math.cos(ry) * j + Math.sin(ry) * (fz * 18);
          const jz = pz - Math.sin(ry) * j + Math.cos(ry) * (fz * 18);
          parts.addBoxBase("concrete", 5.5, 5.5, 14, jx, 3.6, jz, ry);
        }
      }
    }
  }

  // Central GTC (Ground Transportation Center) & Skybridge Transit Hub linking T1 and T2
  const gtcZ = 148;
  parts.addCylBase("limestone", 58, 62, 6.0, 36, 0, 3.6, gtcZ);
  parts.addCylBase("glass", 48, 52, 18, 36, 0, 9.6, gtcZ);
  parts.addCylBase("emissiveWarm", 46, 46, 10, 36, 0, 12.5, gtcZ);
  parts.addCylBase("brass", 54, 48, 3.2, 36, 0, 27.6, gtcZ);
  parts.addBoxBase("waterPool", 84, 0.7, 38, 0, 3.4, gtcZ + 76);

  // Elevated skybridge corridors connecting central GTC to T1 & T2 headhouses
  for (const side of [-1, 1]) {
    parts.addBoxBase("glass", 220, 10.5, 18, side * 120, 12.0, 96, side * 0.42);
    parts.addBoxBase("emissiveWarm", 216, 5.5, 18.5, side * 120, 14.0, 96, side * 0.42);
    parts.addBoxBase("limestone", 224, 2.2, 21, side * 120, 22.5, 96, side * 0.42);
  }

  // Iconic Sculpted 99.0m ATC Control Tower standing cleanly between T1 & T2 at (0, -36)
  const atcX = 0;
  const atcZ = -36;
  parts.addCylBase("limestone", 22, 25, 6.0, 28, atcX, 3.6, atcZ);

  // Flared sculptural lotus/calyx shaft profile (y = 9.6..82.0m)
  const shaftProfile: THREE.Vector2[] = [
    new THREE.Vector2(14.5, 9.6),
    new THREE.Vector2(9.2, 26.0),
    new THREE.Vector2(6.6, 50.0),
    new THREE.Vector2(7.8, 68.0),
    new THREE.Vector2(13.2, 82.0)
  ];
  parts.add("limestone", new THREE.LatheGeometry(shaftProfile, 24), { x: atcX, y: 0, z: atcZ }, true);

  // Brass vertical structural ribs framing the ATC tower
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.addBoxBase("brass", 1.1, 70, 1.1, atcX + Math.cos(a) * 8.2, 10, atcZ + Math.sin(a) * 8.2, -a);
  }

  // 360-degree angled ATC glass control cab + warm beacon glow (y = 82..91.5m)
  parts.addCylBase("glassDark", 15.6, 12.4, 8.2, 24, atcX, 82.0, atcZ);
  parts.addCylBase("emissiveWarm", 14.8, 12.0, 4.8, 24, atcX, 83.6, atcZ);
  // Cantilevered radar roof disc + mast reaching exact 99.0m
  parts.addCylBase("limestone", 17.5, 15.6, 2.4, 24, atcX, 90.2, atcZ);
  parts.addCylBase("metal", 0.5, 1.4, 6.4, 10, atcX, 92.6, atcZ);
  parts.addSphere("emissiveWarm", 1.1, 10, 8, atcX, 98.4, atcZ);

  return parts;
}

// 2. 龙泉山 · 丹景台「城市之眼」 (110 x 110 x 22 m)
function buildDanjingTerrace(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "circle", 110, 110, "warmStone");

  // Stepped Longquanshan ridge stone amphitheater terrace (y = 0..4.5m)
  parts.addCylBase("warmStone", 53, 55, 2.5, 48, 0, 0, 0);
  parts.addCylBase("limestone", 46, 48, 2.0, 48, 0, 2.5, 0);

  // Central sunken Sunbird Oculus reflecting basin & brass medallion
  parts.addCylBase("waterPool", 15.5, 15.5, 0.6, 36, 0, 4.1, 0);
  const sunbirdRing = new THREE.TorusGeometry(11.5, 0.75, 10, 36);
  sunbirdRing.rotateX(Math.PI / 2);
  parts.add("brass", sunbirdRing, { x: 0, y: 4.7, z: 0 });

  // Signature Orange-Terracotta & Warm Brass Spiraling Circular Observation Disc (height = 22.0m)
  const segs = 56;
  const rIn = 16.5;
  const rOut = 47.0;
  const spiralPos: number[] = [];
  const startAngle = -Math.PI * 0.25;
  const totalSweep = Math.PI * 1.88;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const a0 = startAngle + t0 * totalSweep;
    const a1 = startAngle + t1 * totalSweep;
    const y0 = 5.4 + Math.pow(t0, 0.85) * 16.0;
    const y1 = 5.4 + Math.pow(t1, 0.85) * 16.0;
    const thick = 1.6;

    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    // Top deck face
    spiralPos.push(
      c0 * rIn, y0, s0 * rIn,
      c0 * rOut, y0, s0 * rOut,
      c1 * rOut, y1, s1 * rOut,
      c0 * rIn, y0, s0 * rIn,
      c1 * rOut, y1, s1 * rOut,
      c1 * rIn, y1, s1 * rIn
    );
    // Soffit underside
    spiralPos.push(
      c0 * rIn, y0 - thick, s0 * rIn,
      c1 * rOut, y1 - thick, s1 * rOut,
      c0 * rOut, y0 - thick, s0 * rOut,
      c0 * rIn, y0 - thick, s0 * rIn,
      c1 * rIn, y1 - thick, s1 * rIn,
      c1 * rOut, y1 - thick, s1 * rOut
    );
    // Outer & inner vertical fascia rims
    spiralPos.push(
      c0 * rOut, y0, s0 * rOut,
      c0 * rOut, y0 - thick, s0 * rOut,
      c1 * rOut, y1 - thick, s1 * rOut,
      c0 * rOut, y0, s0 * rOut,
      c1 * rOut, y1 - thick, s1 * rOut,
      c1 * rOut, y1, s1 * rOut
    );
    spiralPos.push(
      c0 * rIn, y0, s0 * rIn,
      c1 * rIn, y1 - thick, s1 * rIn,
      c0 * rIn, y0 - thick, s0 * rIn,
      c0 * rIn, y0, s0 * rIn,
      c1 * rIn, y1, s1 * rIn,
      c1 * rIn, y1 - thick, s1 * rIn
    );
  }
  const spiralGeo = new THREE.BufferGeometry();
  spiralGeo.setAttribute("position", new THREE.Float32BufferAttribute(spiralPos, 3));
  spiralGeo.computeVertexNormals();
  parts.add("terracotta", spiralGeo, undefined, true);

  // Brass rim edge & warm continuous night accent tracing the spiral disc
  const outerPts: THREE.Vector3[] = [];
  const innerPts: THREE.Vector3[] = [];
  const glowPts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = startAngle + t * totalSweep;
    const y = 5.4 + Math.pow(t, 0.85) * 16.0;
    outerPts.push(new THREE.Vector3(Math.cos(a) * (rOut + 0.4), y + 0.35, Math.sin(a) * (rOut + 0.4)));
    innerPts.push(new THREE.Vector3(Math.cos(a) * (rIn - 0.3), y + 0.25, Math.sin(a) * (rIn - 0.3)));
    glowPts.push(new THREE.Vector3(Math.cos(a) * (rOut + 0.2), y - 0.8, Math.sin(a) * (rOut + 0.2)));
  }
  parts.add("brass", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outerPts), 64, 0.55, 6, false));
  parts.add("brass", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerPts), 64, 0.45, 6, false));
  parts.add("emissiveWarm", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 64, 0.42, 6, false));

  // Curved exhibition gallery beneath the elevated high arc + perimeter steel support columns
  for (let i = 4; i < segs; i += 4) {
    const t = i / segs;
    const a = startAngle + t * totalSweep;
    const y = 5.4 + Math.pow(t, 0.85) * 16.0 - 1.5;
    if (y > 6.5) {
      parts.addCylBase("metal", 0.55, 0.7, y - 4.5, 8, Math.cos(a) * 38, 4.5, Math.sin(a) * 38);
      if (t > 0.35 && t < 0.88) {
        parts.addBoxBase("glassDark", 10, y - 5.0, 18, Math.cos(a) * 31, 4.5, Math.sin(a) * 31, -a);
        parts.addBoxBase("emissiveWarm", 9.6, (y - 5.5) * 0.65, 18.4, Math.cos(a) * 31, 5.2, Math.sin(a) * 31, -a);
      }
    }
  }

  return parts;
}

// 3. 三岔湖 · 马鞍山观景台 (140 x 110 x 20 m)
function buildSanchaLake(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  const skirtM = addGenerousSkirt(parts, landmark, "rect", 140, 110, "warmStone");

  // Lakeside peninsula terrain + calm Sancha Lake inlet bay
  parts.addBoxBase("warmStone", 136, 1.2, 106, 0, -0.4, 0);
  parts.addBoxBase("waterPool", 132, 0.9, 102, 0, 0.4, 0);

  // Ma'anshan wooded lakeside ridge on the West bank
  parts.addCylBase("warmStone", 34, 38, 3.8, 28, -32, 0.4, -12);
  parts.addCylBase("bambooGreen", 28, 32, 2.2, 24, -34, 4.2, -14);
  addBambooCluster(parts, -44, 6.2, -24, 6, 8.8, 6, 10);

  // Sculpted Lakeside Curved Timber-and-Stone Viewing Pavilion perched over water piers (height = 20.0m)
  const pavX = -16;
  const pavZ = -6;
  // Water piers reaching solidly to foundation
  for (const px of [-28, -16, -4]) {
    for (const pz of [-18, 6]) {
      parts.addCylBase("limestone", 1.4, 1.8, 6.2 + Math.min(skirtM, 4), 10, px, -Math.min(skirtM, 4), pz);
    }
  }
  parts.addBoxBase("timber", 38, 1.6, 30, pavX, 5.4, pavZ, -0.18);
  parts.addBoxBase("glassDark", 28, 7.2, 20, pavX, 7.0, pavZ, -0.18);
  parts.addBoxBase("emissiveWarm", 24, 4.8, 20.4, pavX, 8.0, pavZ, -0.18);
  // Sweeping curved cantilevered observation canopy peaking at 20.0m
  parts.addBox("timber", 44, 1.5, 34, pavX, 15.6, pavZ, -0.18, 0.08, -0.06);
  parts.addBox("roofTile", 48, 2.4, 38, pavX, 18.0, pavZ, -0.18, 0.12, -0.08);
  parts.addBox("brass", 48.6, 0.45, 38.6, pavX, 19.6, pavZ, -0.18, 0.12, -0.08);

  // Graceful S-Curved Timber Viewing Boardwalk & Circular Lake Island Overlook
  const walkPts = [
    new THREE.Vector3(2, 5.4, -4),
    new THREE.Vector3(20, 4.8, 10),
    new THREE.Vector3(36, 4.4, -8),
    new THREE.Vector3(50, 4.2, 8)
  ];
  const walkCurve = new THREE.CatmullRomCurve3(walkPts);
  const walkGeo = new THREE.TubeGeometry(walkCurve, 36, 2.2, 6, false);
  walkGeo.scale(1, 0.28, 1);
  walkGeo.translate(0, 4.6 * (1 - 0.28), 0);
  parts.add("timber", walkGeo);
  for (let i = 0; i <= 6; i++) {
    const p = walkCurve.getPoint(i / 6);
    parts.addCylBase("timber", 0.55, 0.65, 5.0, 8, p.x, 0.4, p.z);
    parts.addBoxBase("emissiveWarm", 0.5, 0.8, 0.5, p.x, 5.0, p.z + 1.8);
  }
  // Circular lakeside island viewing deck at end of boardwalk
  parts.addCylBase("warmStone", 13.5, 15.0, 4.4, 24, 52, 0.4, 10);
  parts.addCylBase("timber", 12.8, 12.8, 0.8, 24, 52, 4.8, 10);
  parts.addCylBase("emissiveWarm", 13.1, 13.1, 0.4, 24, 52, 4.4, 10);

  // Arched footbridge spanning south inlet cove
  parts.addBoxBase("limestone", 5.5, 4.6, 5.5, -4, 0.4, 28);
  parts.addBoxBase("limestone", 5.5, 4.6, 5.5, 32, 0.4, 28);
  const archPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = -4 + t * 36;
    const y = 3.2 + Math.sin(t * Math.PI) * 3.8;
    archPts.push(new THREE.Vector3(x, y, 28));
  }
  const archGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 24, 1.7, 6, false);
  archGeo.scale(1, 0.35, 1);
  archGeo.translate(0, 4.8 * (1 - 0.35), 0);
  parts.add("limestone", archGeo);

  return parts;
}

// 4. 青白江 · 成都国际铁路港 (420 x 210 x 36 m)
function buildQingbaijiangRailport(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 420, 210, "concrete");

  // Intermodal rail-freight concrete yard slab
  parts.addBoxBase("concrete", 414, 1.6, 204, 0, 0, 0);

  // 6 parallel rail tracks spanning X across the container yard
  const trackZ = [-52, -38, -24, -10, 4, 18];
  for (const tz of trackZ) {
    parts.addBoxBase("warmStone", 404, 0.5, 4.6, 0, 1.6, tz);
    parts.addBoxBase("metal", 404, 0.35, 0.55, 0, 2.1, tz - 0.9);
    parts.addBoxBase("metal", 404, 0.35, 0.55, 0, 2.1, tz + 0.9);
  }

  // Row of 5 towering rail-mounted steel gantry cranes (x = -140, -70, 0, +70, +140, height = 36.0m)
  const craneXs = [-140, -70, 0, 70, 140];
  for (const cx of craneXs) {
    const legSpanZ = 56;
    const legSpreadX = 14;
    // 4 heavy A-frame portal legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.addBox(
          "terracotta",
          2.2,
          29.5,
          2.4,
          cx + sx * (legSpreadX * 0.42),
          16.5,
          -17 + sz * (legSpanZ * 0.5),
          0,
          0,
          -sx * 0.18
        );
      }
      // Ground bogie rail-carriage beams
      parts.addBoxBase("metal", 18, 2.4, 3.8, cx, 1.6, -17 + sx * (legSpanZ * 0.5));
    }

    // Twin horizontal upper crane bridge girders spanning across Z (-58..+24)
    parts.addBoxBase("terracotta", 10, 3.2, 86, cx, 29.8, -17);
    // Upper A-frame machinery truss peaking at exact 36.0m
    parts.addBoxBase("crimson", 8, 3.0, 22, cx, 33.0, -17);
    parts.addBoxBase("limestone", 12, 1.4, 14, cx, 30.8, -17);
    // Warm gantry work floodlights & aviation beacon accents at night
    parts.addBoxBase("emissiveWarm", 7.6, 1.1, 10, cx, 28.6, -17);
    parts.addBoxBase("emissiveWarm", 2.2, 1.2, 2.2, cx, 34.8, -17);
  }

  // Neatly arranged muted architectural intermodal container stacks
  const containerMats: MaterialKey[] = ["terracotta", "glassDark", "metal", "warmStone", "crimson"];
  for (let row = 0; row < 3; row++) {
    const cz = -74 + row * 124; // north bay (-74) & south loading bays (+50)
    const bayZ = row === 0 ? -76 : row === 1 ? 38 : 50;
    void cz;
    for (let col = -8; col <= 8; col++) {
      if (col % 3 === 0) continue; // forklift aisle gaps
      const bx = col * 21;
      const tiers = 2 + ((Math.abs(col) + row) % 2);
      for (let h = 0; h < tiers; h++) {
        const mat = containerMats[(Math.abs(col) + h + row) % containerMats.length];
        parts.addBoxBase(mat, 18.2, 2.9, 6.2, bx, 1.6 + h * 2.95, bayZ);
      }
    }
  }

  // Port Operations & Customs Hub Building along south frontage (z = +80)
  parts.addBoxBase("limestone", 142, 16, 28, 0, 1.6, 80);
  parts.addBoxBase("glass", 126, 10.5, 28.6, 0, 4.8, 80);
  parts.addBoxBase("emissiveCool", 118, 6.5, 28.9, 0, 6.5, 80);
  parts.addBoxBase("metal", 148, 2.4, 32, 0, 17.6, 80);

  return parts;
}

// 5. 金堂 · 淮州新城通航枢纽 (240 x 150 x 34 m)
function buildHuaizhouJintang(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  addGenerousSkirt(parts, landmark, "rect", 240, 150, "warmStone");

  // Tuojiang valley waterfront plaza & general aviation apron
  parts.addBoxBase("warmStone", 236, 1.6, 146, 0, 0, 0);
  parts.addBoxBase("waterPool", 230, 0.7, 22, 0, 1.1, 61);
  parts.addBoxBase("concrete", 210, 0.7, 64, 16, 1.6, -24);

  // Sweeping Curved International Exhibition Hall (west side, x = -54, z = +8, height ~24m)
  const exX = -54;
  const exZ = 8;
  parts.addBoxBase("limestone", 104, 3.2, 66, exX, 1.6, exZ);
  parts.addBoxBase("glass", 92, 13.5, 56, exX, 4.8, exZ);
  parts.addBoxBase("emissiveWarm", 86, 8.8, 56.5, exX, 7.0, exZ);
  // Wing-like sculpted curved roof shell
  const wingRoof = new THREE.CylinderGeometry(33, 33, 108, 16, 1, false, 0, Math.PI);
  wingRoof.rotateZ(Math.PI / 2);
  parts.add("metal", wingRoof, { x: exX, y: 18.2, z: exZ, sy: 0.2 });
  parts.addBoxBase("limestone", 108, 1.6, 62, exX, 17.8, exZ);

  // Arched General-Aviation Hangar (east side, x = +62, z = -16, height ~22m)
  const hanX = 62;
  const hanZ = -16;
  parts.addBoxBase("limestone", 80, 11, 60, hanX, 1.6, hanZ);
  parts.addBoxBase("emissiveWarm", 64, 8.5, 60.6, hanX, 2.2, hanZ);
  const vaultGeo = new THREE.CylinderGeometry(31, 31, 82, 16, 1, false, 0, Math.PI);
  vaultGeo.rotateZ(Math.PI / 2);
  parts.add("metal", vaultGeo, { x: hanX, y: 12.2, z: hanZ, sx: 1, sy: 0.34, sz: 1.0 });
  // Structural limestone arch ribs across the hangar
  for (let i = -3; i <= 3; i++) {
    parts.addBoxBase("limestone", 2.0, 12.2, 63, hanX + i * 12, 1.6, hanZ);
  }

  // Parked sleek GA aircraft silhouette on the central apron
  parts.addCylBase("limestone", 1.1, 1.4, 15, 10, 18, 2.6, 16, 0);
  parts.addBoxBase("limestone", 19, 0.5, 3.2, 18, 3.6, 16);

  // Sleek Apron Control Tower (x = +12, z = -38, reaching exact 34.0m)
  const twX = 12;
  const twZ = -38;
  parts.addBoxBase("limestone", 16, 3.0, 16, twX, 1.6, twZ);
  parts.addCylBase("limestone", 4.2, 6.2, 21.0, 14, twX, 4.6, twZ);
  parts.addCylBase("glassDark", 7.4, 5.2, 4.8, 16, twX, 25.6, twZ);
  parts.addCylBase("emissiveCool", 7.0, 5.0, 2.6, 16, twX, 26.8, twZ);
  parts.addCylBase("metal", 8.6, 7.6, 1.6, 16, twX, 30.4, twZ);
  parts.addCylBase("brass", 0.35, 0.7, 2.0, 8, twX, 32.0, twZ);

  return parts;
}

export const EASTGATE_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "tianfu-airport": buildTianfuAirport,
  "danjing-terrace": buildDanjingTerrace,
  "sancha-lake": buildSanchaLake,
  "qingbaijiang-railport": buildQingbaijiangRailport,
  "huaizhou-jintang": buildHuaizhouJintang
};
