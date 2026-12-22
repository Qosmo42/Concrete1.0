import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import { PartCollector } from "./materials";

function buildTwinTowers(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 130, 56, "warmStone");

  // Shared financial-plaza podium base
  parts.addBoxBase("limestone", 126, 4.0, 52, 0, 0, 0);
  parts.addBoxBase("waterPool", 38, 0.6, 26, 0, 3.8, 0);

  // Two symmetrical 218m tapered/chamfered towers at x = -38 and x = +38
  for (const tx of [-38, 38]) {
    // Ground lobby colonnade (y = 4..18m)
    parts.addCylBase("glassDark", 17.5, 19.0, 14, 8, tx, 4, 0, Math.PI / 8);
    parts.addCylBase("emissiveWarm", 16.5, 17.5, 10, 8, tx, 5, 0, Math.PI / 8);

    // Main 218m chamfered curtain-wall shaft using emissiveTwin shader material!
    const shaftGeo = new THREE.CylinderGeometry(14.5, 17.8, 198, 8);
    parts.add("emissiveTwin", shaftGeo, { x: tx, y: 4 + 99, z: 0, ry: Math.PI / 8 });

    // Subtle limestone vertical chamfer corner ribs framing the glass curtain
    for (let c = 0; c < 4; c++) {
      const angle = (c / 4) * Math.PI * 2 + Math.PI * 0.25;
      const rx = Math.cos(angle) * 16.6;
      const rz = Math.sin(angle) * 16.6;
      parts.addBoxBase("limestone", 2.2, 206, 2.2, tx + rx, 4, rz, angle);
    }

    // Recessed architectural sky-crown & helipad parapet reaching 218m
    parts.addCylBase("glassDark", 12.8, 14.2, 12, 8, tx, 202, 0, Math.PI / 8);
    parts.addCylBase("emissiveWarm", 13.0, 13.0, 4.5, 8, tx, 205, 0, Math.PI / 8);
    parts.addCylBase("limestone", 14.4, 14.6, 4.0, 8, tx, 214, 0, Math.PI / 8);
  }

  return parts;
}

function buildJiaoziRing(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 115, 115, "warmStone");

  // Circular intersection plaza disk
  parts.addCylBase("warmStone", 56, 57, 1.0, 48, 0, 0, 0);

  // Continuous undulating circular elevated pedestrian bridge (R = 46m, height 8m..15m)
  const segs = 64;
  const ringR = 46;
  const deckPts: THREE.Vector3[] = [];
  const innerPts: THREE.Vector3[] = [];
  const glowPts: THREE.Vector3[] = [];

  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const waveY = 10.8 + 3.2 * Math.sin(t * 2 + 0.4) + 1.0 * Math.cos(t * 4);
    deckPts.push(new THREE.Vector3(Math.cos(t) * ringR, waveY, Math.sin(t) * ringR));
    innerPts.push(new THREE.Vector3(Math.cos(t) * (ringR - 3.6), waveY + 0.6, Math.sin(t) * (ringR - 3.6)));
    glowPts.push(new THREE.Vector3(Math.cos(t) * ringR, waveY - 1.05, Math.sin(t) * ringR));
  }

  const deckCurve = new THREE.CatmullRomCurve3(deckPts, true);
  const deckGeo = new THREE.TubeGeometry(deckCurve, 96, 2.8, 8, true);
  // Slightly flatten vertical thickness of the ring deck
  deckGeo.scale(1, 0.55, 1);
  // Adjust y back up since scale scaled y around 0
  const avgY = 10.8 * (1 - 0.55);
  deckGeo.translate(0, avgY, 0);
  parts.add("terracotta", deckGeo);

  // Brass outer architectural ribbon trim & inner parapet
  const trimCurve = new THREE.CatmullRomCurve3(
    deckPts.map((p) => new THREE.Vector3(p.x * 1.045, p.y, p.z * 1.045)),
    true
  );
  parts.add("brass", new THREE.TubeGeometry(trimCurve, 96, 0.55, 6, true));

  const railCurve = new THREE.CatmullRomCurve3(innerPts, true);
  parts.add("glass", new THREE.TubeGeometry(railCurve, 96, 0.45, 6, true));

  const glowCurve = new THREE.CatmullRomCurve3(glowPts, true);
  parts.add("emissiveWarm", new THREE.TubeGeometry(glowCurve, 96, 0.48, 6, true));

  // 8 sculpted Y-shaped piers supporting the ring
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2;
    const px = Math.cos(t) * ringR;
    const pz = Math.sin(t) * ringR;
    const py = 10.8 + 3.2 * Math.sin(t * 2 + 0.4) + 1.0 * Math.cos(t * 4);
    parts.addCylBase("metal", 1.1, 1.5, py - 1.2, 8, px, 1.0, pz);
    parts.addBox("brass", 4.6, 1.0, 1.6, px, py - 1.2, pz, -t);
  }

  return parts;
}

function buildGlobalCenter(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 500, 400, "warmStone");

  const W = 496;
  const D = 390;

  // Monumental stepped plaza base
  parts.addBoxBase("warmStone", W, 4.0, D, 0, 0, 0);
  // Central south forecourt reflecting pool & fountains
  parts.addBoxBase("waterPool", 180, 0.6, 66, 0, 3.8, 152);

  // Main monumental palace block (height ~72m base flanks + 100m undulating ocean-wave shell)
  parts.addBoxBase("limestone", 460, 62, 310, 0, 4.0, -18);
  parts.addBoxBase("glass", 440, 52, 312, 0, 10, -18);
  parts.addBoxBase("emissiveWarm", 420, 42, 313, 0, 14, -18);

  // Repeating monumental arched colonnade bays along the south & north facades
  const bayCount = 18;
  for (let i = 0; i <= bayCount; i++) {
    const bx = -220 + (440 * i) / bayCount;
    parts.addBoxBase("limestone", 4.4, 66, 10, bx, 4.0, 140);
    parts.addBoxBase("limestone", 4.4, 66, 10, bx, 4.0, -174);
  }

  // Sculpted rippling ocean-wave barrel-arch roof shell (peaking at 100m!)
  const segX = 28;
  const segZ = 18;
  const roofW = 486;
  const roofD = 344;
  const roofZOff = -16;
  const positions: number[] = [];
  const glassPositions: number[] = [];

  const evalWaveY = (nx: number, nz: number): number => {
    const az = Math.abs(nz); // 0 at center crest, 1 at eave edge
    // Barrel arch across Z + rhythmic ocean-wave ripples across X
    const arch = Math.pow(Math.max(0, 1 - az * az), 0.72) * 28.5;
    const waveCrest = Math.cos(nx * Math.PI * 2.0) * 4.2 * (1 - az * 0.65) + 4.2;
    const edgeFlare = Math.pow(az, 3.0) * 3.5;
    return 62 + arch + waveCrest + edgeFlare;
  };

  for (let iz = 0; iz < segZ; iz++) {
    const nz0 = -1 + (2 * iz) / segZ;
    const nz1 = -1 + (2 * (iz + 1)) / segZ;
    const isSkylight = Math.abs((nz0 + nz1) * 0.5) < 0.24;

    for (let ix = 0; ix < segX; ix++) {
      const nx0 = -1 + (2 * ix) / segX;
      const nx1 = -1 + (2 * (ix + 1)) / segX;
      const x0 = nx0 * roofW * 0.5;
      const x1 = nx1 * roofW * 0.5;
      const z0 = nz0 * roofD * 0.5 + roofZOff;
      const z1 = nz1 * roofD * 0.5 + roofZOff;

      const y00 = evalWaveY(nx0, nz0);
      const y10 = evalWaveY(nx1, nz0);
      const y01 = evalWaveY(nx0, nz1);
      const y11 = evalWaveY(nx1, nz1);

      const target = isSkylight ? glassPositions : positions;
      target.push(x0, y00, z0, x0, y01, z1, x1, y10, z0);
      target.push(x1, y10, z0, x0, y01, z1, x1, y11, z1);
    }
  }

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  shellGeo.computeVertexNormals();
  parts.add("limestone", shellGeo, undefined, true);

  const skyGeo = new THREE.BufferGeometry();
  skyGeo.setAttribute("position", new THREE.Float32BufferAttribute(glassPositions, 3));
  skyGeo.computeVertexNormals();
  parts.add("glass", skyGeo, undefined, true);

  // Structural arch ribs over the wave roof
  for (let r = -6; r <= 6; r++) {
    const rx = r * 36;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const nz = -1 + (2 * s) / 12;
      const nx = rx / (roofW * 0.5);
      pts.push(new THREE.Vector3(rx, evalWaveY(nx, nz) + 0.6, nz * roofD * 0.5 + roofZOff));
    }
    parts.add("metal", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 1.2, 6, false));
  }

  return parts;
}

function buildTianfuIfc(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 240, 220, "warmStone");

  // Landscaped podium ring & sunken central reflecting lake
  parts.addCylBase("warmStone", 112, 115, 2.4, 48, 0, 0, 0);
  parts.addCylBase("waterPool", 42, 42, 0.7, 40, 0, 2.0, 0);
  parts.addCylBase("brass", 9, 10, 1.4, 24, 0, 2.2, 0);

  // 9 radial lotus/hibiscus petal office pavilions (staggered 38m..62m heights)
  const petalHeights = [62, 54, 48, 58, 44, 52, 60, 46, 56];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const dist = 74;
    const px = Math.cos(a) * dist;
    const pz = Math.sin(a) * dist;
    const h = petalHeights[i];

    // Stepped curved hibiscus-petal tower block facing inward toward the water court
    parts.addBoxBase("glass", 34, h - 4, 26, px, 2.4, pz, -a + Math.PI * 0.5);
    parts.addBoxBase("emissiveWarm", 30, h * 0.65, 26.4, px, 6.0, pz, -a + Math.PI * 0.5);

    // Sculpted vertical limestone fin frame & sloped petal roof crown
    parts.addBoxBase("limestone", 36, 3.5, 28, px, h - 1.5, pz, -a + Math.PI * 0.5);
    for (const f of [-14, -7, 0, 7, 14]) {
      const cosR = Math.cos(-a + Math.PI * 0.5);
      const sinR = Math.sin(-a + Math.PI * 0.5);
      parts.addBoxBase("limestone", 1.4, h, 27.5, px + f * cosR, 2.4, pz - f * sinR, -a + Math.PI * 0.5);
    }

    // Inner podium terrace connecting petals around the pool
    parts.addBoxBase("warmStone", 38, 6.5, 16, Math.cos(a) * 52, 2.4, Math.sin(a) * 52, -a + Math.PI * 0.5);
  }

  return parts;
}

function buildEuropeCenter(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 130, 88, "warmStone");

  // Stepped exhibition plaza podium
  parts.addBoxBase("warmStone", 126, 3.0, 84, 0, 0, 0);

  // Iconic cantilevered diagonal exhibition wing on the east/south side (y = 3..34m)
  parts.addBoxBase("glassDark", 64, 24, 54, 24, 3.0, 10, 0.22);
  parts.addBoxBase("emissiveWarm", 58, 16, 54.4, 24, 6.5, 10, 0.22);
  // Dramatic overhanging folded roof deck over the podium
  const wingGeo = new THREE.BoxGeometry(78, 4.5, 62);
  parts.add("limestone", wingGeo, { x: 28, y: 29, z: 10, ry: 0.22, rz: 0.08 });

  // Angular folded-facet 192m main skyscraper on the west side
  const tx = -26;
  const tz = -6;
  // Lower faceted wedge
  parts.addCylBase("glass", 22, 26, 98, 6, tx, 3.0, tz, 0.18);
  // Upper shifted & folded faceted prism reaching 192m
  parts.addCylBase("glassDark", 16.5, 22.5, 86, 6, tx + 2.5, 98, tz - 1.5, 0.42);
  // Slanted folded crown cap
  const crownGeo = new THREE.CylinderGeometry(12, 16.5, 12, 6);
  parts.add("limestone", crownGeo, { x: tx + 2.5, y: 186, z: tz - 1.5, ry: 0.42, rz: -0.14 });

  // Crisp folded limestone structural edge ribs & night warm strips
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.18;
    parts.addBoxBase("limestone", 1.8, 178, 1.8, tx + Math.cos(a) * 20.5, 3.0, tz + Math.sin(a) * 20.5, -a);
  }
  parts.addBoxBase("emissiveWarm", 34, 6.0, 34, tx + 1.5, 142, tz - 1, 0.42);
  parts.addBoxBase("emissiveWarm", 28, 4.5, 28, tx + 2.5, 174, tz - 1.5, 0.42);

  return parts;
}

function buildGreenland468(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 74, 74, "warmStone");

  // Landscaped podium base & flanking cultural wings
  parts.addBoxBase("warmStone", 72, 4.5, 72, 0, 0, 0);
  parts.addBoxBase("glassDark", 58, 18, 56, 0, 4.5, 0);

  // Sculpted Mt. Gongga Ice-Crystal 468m supertall (stacked rotated tapered octagonal/diamond prisms)
  const tiers: Array<{ y0: number; h: number; rBot: number; rTop: number; rot: number; sides: number }> = [
    { y0: 4.5, h: 120, rBot: 27.5, rTop: 23.0, rot: 0, sides: 8 },
    { y0: 124.5, h: 115, rBot: 23.0, rTop: 18.2, rot: Math.PI / 8, sides: 8 },
    { y0: 239.5, h: 110, rBot: 18.2, rTop: 12.8, rot: 0, sides: 8 },
    { y0: 349.5, h: 82, rBot: 12.8, rTop: 7.4, rot: Math.PI / 8, sides: 8 }
  ];

  for (const t of tiers) {
    parts.addCylBase("glass", t.rTop, t.rBot, t.h, t.sides, 0, t.y0, 0, t.rot);
    // Faceted limestone crystalline exoskeleton ribs at tier corners
    for (let i = 0; i < t.sides; i++) {
      const a = t.rot + (i / t.sides) * Math.PI * 2;
      const rMid = (t.rBot + t.rTop) * 0.5;
      const tilt = Math.atan2(t.rBot - t.rTop, t.h);
      const ribGeo = new THREE.BoxGeometry(1.1, t.h + 2, 1.4);
      parts.add("limestone", ribGeo, {
        x: Math.cos(a) * rMid,
        y: t.y0 + t.h * 0.5,
        z: Math.sin(a) * rMid,
        ry: -a,
        rz: tilt
      });
    }
    // Diagonal ice-crystal diagrid rings at each tier transition
    const ringGeo = new THREE.CylinderGeometry(t.rTop + 0.5, t.rTop + 0.5, 2.2, t.sides);
    parts.add("limestone", ringGeo, { x: 0, y: t.y0 + t.h, z: 0, ry: t.rot });
  }

  // Asymmetric sharp alpine snow-peak crown reaching exact 468m!
  const peakGeo = new THREE.ConeGeometry(8.2, 36.5, 6);
  parts.add("glassDark", peakGeo, { x: 0, y: 431.5 + 18.25, z: 0, ry: 0.3 });
  // Subtle crystalline ice-blue & warm-gold crown beacon ribbons
  parts.addCylBase("emissiveCool", 7.8, 10.5, 22, 8, 0, 412, 0, Math.PI / 8);
  parts.addCylBase("emissiveWarm", 16.2, 16.5, 5.5, 8, 0, 260, 0);
  parts.addCylBase("emissiveWarm", 21.2, 21.5, 5.5, 8, 0, 145, 0);

  return parts;
}

function buildTianfuArtPark(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "rect", 185, 145, "warmStone");

  // Yinggui Lake waterfront terrace & water court
  parts.addBoxBase("waterPool", 180, 0.7, 140, 0, 0, 0);
  parts.addBoxBase("warmStone", 156, 2.4, 96, 0, 0.6, -8);

  // Two lakeside cultural pavilions (West: Chengdu Art Museum, East: Humanities Art Library)
  const pavilions = [
    { x: -38, z: -8, r: 38, h: 17 },
    { x: 42, z: -2, r: 30, h: 14 }
  ];

  for (const p of pavilions) {
    parts.addCylBase("glassDark", p.r * 0.78, p.r * 0.86, p.h, 32, p.x, 3.0, p.z);
    parts.addCylBase("emissiveWarm", p.r * 0.76, p.r * 0.76, p.h * 0.65, 32, p.x, 4.5, p.z);

    // Sweeping curved hibiscus-petal cantilevered roof shell reaching 26m peak on main pavilion
    const petalSegs = 36;
    const rings = 7;
    const positions: number[] = [];
    const maxR = p.r * 1.32;
    const peakLift = p.h === 17 ? 6.0 : 4.2;

    const evalPetalY = (ang: number, t: number): number => {
      const lobes = 5;
      const wave = 0.5 + 0.5 * Math.cos(ang * lobes + 0.4);
      const arch = Math.sin(t * Math.PI * 0.85) * (peakLift * 0.7);
      const tipCurl = Math.pow(t, 2.1) * wave * peakLift;
      return 3.0 + p.h + arch + tipCurl;
    };

    for (let r = 0; r < rings; r++) {
      const t0 = r / rings;
      const t1 = (r + 1) / rings;
      for (let s = 0; s < petalSegs; s++) {
        const a0 = (s / petalSegs) * Math.PI * 2;
        const a1 = ((s + 1) / petalSegs) * Math.PI * 2;

        const r0a = maxR * t0 * (0.86 + 0.14 * Math.cos(a0 * 5 + 0.4));
        const r0b = maxR * t0 * (0.86 + 0.14 * Math.cos(a1 * 5 + 0.4));
        const r1a = maxR * t1 * (0.86 + 0.14 * Math.cos(a0 * 5 + 0.4));
        const r1b = maxR * t1 * (0.86 + 0.14 * Math.cos(a1 * 5 + 0.4));

        const x00 = p.x + Math.cos(a0) * r0a;
        const z00 = p.z + Math.sin(a0) * r0a;
        const x01 = p.x + Math.cos(a1) * r0b;
        const z01 = p.z + Math.sin(a1) * r0b;
        const x10 = p.x + Math.cos(a0) * r1a;
        const z10 = p.z + Math.sin(a0) * r1a;
        const x11 = p.x + Math.cos(a1) * r1b;
        const z11 = p.z + Math.sin(a1) * r1b;

        const y00 = evalPetalY(a0, t0);
        const y01 = evalPetalY(a1, t0);
        const y10 = evalPetalY(a0, t1);
        const y11 = evalPetalY(a1, t1);

        positions.push(x00, y00, z00, x01, y01, z01, x10, y10, z10);
        positions.push(x01, y01, z01, x11, y11, z11, x10, y10, z10);
      }
    }

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    roofGeo.computeVertexNormals();
    parts.add("limestone", roofGeo, undefined, true);
  }

  // Waterfront pedestrian promenade boardwalk
  parts.addBoxBase("timber", 120, 1.0, 12, 0, 2.5, 42);

  return parts;
}

export const TIANFU_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "twin-towers": buildTwinTowers,
  "jiaozi-ring": buildJiaoziRing,
  "global-center": buildGlobalCenter,
  "tianfu-ifc": buildTianfuIfc,
  "europe-center": buildEuropeCenter,
  "greenland-468": buildGreenland468,
  "tianfu-art-park": buildTianfuArtPark
};

