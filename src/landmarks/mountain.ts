import * as THREE from "three";
import type { LandmarkManifest } from "../types";
import { PartCollector, addBambooCluster } from "./materials";

function buildPandaBase(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 52, 52, "warmStone");

  // Mountain-crest stone plinth nestled in bamboo groves
  parts.addCylBase("warmStone", 23, 25, 3.0, 32, 0, 0, 0);
  parts.addCylBase("limestone", 18, 20, 2.2, 32, 0, 3.0, 0);

  // Tapered bamboo-shoot profile function (radius along y = 5..64m)
  const evalShootRadius = (t: number): number => {
    // Swells slightly near base, then tapers gracefully like a spring bamboo shoot
    return 14.5 * Math.pow(1 - t * 0.84, 0.78) + Math.sin(t * Math.PI) * 1.4;
  };

  // Sculpted translucent inner bamboo-shoot shaft (LatheGeometry)
  const shootProfile: THREE.Vector2[] = [];
  const profileSteps = 16;
  for (let i = 0; i <= profileSteps; i++) {
    const t = i / profileSteps;
    const y = 5.2 + t * 57.5;
    shootProfile.push(new THREE.Vector2(evalShootRadius(t) * 0.62, y));
  }
  const coreGeo = new THREE.LatheGeometry(shootProfile, 24);
  parts.add("glass", coreGeo, undefined, true);

  // Warm illuminated interior spiral core at night
  const glowProfile: THREE.Vector2[] = shootProfile.map(
    (p) => new THREE.Vector2(Math.max(1.2, p.x * 0.84), p.y)
  );
  parts.add("emissiveWarm", new THREE.LatheGeometry(glowProfile, 20), undefined, true);

  // Crisscrossing helical bamboo-steel lattice ribs (10 left-handed + 10 right-handed helices!)
  const ribPairs = 10;
  for (let i = 0; i < ribPairs; i++) {
    const baseAngle = (i / ribPairs) * Math.PI * 2;
    for (const dir of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const steps = 20;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const y = 5.2 + t * 58.0;
        const r = evalShootRadius(t);
        const a = baseAngle + dir * t * Math.PI * 1.15;
        pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const ribGeo = new THREE.TubeGeometry(curve, 24, 0.44, 6, false);
      parts.add(dir > 0 ? "brass" : "limestone", ribGeo);
    }
  }

  // 9 stacked cantilevered petal/ring observation decks tapering upward (y = 11m..58m)
  for (let deck = 0; deck < 9; deck++) {
    const t = (deck + 1) / 10;
    const y = 5.2 + t * 57.5;
    const rOuter = evalShootRadius(t) + 2.8 - deck * 0.14;
    const rInner = rOuter * 0.66;

    // Sculpted 9-lobed bamboo-leaf observation deck ring
    parts.addCylBase("limestone", rOuter, rOuter * 0.94, 0.9, 18, 0, y, 0, deck * 0.35);
    parts.addCylBase("emissiveWarm", rOuter * 0.96, rOuter * 0.96, 0.35, 18, 0, y - 0.3, 0, deck * 0.35);
    parts.addCylBase("bambooGreen", rInner + 0.5, rInner + 0.5, 0.6, 18, 0, y + 0.9, 0);
  }

  // Crown bud observation platform & slender spire reaching exact 69.8m!
  parts.addCylBase("brass", 3.2, 4.8, 2.2, 16, 0, 62.5, 0);
  parts.addCylBase("metal", 0.35, 1.4, 5.1, 12, 0, 64.7, 0);

  // Lush giant-panda habitat bamboo clusters framing the base
  addBambooCluster(parts, -19, 3.0, 12, 6, 9.5, 5, 1);
  addBambooCluster(parts, 19, 3.0, -12, 6, 9.5, 5, 2);
  addBambooCluster(parts, -16, 3.0, -16, 5, 8.8, 4.5, 3);

  return parts;
}

function buildLongquanRidge(landmark: LandmarkManifest): PartCollector {
  const parts = new PartCollector();
  parts.addFoundationSkirt(landmark, "circle", 68, 68, "warmStone");

  // Terraced Longquanshan ridge stone pedestal & amphitheater steps
  parts.addCylBase("warmStone", 31, 34, 3.2, 36, 0, 0, 0);
  parts.addCylBase("limestone", 24, 27, 2.8, 36, 0, 3.2, 0);
  parts.addCylBase("bambooGreen", 20, 22, 1.8, 32, 0, 6.0, 0);

  // Spiraling cantilevered sky-walkway ascending toward the west-facing city overlook
  const spiralPts: THREE.Vector3[] = [];
  const segs = 40;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = Math.PI * 0.25 + t * Math.PI * 1.85;
    const rad = 22 - t * 2.5;
    const y = 6.0 + t * 11.5;
    spiralPts.push(new THREE.Vector3(Math.cos(angle) * rad, y, Math.sin(angle) * rad));
  }
  const rampCurve = new THREE.CatmullRomCurve3(spiralPts);
  const rampGeo = new THREE.TubeGeometry(rampCurve, 48, 2.2, 8, false);
  rampGeo.scale(1, 0.45, 1);
  rampGeo.translate(0, 11.75 * 0.55, 0);
  parts.add("timber", rampGeo);

  // Sculptural Y-columns supporting the cantilevered circular sky-eye deck
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.addCylBase("metal", 0.65, 0.9, 12.2, 8, Math.cos(a) * 19, 6.0, Math.sin(a) * 19);
  }

  // Iconic "Eye of the City" (城市之眼) circular ring roof canopy with open central sky oculus (height = 24m)
  const deckY = 17.2;
  const ringProfile: THREE.Vector2[] = [
    new THREE.Vector2(10.5, deckY + 3.2),
    new THREE.Vector2(18.0, deckY + 6.8),
    new THREE.Vector2(27.5, deckY + 4.4),
    new THREE.Vector2(28.5, deckY + 2.2),
    new THREE.Vector2(16.0, deckY + 0.6),
    new THREE.Vector2(10.2, deckY + 1.4)
  ];
  const canopyGeo = new THREE.LatheGeometry(ringProfile, 44);
  parts.add("limestone", canopyGeo, { x: -4, y: 0, z: 0 }, true);

  // Warm brass inner oculus rim & amber night handrail ring
  const oculusBrass = new THREE.TorusGeometry(10.6, 0.75, 10, 36);
  oculusBrass.rotateX(Math.PI / 2);
  parts.add("brass", oculusBrass, { x: -4, y: deckY + 2.5, z: 0 });

  const nightRim = new THREE.TorusGeometry(26.5, 0.65, 8, 44);
  nightRim.rotateX(Math.PI / 2);
  parts.add("emissiveWarm", nightRim, { x: -4, y: deckY + 2.2, z: 0 });

  // Glazed mountain-ridge observation lounge nestled beneath the west cantilever
  parts.addCylBase("glassDark", 13.5, 14.5, 7.5, 28, -4, 9.8, 0);
  parts.addCylBase("emissiveWarm", 13.2, 13.2, 4.2, 28, -4, 11.2, 0);

  return parts;
}

export const MOUNTAIN_BUILDERS: Record<string, (landmark: LandmarkManifest) => PartCollector> = {
  "panda-base": buildPandaBase,
  "longquan-ridge": buildLongquanRidge
};

