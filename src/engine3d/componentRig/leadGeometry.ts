/**
 * CircuitLoft — Dynamic 2-Click Axial & Radial Component Lead Geometry Builder
 *
 * Generates glossy tinned-copper bent leads stretching smoothly from component end-caps
 * straight down into breadboard socket holes to y = -3.5 mm below topSurfaceY.
 */

import * as THREE from 'three';
import type { CatalogDevice } from '../../core/catalog';
import type { AssetManifestEntry } from '../../core/contracts';

export const LEAD_PLUNGE_DEPTH_M = 0.0035; // -3.5 mm below breadboard topSurfaceY

export interface TwoPinLeadSpec {
  axial: boolean;
  flipPolarity180: boolean;
  leadRadius: number;
  seatY: number;
  exit1: [number, number, number];
  exit2: [number, number, number];
  leadNodeNames: Set<string>;
}

export function isAxialComponent(
  device: CatalogDevice,
  manifestEntry?: AssetManifestEntry | null
): boolean {
  if (
    device.physicalPreviewId === 'resistor-axial' ||
    device.physicalPreviewId === 'inductor-axial' ||
    device.physicalPreviewId === 'diode-do41' ||
    device.physicalPreviewId === 'diode-diac' ||
    device.physicalPreviewId === 'switch-reed' ||
    device.physicalPreviewId === 'fuse-glass' ||
    device.id === 'res-custom-blank' ||
    device.id === 'diode-custom-blank'
  ) {
    return true;
  }
  if (
    manifestEntry?.recommendedSeatHeightY !== undefined &&
    manifestEntry.recommendedSeatHeightY > 0 &&
    manifestEntry.pins &&
    manifestEntry.pins.length >= 2 &&
    manifestEntry.pins[0].leadExitPos &&
    Math.abs(manifestEntry.pins[0].leadExitPos[1]) < 0.0005
  ) {
    return true;
  }
  return false;
}

/** Determine exact lead exit coordinates & body seat Y from asset-manifest.json */
export function getTwoPinLeadSpec(
  device: CatalogDevice,
  manifestEntry: AssetManifestEntry | null
): TwoPinLeadSpec {
  const axial = isAxialComponent(device, manifestEntry);
  // Polarized radial caps (electrolytic, Low-ESR, tantalum, supercap) & led_5mm have '-' on -X and '+' on +X in GLB,
  // while catalog Pin 0 is '+' (Hole 1, -halfDist) and Pin 1 is '-' (Hole 2, +halfDist).
  const flipPolarity180 =
    device.physicalPreviewId === 'cap-electrolytic' ||
    device.physicalPreviewId === 'led-5mm' ||
    device.id === 'cap-family-low-esr-smps' ||
    device.id === 'cap-family-tantalum-16v' ||
    device.id === 'cap-family-supercap-5v5';
  const leadRadius = manifestEntry?.leadRadius ?? (axial ? 0.000285 : 0.00032);

  // Default body seat Y relative to breadboard topSurfaceY
  let seatY = manifestEntry?.recommendedSeatHeightY ?? 0;
  if (
    (device.physicalPreviewId === 'resistor-axial' || device.physicalPreviewId === 'diode-do41') &&
    seatY === 0
  ) {
    seatY = 0.002;
  } else if (device.physicalPreviewId === 'fuse-glass' && seatY === 0) {
    seatY = 0.0024;
  }

  let exit1: [number, number, number];
  let exit2: [number, number, number];

  if (
    manifestEntry?.pins &&
    manifestEntry.pins.length >= 2 &&
    manifestEntry.pins[0].leadExitPos &&
    manifestEntry.pins[1].leadExitPos
  ) {
    const pA = manifestEntry.pins[0].leadExitPos;
    const pB = manifestEntry.pins[1].leadExitPos;
    exit1 = [-Math.abs(pA[0]), pA[1] + seatY, pA[2]];
    exit2 = [Math.abs(pB[0]), pB[1] + seatY, pB[2]];
  } else if (device.physicalPreviewId === 'resistor-axial') {
    exit1 = [-0.00335, seatY, 0];
    exit2 = [0.00335, seatY, 0];
  } else if (device.physicalPreviewId === 'diode-do41' || device.physicalPreviewId === 'diode-diac') {
    exit1 = [-0.0025, seatY, 0];
    exit2 = [0.0025, seatY, 0];
  } else if (device.physicalPreviewId === 'switch-reed') {
    exit1 = [-0.0058, seatY || 0.0022, 0];
    exit2 = [0.0058, seatY || 0.0022, 0];
  } else if (device.physicalPreviewId === 'fuse-glass') {
    exit1 = [-0.00485, seatY, 0];
    exit2 = [0.00485, seatY, 0];
  } else if (device.physicalPreviewId === 'led-5mm') {
    exit1 = [-0.00127, 0.0038, 0];
    exit2 = [0.00127, 0.0038, 0];
  } else if (device.physicalPreviewId === 'inductor-axial') {
    exit1 = [-0.0042, 0.0044, 0];
    exit2 = [0.0042, 0.0044, 0];
  } else if (device.physicalPreviewId === 'cap-film-box') {
    exit1 = [-0.00508, 0.0042, 0];
    exit2 = [0.00508, 0.0042, 0];
  } else if (device.physicalPreviewId === 'inductor-toroid') {
    exit1 = [-0.00381, 0.004, 0];
    exit2 = [0.00381, 0.004, 0];
  } else {
    exit1 = [-0.00254, 0.0044, 0];
    exit2 = [0.00254, 0.0044, 0];
  }

  return {
    axial,
    flipPolarity180,
    leadRadius,
    seatY,
    exit1,
    exit2,
    leadNodeNames: new Set(
      manifestEntry?.leadNodeNames?.length
        ? manifestEntry.leadNodeNames
        : device.assetContract.leadNodes
    ),
  };
}

/**
 * Build a smooth bent chrome/tinned-copper lead geometry in rig-local space
 * (rig origin = midpoint of Hole 1 & Hole 2 on topSurfaceY, +X points from Hole 1 toward Hole 2).
 */
export function buildBentLeadGeometry(
  exitLocal: [number, number, number],
  targetHoleX: number,
  axial: boolean,
  leadRadius: number,
  extraSeatLiftY: number
): THREE.TubeGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const ex = exitLocal[0];
  const ey = exitLocal[1] + extraSeatLiftY;
  const ez = exitLocal[2];
  const sign = targetHoleX >= 0 ? 1 : -1;
  const plungeBottom = -LEAD_PLUNGE_DEPTH_M;

  if (axial) {
    const absExit = Math.abs(ex);
    const absHole = Math.abs(targetHoleX);

    if (absHole >= absExit + 0.00075) {
      // Classic clean horizontal exit -> smooth 90-degree filleted bend -> vertical plunge!
      const bendR = Math.min(0.00095, (absHole - absExit) * 0.72, ey * 0.65);
      const pExit = new THREE.Vector3(ex, ey, ez);
      const pBeforeBend = new THREE.Vector3(sign * (absHole - bendR), ey, 0);
      const pCorner = new THREE.Vector3(targetHoleX, ey, 0);
      const pAfterBend = new THREE.Vector3(targetHoleX, ey - bendR, 0);
      const pBottom = new THREE.Vector3(targetHoleX, plungeBottom, 0);

      if (pExit.distanceTo(pBeforeBend) > 1e-5) {
        path.add(new THREE.LineCurve3(pExit, pBeforeBend));
      }
      path.add(new THREE.QuadraticBezierCurve3(pBeforeBend, pCorner, pAfterBend));
      path.add(new THREE.LineCurve3(pAfterBend, pBottom));
    } else {
      // Tight span (e.g. 2-hole resistor): exit slightly outward, curve smoothly underneath body into hole
      const stubX = ex + sign * 0.00065;
      const pExit = new THREE.Vector3(ex, ey, ez);
      const pOut = new THREE.Vector3(stubX, ey, 0);
      const pCtrl1 = new THREE.Vector3(stubX + sign * 0.0004, ey - 0.0014, 0);
      const pCtrl2 = new THREE.Vector3(targetHoleX, 0.0012, 0);
      const pEntry = new THREE.Vector3(targetHoleX, 0.0003, 0);
      const pBottom = new THREE.Vector3(targetHoleX, plungeBottom, 0);

      path.add(new THREE.LineCurve3(pExit, pOut));
      path.add(new THREE.CubicBezierCurve3(pOut, pCtrl1, pCtrl2, pEntry));
      path.add(new THREE.LineCurve3(pEntry, pBottom));
    }
  } else {
    // Radial component (5mm LED, NTC/LDR sensor, electrolytic, ceramic disc, film box, drum, toroid):
    // Compact, precision breadboard lead-forming!
    // - Straight plunge when hole aligns directly with body exit (< 0.25 mm)
    // - Tight smooth S-bend on short 1–2 hole spans (<= 1.45 mm horizontal offset)
    // - Crisp low-profile shoulder bend (vertical drop -> horizontal run -> vertical plunge) on wider
    //   stretched spans so radial legs NEVER flare into unruly wide diagonal spider-tents!
    const pExit = new THREE.Vector3(ex, ey, ez);
    const dxHole = targetHoleX - ex;
    const absDx = Math.abs(dxHole);
    const dir = dxHole >= 0 ? 1 : -1;
    const entryY = 0.0007;

    if (absDx < 0.00025) {
      path.add(new THREE.LineCurve3(pExit, new THREE.Vector3(targetHoleX, plungeBottom, 0)));
    } else if (absDx <= 0.00145) {
      const midY = (ey + entryY) * 0.5;
      const pEntry = new THREE.Vector3(targetHoleX, entryY, 0);
      const pCtrl1 = new THREE.Vector3(ex, midY + (ey - entryY) * 0.2, ez * 0.45);
      const pCtrl2 = new THREE.Vector3(targetHoleX, midY - (ey - entryY) * 0.2, 0);
      path.add(new THREE.CubicBezierCurve3(pExit, pCtrl1, pCtrl2, pEntry));
      path.add(new THREE.LineCurve3(pEntry, new THREE.Vector3(targetHoleX, plungeBottom, 0)));
    } else {
      const shoulderY = THREE.MathUtils.clamp(ey * 0.52, 0.00145, Math.min(0.00235, ey - 0.00085));
      const r1 = Math.min(0.00075, (ey - shoulderY) * 0.72, absDx * 0.34);
      const r2 = Math.min(0.0008, (shoulderY - entryY) * 0.75, absDx * 0.34);

      const pDropEnd = new THREE.Vector3(ex, shoulderY + r1, ez * 0.75);
      const pCorner1 = new THREE.Vector3(ex, shoulderY, ez * 0.35);
      const pRunStart = new THREE.Vector3(ex + dir * r1, shoulderY, 0);
      const pRunEnd = new THREE.Vector3(targetHoleX - dir * r2, shoulderY, 0);
      const pCorner2 = new THREE.Vector3(targetHoleX, shoulderY, 0);
      const pPlungeStart = new THREE.Vector3(targetHoleX, shoulderY - r2, 0);
      const pBottom = new THREE.Vector3(targetHoleX, plungeBottom, 0);

      if (pExit.distanceTo(pDropEnd) > 1e-5) {
        path.add(new THREE.LineCurve3(pExit, pDropEnd));
      }
      path.add(new THREE.QuadraticBezierCurve3(pDropEnd, pCorner1, pRunStart));
      if (pRunStart.distanceTo(pRunEnd) > 1e-5) {
        path.add(new THREE.LineCurve3(pRunStart, pRunEnd));
      }
      path.add(new THREE.QuadraticBezierCurve3(pRunEnd, pCorner2, pPlungeStart));
      path.add(new THREE.LineCurve3(pPlungeStart, pBottom));
    }
  }

  return new THREE.TubeGeometry(path, 16, leadRadius, 6, false);
}
