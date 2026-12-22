import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import { PartCollector } from "./materials";

function buildXinglongSupercompute(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 78, 78, "warmStone");

  // Lakeside water basin & cantilevered crisp stone plinth
  parts.addBoxBase("waterPool", 76, 0.7, 76, 0, 0, 0);
  parts.addBoxBase("limestone", 60, 2.8, 60, 0, 0.6, 0);

  // Iconic "Silicon Cube" (硅立方, 36m total height)
  // Inner recessed dark computation core with glowing slate-ice computation grid (emissiveCool)
  parts.addBoxBase("glassDark", 31, 32, 31, 0, 3.4, 0);
  parts.addBoxBase("emissiveCool", 31.6, 28, 31.6, 0, 5.2, 0);

  // Translucent outer faceted blue-glass cube enclosure
  parts.addBoxBase("glass", 36, 32.5, 36, 0, 3.4, 0);

  // Crisp precision aluminum exoskeleton louver frame & corner notches
  const ribCoords = [-18, -12, -6, 0, 6, 12, 18];
  for (const rc of ribCoords) {
    parts.addBoxBase("metal", 0.65, 32.8, 37.2, rc, 3.4, 0);
    parts.addBoxBase("metal", 37.2, 32.8, 0.65, 0, 3.4, rc);
  }
  for (const ry of [10, 18, 26, 34.5]) {
    parts.addBoxBase("metal", 37.4, 0.7, 37.4, 0, ry, 0);
  }

  // Sculpted stepped roof bevels & recessed cool skylight atrium reaching 36m
  parts.addBoxBase("limestone", 34, 1.4, 34, 0, 34.6, 0);
  parts.addBoxBase("emissiveCool", 20, 0.8, 20, 0, 35.4, 0);

  return parts;
}

function buildWciec(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 420, 290, "warmStone");

  // Grand landscaped convention terrace
  parts.addBoxBase("warmStone", 412, 2.2, 282, 0, 0, 0);

  // Central Ceremonial Arrival Plaza & Multi-Function Convention Hall (Z = +72, peaking at 34m)
  const hubZ = 68;
  parts.addCylBase("limestone", 46, 50, 4.0, 36, 0, 2.2, hubZ);
  parts.addCylBase("glass", 38, 42, 22, 32, 0, 6.2, hubZ);
  parts.addCylBase("emissiveWarm", 38.4, 38.4, 14, 32, 0, 9.5, hubZ);
  parts.addCylBase("metal", 46, 38, 5.8, 32, 0, 28.2, hubZ);

  // Monumental V-shaped Twin Wings (8 exhibition halls along each angled wing!)
  for (const side of [-1, 1]) {
    const wingAngle = side * 0.36; // +/- 20.6 degrees V-spread
    const cosA = Math.cos(wingAngle);
    const sinA = Math.sin(wingAngle);

    // Central spine concourse corridor along the wing
    const spineLen = 228;
    const spineMidX = side * 92;
    const spineMidZ = -22;
    parts.addBoxBase("glass", 24, 18, spineLen, spineMidX, 2.2, spineMidZ, -wingAngle);
    parts.addBoxBase("emissiveWarm", 20, 11, spineLen - 8, spineMidX, 5.0, spineMidZ, -wingAngle);
    parts.addBoxBase("limestone", 28, 3.2, spineLen + 6, spineMidX, 20.2, spineMidZ, -wingAngle);

    // 4 paired exhibition hall pavilions (8 per wing = 16 total!)
    for (let h = 0; h < 4; h++) {
      const along = -84 + h * 54;
      for (const flank of [-1, 1]) {
        const localX = flank * 34;
        const localZ = along;
        const wx = spineMidX + localX * cosA + localZ * sinA;
        const wz = spineMidZ - localX * sinA + localZ * cosA;

        // Hall body + vaulted metal roof truss + clerestory glass strip
        parts.addBoxBase("limestone", 38, 17, 42, wx, 2.2, wz, -wingAngle);
        parts.addBoxBase("glass", 39, 5.5, 36, wx, 13.5, wz, -wingAngle);
        // Arched barrel-vault roof shell
        const vaultGeo = new THREE.CylinderGeometry(20, 20, 40, 12, 1, false, 0, Math.PI);
        vaultGeo.rotateZ(Math.PI / 2);
        parts.add("metal", vaultGeo, { x: wx, y: 19.2, z: wz, ry: -wingAngle, sx: 1, sy: 0.42, sz: 1.05 });
      }
    }
  }

  return parts;
}

function buildScifiMuseum(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 210, 185, "warmStone");

  // Jingrong Lake water surface & lakeside boardwalk terrace
  parts.addCylBase("waterPool", 104, 106, 0.7, 48, 0, 0, 0);
  parts.addCylBase("warmStone", 78, 82, 2.2, 42, 0, 0.5, 0);

  // Dark curved glass atrium walls under the floating star-nebula roof
  parts.addCylBase("glassDark", 56, 62, 16, 42, 0, 2.7, 0);
  parts.addCylBase("emissiveCool", 54, 54, 10, 42, 0, 4.8, 0);
  parts.addCylBase("emissiveWarm", 40, 40, 6.5, 32, 0, 4.0, 0);

  // Zaha-style 7-pointed organic star-nebula cantilevered fluid roof (peaking at 32m)
  const lobes = 7;
  const angSegs = 84;
  const radSegs = 12;
  const positions: number[] = [];
  const lowerPositions: number[] = [];

  const evalOuterR = (a: number): number => {
    const starWave = 0.5 + 0.5 * Math.cos(a * lobes);
    return 62 + Math.pow(starWave, 1.45) * 38;
  };

  const evalRoofY = (a: number, t: number, top: boolean): number => {
    const starWave = 0.5 + 0.5 * Math.cos(a * lobes);
    const dome = (1 - t * t) * 9.5;
    const armArch = Math.sin(t * Math.PI * 0.9) * (2.6 + starWave * 3.4);
    const tipLift = Math.pow(t, 2.4) * starWave * 4.2;
    const base = 16.5 + dome + armArch + tipLift;
    return top ? base + (1 - t * 0.65) * 2.2 : base;
  };

  for (let r = 0; r < radSegs; r++) {
    const t0 = r / radSegs;
    const t1 = (r + 1) / radSegs;
    for (let s = 0; s < angSegs; s++) {
      const a0 = (s / angSegs) * Math.PI * 2;
      const a1 = ((s + 1) / angSegs) * Math.PI * 2;

      const r0a = evalOuterR(a0) * t0;
      const r0b = evalOuterR(a1) * t0;
      const r1a = evalOuterR(a0) * t1;
      const r1b = evalOuterR(a1) * t1;

      const x00 = Math.cos(a0) * r0a;
      const z00 = Math.sin(a0) * r0a;
      const x01 = Math.cos(a1) * r0b;
      const z01 = Math.sin(a1) * r0b;
      const x10 = Math.cos(a0) * r1a;
      const z10 = Math.sin(a0) * r1a;
      const x11 = Math.cos(a1) * r1b;
      const z11 = Math.sin(a1) * r1b;

      const yt00 = evalRoofY(a0, t0, true);
      const yt01 = evalRoofY(a1, t0, true);
      const yt10 = evalRoofY(a0, t1, true);
      const yt11 = evalRoofY(a1, t1, true);

      positions.push(x00, yt00, z00, x01, yt01, z01, x10, yt10, z10);
      positions.push(x01, yt01, z01, x11, yt11, z11, x10, yt10, z10);

      const yb00 = evalRoofY(a0, t0, false);
      const yb01 = evalRoofY(a1, t0, false);
      const yb10 = evalRoofY(a0, t1, false);
      const yb11 = evalRoofY(a1, t1, false);

      lowerPositions.push(x00, yb00, z00, x10, yb10, z10, x01, yb01, z01);
      lowerPositions.push(x01, yb01, z01, x10, yb10, z10, x11, yb11, z11);
    }
  }

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  topGeo.computeVertexNormals();
  parts.add("metal", topGeo, undefined, true);

  const botGeo = new THREE.BufferGeometry();
  botGeo.setAttribute("position", new THREE.Float32BufferAttribute(lowerPositions, 3));
  botGeo.computeVertexNormals();
  parts.add("limestone", botGeo, undefined, true);

  // Central luminous starlight oculus ring
  parts.addCylBase("glass", 18, 22, 2.2, 28, 0, 28.5, 0);
  parts.addCylBase("emissiveCool", 16, 19, 1.2, 28, 0, 29.8, 0);

  return parts;
}

function buildPhoenixHill(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 340, 210, "warmStone");

  // Elevated sports park concourse platform bridging the two "Gaiwan Tea" venues
  parts.addBoxBase("warmStone", 332, 4.0, 196, 0, 0, 0);
  parts.addBoxBase("limestone", 120, 4.5, 96, 10, 4.0, 0);

  // 1. West Venue: Professional Football Stadium — the open "Gaiwan Teacup & Saucer" (height = 56m)
  const fX = -68;
  // Teacup saucer terrace ring
  const saucerGeo = new THREE.CylinderGeometry(92, 82, 8, 48);
  saucerGeo.scale(1.06, 1, 0.92);
  parts.add("limestone", saucerGeo, { x: fX, y: 8, z: 0 });

  // Curved flared white-membrane Gaiwan bowl shell (LatheGeometry with open central pitch oculus!)
  const bowlProfile: THREE.Vector2[] = [
    new THREE.Vector2(48, 42),
    new THREE.Vector2(64, 46),
    new THREE.Vector2(82, 56),
    new THREE.Vector2(86, 44),
    new THREE.Vector2(76, 22),
    new THREE.Vector2(68, 8)
  ];
  const bowlGeo = new THREE.LatheGeometry(bowlProfile, 48);
  bowlGeo.scale(1.06, 1, 0.92);
  parts.add("limestone", bowlGeo, { x: fX, y: 0, z: 0 }, true);

  // Recessed glazed stadium facade & warm amber pitch-rim glow
  const glazeGeo = new THREE.CylinderGeometry(74, 72, 18, 42);
  glazeGeo.scale(1.06, 1, 0.92);
  parts.add("glassDark", glazeGeo, { x: fX, y: 20, z: 0 });
  const glowRing = new THREE.TorusGeometry(55, 1.8, 8, 42);
  glowRing.rotateX(Math.PI / 2);
  glowRing.scale(1.06, 0.92, 1);
  parts.add("emissiveWarm", glowRing, { x: fX, y: 44, z: 0 });
  // Pitch turf floor inside the open stadium
  const pitchGeo = new THREE.CylinderGeometry(48, 48, 1.2, 36);
  pitchGeo.scale(1.06, 1, 0.92);
  parts.add("bambooGreen", pitchGeo, { x: fX, y: 4.5, z: 0 });

  // 2. East Venue: Indoor Arena — the rounded "Gaiwan Teacup Lid" resting beside the bowl!
  const aX = 102;
  const lidBaseGeo = new THREE.CylinderGeometry(58, 52, 14, 40);
  lidBaseGeo.scale(1.05, 1, 0.92);
  parts.add("glassDark", lidBaseGeo, { x: aX, y: 11, z: 0 });

  const lidEmissive = new THREE.CylinderGeometry(58.4, 58.4, 5.5, 40);
  lidEmissive.scale(1.05, 1, 0.92);
  parts.add("emissiveWarm", lidEmissive, { x: aX, y: 12, z: 0 });

  const lidProfile: THREE.Vector2[] = [
    new THREE.Vector2(0, 44),
    new THREE.Vector2(22, 42),
    new THREE.Vector2(44, 34),
    new THREE.Vector2(62, 22),
    new THREE.Vector2(66, 16)
  ];
  const lidGeo = new THREE.LatheGeometry(lidProfile, 40);
  lidGeo.scale(1.05, 1, 0.92);
  parts.add("limestone", lidGeo, { x: aX, y: 0, z: 0 }, true);
  // Central teacup lid knob finial
  parts.addCylBase("metal", 11, 13, 3.2, 28, aX, 43, 0);

  return parts;
}

function buildDonganLake(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 290, 260, "warmStone");

  // Lakeside stepped terrace & Dongan Lake water margin
  parts.addCylBase("warmStone", 136, 142, 3.5, 48, 0, 0, 0);
  parts.addCylBase("limestone", 124, 128, 3.0, 48, 0, 3.5, 0);

  // Recessed glazed stadium concourse ring
  parts.addCylBase("glassDark", 114, 118, 22, 48, 0, 6.5, 0);
  parts.addCylBase("emissiveWarm", 114.6, 114.6, 8, 48, 0, 12, 0);

  // Iconic Circular Metallic Flying-Saucer Stadium Dome (peaking at 52m)
  const saucerProfile: THREE.Vector2[] = [
    new THREE.Vector2(38, 49),
    new THREE.Vector2(64, 52),
    new THREE.Vector2(96, 46),
    new THREE.Vector2(126, 32),
    new THREE.Vector2(132, 28),
    new THREE.Vector2(118, 25)
  ];
  const domeGeo = new THREE.LatheGeometry(saucerProfile, 48);
  parts.add("metal", domeGeo, { x: 0, y: 0, z: 0 }, true);

  // 36 radiating structural ribs across the flying-saucer roof
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const rx = Math.cos(a) * 82;
    const rz = Math.sin(a) * 82;
    const ribGeo = new THREE.BoxGeometry(1.1, 1.4, 86);
    parts.add("limestone", ribGeo, { x: rx, y: 40.5, z: rz, ry: -a + Math.PI * 0.5, rx: 0.22 });
  }

  // Central Sunbird Oculus Skylight & golden brass ring (52m crown)
  parts.addCylBase("glass", 38, 38, 2.0, 36, 0, 48.0, 0);
  const oculusRing = new THREE.TorusGeometry(38, 1.8, 10, 40);
  oculusRing.rotateX(Math.PI / 2);
  parts.add("brass", oculusRing, { x: 0, y: 49.5, z: 0 });
  parts.addCylBase("emissiveWarm", 34, 34, 0.8, 32, 0, 47.6, 0);

  return parts;
}

function buildChengduEast(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 380, 240, "warmStone");

  // Elevated railway station deck & East/West viaduct plazas
  parts.addBoxBase("warmStone", 374, 4.5, 232, 0, 0, 0);
  parts.addBoxBase("limestone", 360, 3.0, 196, 0, 4.5, 0);

  // Concourse glazed hall & platform sheds
  parts.addBoxBase("glassDark", 316, 18, 168, 0, 7.5, 0);
  parts.addBoxBase("emissiveWarm", 308, 12, 169, 0, 10, 0);

  // Massive overhanging arched station roof canopy (350m x 198m, peaking at 36m)
  const spanCount = 5;
  const spanW = 64;
  for (let s = 0; s < spanCount; s++) {
    const cx = -128 + s * 64;
    const archGeo = new THREE.CylinderGeometry(36, 36, 196, 16, 1, false, 0, Math.PI);
    archGeo.rotateX(Math.PI / 2);
    parts.add("metal", archGeo, { x: cx, y: 24, z: 0, sx: (spanW * 0.52) / 36, sy: 0.34, sz: 1 });
    // Skylight glass ribbon along the arch crest
    parts.addBoxBase("glass", 12, 1.4, 194, cx, 35.0, 0);
  }
  // Longitudinal eave cornice fascia framing the grand roof
  parts.addBoxBase("limestone", 346, 3.2, 6, 0, 23.5, 98);
  parts.addBoxBase("limestone", 346, 3.2, 6, 0, 23.5, -98);

  // Sculptural Sanxingdui Bronze-Mask inspired flared pylons along the station concourse edges
  const pylonXs = [-140, -70, 0, 70, 140];
  for (const px of pylonXs) {
    for (const pz of [-102, 102]) {
      parts.addCylBase("terracotta", 5.8, 3.4, 24, 4, px, 4.5, pz, Math.PI * 0.25);
      parts.addBoxBase("brass", 9.6, 2.2, 4.5, px, 26.5, pz);
    }
  }

  return parts;
}

export const SCITECH_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "xinglong-supercompute": buildXinglongSupercompute,
  wciec: buildWciec,
  "scifi-museum": buildScifiMuseum,
  "phoenix-hill": buildPhoenixHill,
  "dongan-lake": buildDonganLake,
  "chengdu-east": buildChengduEast
};

