/**
 * CircuitLoft — Phase 35 Universal Left-Half / Right-Half 3D Rotary Knob Ergonomics
 *
 * Projects any 3D knob/dial pivot center into camera NDC space so hovering or short-clicking
 * the LEFT half steps CCW (-1 atomic unit) and the RIGHT half steps CW (+1 atomic unit)
 * accurately from ANY 3D orbit angle!
 */

import * as THREE from 'three';

export type KnobSide = 1 | -1;

const _scratchWorldPos = new THREE.Vector3();

/**
 * Classify whether the pointer (in NDC X `[-1, +1]`) sits on the right (`+1`, CW) or left (`-1`, CCW)
 * half of a 3D rotary knob/dial relative to the active camera projection.
 */
export function classifyKnobSide(
  pivotOrObject: THREE.Object3D,
  pointerNdcX: number,
  camera: THREE.Camera
): KnobSide {
  pivotOrObject.updateWorldMatrix(true, false);
  pivotOrObject.getWorldPosition(_scratchWorldPos);
  _scratchWorldPos.project(camera);
  return pointerNdcX >= _scratchWorldPos.x ? 1 : -1;
}

/** Format crisp bilingual directional click-step + drag/wheel hover hints for any 3D rotary knob */
export function formatKnobSideHint(
  side: KnobSide,
  leftStepEn: string,
  rightStepEn: string,
  leftStepFa?: string,
  rightStepFa?: string,
  extraEn?: string,
  extraFa?: string
): { hintEn: string; hintFa: string } {
  const lFa = leftStepFa ?? leftStepEn;
  const rFa = rightStepFa ?? rightStepEn;
  const tailEn = extraEn ? ` • Drag/Wheel • ${extraEn}` : ' • Drag / Wheel';
  const tailFa = extraFa ? ` • درگ/اسکرول • ${extraFa}` : ' • درگ / اسکرول';

  if (side < 0) {
    return {
      hintEn: `◀ ${leftStepEn}${tailEn}`,
      hintFa: `◀ ${lFa}${tailFa}`,
    };
  }
  return {
    hintEn: `${rightStepEn} ▶${tailEn}`,
    hintFa: `${rFa} ▶${tailFa}`,
  };
}

/** Format an AC frequency across 10 Hz – 10.00 MHz cleanly with unit */
export function formatAcFrequency(hz: number): { valueStr: string; unit: 'Hz' | 'kHz' | 'MHz' } {
  if (!Number.isFinite(hz) || hz <= 0) return { valueStr: '0.0', unit: 'Hz' };
  if (hz >= 1_000_000) {
    const mhz = hz / 1_000_000;
    return { valueStr: mhz >= 10 ? mhz.toFixed(2) : mhz.toFixed(3).replace(/0$/, ''), unit: 'MHz' };
  }
  if (hz >= 1_000) {
    const khz = hz / 1_000;
    return {
      valueStr: khz >= 100 ? khz.toFixed(1) : khz >= 10 ? khz.toFixed(2) : khz.toFixed(3).replace(/0$/, ''),
      unit: 'kHz',
    };
  }
  return { valueStr: hz >= 100 ? hz.toFixed(1) : hz.toFixed(1), unit: 'Hz' };
}

/** Describe the exact next atomic frequency delta (matches store `stepAcFreqValue` 1:1) */
export function describeAcFreqAtomicStep(currentHz: number, side: KnobSide, fineMode: boolean): string {
  const clamped = Math.max(10, Math.min(10_000_000, currentHz));
  const exp = Math.floor(Math.log10(Math.max(10, clamped)));
  let decadeBase = Math.pow(10, Math.min(6, Math.max(1, exp)));
  if (side < 0 && clamped <= decadeBase + 1e-9 && decadeBase > 10) {
    decadeBase /= 10;
  }
  const stepHz = fineMode ? decadeBase / 100 : decadeBase / 10;
  const sign = side > 0 ? '+' : '−';
  if (stepHz >= 1_000_000) return `${sign}${(stepHz / 1_000_000).toFixed(stepHz % 1e6 === 0 ? 0 : 1)} MHz`;
  if (stepHz >= 1_000) return `${sign}${(stepHz / 1_000).toFixed(stepHz % 1e3 === 0 ? 0 : 1)} kHz`;
  return `${sign}${stepHz >= 1 ? Math.round(stepHz) : stepHz.toFixed(1)} Hz`;
}
