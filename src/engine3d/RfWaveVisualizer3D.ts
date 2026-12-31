/**
 * CircuitLoft — CST-Grade GPU 3D Electromagnetic / RF Wave Camera Visualizer (RfWaveVisualizer3D)
 *
 * Scientific real-time EM / E / H field visualization layered cleanly over the 3D workbench:
 * - Click-to-Radiate Target Isolation (default `scope: 'selected'`):
 *   * Clicking any component illuminates ONLY that component's 3D radiation pattern & waves
 *   * Energized unselected emitters display a subtle pulsing beacon ring signaling clickability
 *   * Optional `scope: 'all'` renders full multi-emitter coherent wave superposition & interference
 * - Part A: 1-draw-call GPU GLSL Wavefront & Interference Floor Slice (with subtle polar range rings)
 * - Part B: CST Studio Suite / HFSS–style Volumetric 3D Radiation Patterns (Custom GLSL Gain Colormap +
 *   anti-aliased Lat-Lon spherical coordinate grid + Fresnel translucent core):
 *   * Half-Wave Dipole / Monopole (`|cos((π/2) cos θ) / sin θ|`)
 *   * Microstrip Patch (`cos^1.65(θ)` main beam + physical `-15 dB` rear back-lobe)
 *   * Magnetic Dipole Shell (`0.5 * sqrt(1 + 3 cos²θ)`) for coils, baluns, relays & AM loopsticks
 * - Part C: GPU Vertex-Animated Orthogonal 3D Transverse EM Wave Ribbons (`E ⊥ H ⊥ k` on 4 radial rays)
 * - Part D: Analytical 3D Dipole Magnetic Flux Streamlines (`r(θ) = R₀ sin²θ`, 6 meridians × 2 shells)
 *   with animated directional flow pulses + Holographic Polar Azimuth Compass Ring
 * - Part E: Curved TX → RX Friis Wireless Coupling Beams + VSWR Standing-Wave Mismatch Halo
 * - 100% raycast-transparent (`raycast = NOOP`) & strictly zero-cost idle when OFF or static-DC settled!
 */

import * as THREE from 'three';
import type {
  EmCouplingLinkTelemetry,
  EmEmitterKind,
  EmFieldEmitterTelemetry,
  RfWaveChannel,
  RfWaveScope,
} from '../core/contracts';

export interface RfWaveTargetOptions {
  scope?: RfWaveScope;
  selectedComponentId?: string | null;
}

const MAX_EMITTERS = 8;
const MAX_BEACONS = 8;
const MAX_LINKS = 6;
const LINK_ARC_SEGMENTS = 24;
const E_RING_COUNT = 3;
const WAVE_RAY_COUNT = 4;
const H_MERIDIAN_COUNT = 6;
const LINK_PULSE_COUNT = 3;

const NOOP_RAYCAST = (): void => {};
const UP_VEC = new THREE.Vector3(0, 1, 0);

// ==================== PART A: FLOOR WAVEFRONT & INTERFERENCE SLICE SHADER ====================

const SLICE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SLICE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  #define MAX_EMITTERS 8

  uniform vec4 uPos[MAX_EMITTERS];   // xyz = emitter world pos (m), w = eStrength01
  uniform vec4 uAxis[MAX_EMITTERS];  // xyz = unit axisDir, w = patternType (0=mono, 1=dipole, 2=patch, 3=near-coil)
  uniform vec4 uMeta[MAX_EMITTERS];  // x = waveNumber k, y = isOscillating (0/1), z = vswr, w = hStrength01
  uniform float uTime;
  uniform int uChannel;              // 0 = em, 1 = e, 2 = h
  uniform int uCount;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  vec3 eFieldColor(float level) {
    vec3 cDeep = vec3(0.060, 0.360, 0.820);
    vec3 cCyan = vec3(0.024, 0.780, 0.900);
    vec3 cGold = vec3(0.990, 0.830, 0.140);
    if (level < 0.45) {
      return mix(cDeep, cCyan, level / 0.45);
    }
    return mix(cCyan, cGold, clamp((level - 0.45) / 0.55, 0.0, 1.0));
  }

  vec3 hFieldColor(float level) {
    vec3 cViolet  = vec3(0.490, 0.180, 0.910);
    vec3 cMagenta = vec3(0.920, 0.440, 0.980);
    vec3 cAmber   = vec3(0.990, 0.580, 0.240);
    if (level < 0.52) {
      return mix(cViolet, cMagenta, level / 0.52);
    }
    return mix(cMagenta, cAmber, clamp((level - 0.52) / 0.48, 0.0, 1.0));
  }

  void main() {
    if (uCount <= 0) discard;

    vec2 pUv = (vUv - 0.5) * 2.0;
    float edgeR = length(pUv);
    float vignette = smoothstep(1.0, 0.56, edgeR);
    if (vignette <= 0.001) discard;

    float eRe = 0.0;
    float eIm = 0.0;
    float hRe = 0.0;
    float hIm = 0.0;
    float hStaticAura = 0.0;
    float vswrGlow = 0.0;
    float rangeRingGlow = 0.0;

    for (int i = 0; i < MAX_EMITTERS; i++) {
      if (i >= uCount) break;

      vec3 srcPos = uPos[i].xyz;
      float eStr = uPos[i].w;
      vec3 axisDir = normalize(uAxis[i].xyz + vec3(0.0, 0.00001, 0.0));
      float patType = uAxis[i].w;
      float k = uMeta[i].x;
      float isOsc = uMeta[i].y;
      float vswr = uMeta[i].z;
      float hStr = uMeta[i].w;

      vec3 delta = vWorldPos - srcPos;
      float r = length(delta) + 0.0035;
      float rHoriz = length(delta.xz);
      vec3 rHat = delta / r;

      float cosA = clamp(dot(rHat, axisDir), -1.0, 1.0);
      float sinA = sqrt(max(0.0, 1.0 - cosA * cosA));

      float gain = 1.0;
      float decay = 1.0;

      if (patType < 0.5) {
        // 0: Omni Monopole / Rubber Duck
        gain = mix(0.18, 1.0, sinA);
        decay = 0.050 / (r + 0.028);
      } else if (patType < 1.5) {
        // 1: Half-Wave Dipole Figure-8
        gain = sinA * sinA;
        decay = 0.055 / (r + 0.026);
      } else if (patType < 2.5) {
        // 2: Directional Microstrip Patch
        float fwd = max(0.0, cosA);
        gain = pow(fwd, 2.0) * 1.48 + 0.04;
        decay = 0.060 / (r + 0.028);
      } else {
        // 3: Near-Field Magnetic Dipole (Coil / Balun / Loopstick / NFC)
        gain = 0.52 * sqrt(1.0 + 3.0 * cosA * cosA);
        float rn = r / 0.050;
        decay = 1.0 / (1.0 + rn * rn * rn);
      }

      float farFade = smoothstep(0.46, 0.08, r);
      float spatial = gain * decay * farFade;

      // Subtle laboratory polar calibration rings at 6cm & 12cm around inspected emitter
      float ring6 = smoothstep(0.0014, 0.0, abs(rHoriz - 0.06));
      float ring12 = smoothstep(0.0014, 0.0, abs(rHoriz - 0.12));
      rangeRingGlow += (ring6 * 0.18 + ring12 * 0.11) * max(eStr, hStr);

      float omega = 3.8 + clamp((k - 80.0) * 0.012, 0.0, 2.6);
      float phase = k * r - uTime * omega;

      if (isOsc > 0.5 && eStr > 0.001) {
        float ampE = eStr * spatial;
        eRe += ampE * cos(phase);
        eIm += ampE * sin(phase);

        if (vswr > 2.5) {
          float refl = clamp((vswr - 2.5) / 5.5, 0.0, 1.0);
          float standing = abs(sin(k * r * 1.35)) * (0.58 + 0.42 * cos(uTime * 5.2));
          vswrGlow += refl * eStr * exp(-r * 28.0) * standing;
        }
      }

      if (hStr > 0.001) {
        float ampH = hStr * spatial;
        if (isOsc < 0.5) {
          float staticContour = 0.80 + 0.20 * cos(r * 135.0);
          hStaticAura += ampH * staticContour * 1.15;
        } else {
          float phaseH = phase - 1.5707963;
          hRe += ampH * cos(phaseH);
          hIm += ampH * sin(phaseH);
        }
      }
    }

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (uChannel == 0 || uChannel == 1) {
      float eMag = length(vec2(eRe, eIm));
      float eCrest = 0.5 + 0.5 * (eRe / (eMag + 0.02));
      float eSharp = pow(clamp(eCrest, 0.0, 1.0), 2.8);
      float eLevel = clamp(eMag * 0.90, 0.0, 1.0);
      float eIntensity = eLevel * (0.18 + 0.92 * eSharp);
      float eWeight = (uChannel == 0) ? 0.72 : 0.90;

      col += eFieldColor(clamp(eLevel * 0.65 + eSharp * 0.45, 0.0, 1.0)) * eIntensity * eWeight;
      alpha += eIntensity * 0.44 * eWeight;

      if (vswrGlow > 0.002) {
        vec3 vswrCol = vec3(0.984, 0.443, 0.522);
        float vAmt = clamp(vswrGlow * 1.1, 0.0, 0.82);
        col += vswrCol * vAmt;
        alpha += vAmt * 0.42;
      }
    }

    if (uChannel == 0 || uChannel == 2) {
      float hMag = length(vec2(hRe, hIm));
      float hCrest = 0.5 + 0.5 * (hRe / (hMag + 0.02));
      float hSharp = pow(clamp(hCrest, 0.0, 1.0), 2.5);
      float hOscLevel = clamp(hMag * 0.92, 0.0, 1.0);
      float hOscIntensity = hOscLevel * (0.18 + 0.86 * hSharp);

      float hDcLevel = clamp(hStaticAura * 1.02, 0.0, 1.0);
      float hTotalLevel = clamp(hOscLevel + hDcLevel, 0.0, 1.0);
      float hIntensity = hOscIntensity + hDcLevel * 0.80;
      float hWeight = (uChannel == 0) ? 0.64 : 0.92;

      col += hFieldColor(clamp(hTotalLevel * 0.72 + hSharp * 0.30, 0.0, 1.0)) * hIntensity * hWeight;
      alpha += hIntensity * 0.42 * hWeight;
    }

    if (rangeRingGlow > 0.003) {
      vec3 ringCol = (uChannel == 2) ? vec3(0.84, 0.48, 0.98) : vec3(0.28, 0.78, 0.98);
      col += ringCol * rangeRingGlow;
      alpha += rangeRingGlow * 0.45;
    }

    if (alpha < 0.004) discard;

    col *= vignette;
    alpha = clamp(alpha * vignette, 0.0, 0.76);
    gl_FragColor = vec4(col, alpha);
  }
`;

// ==================== PART B: CST / HFSS 3D FAR-FIELD RADIATION LOBE SHADER ====================

const LOBE_VERTEX_SHADER = /* glsl */ `
  attribute float aGain;
  varying float vGain;
  varying vec2 vSphUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vGain = aGain;
    vSphUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const LOBE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uStrength;
  uniform float uIsOsc;
  uniform int uPalette; // 0 = CST Jet (EM / E), 1 = Magnetic Violet-Magenta-Amber (H)

  varying float vGain;
  varying vec2 vSphUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  // Authentic CST Microwave Studio / ANSYS HFSS scientific Farfield Directivity colormap
  vec3 cstJetColor(float g) {
    float x = clamp(g, 0.0, 1.0);
    vec3 c0 = vec3(0.08, 0.24, 0.72); // deep blue (null)
    vec3 c1 = vec3(0.04, 0.74, 0.92); // cyan
    vec3 c2 = vec3(0.10, 0.86, 0.48); // emerald
    vec3 c3 = vec3(0.98, 0.84, 0.12); // solar yellow
    vec3 c4 = vec3(0.98, 0.28, 0.16); // fiery peak red-orange
    if (x < 0.28) return mix(c0, c1, x / 0.28);
    if (x < 0.54) return mix(c1, c2, (x - 0.28) / 0.26);
    if (x < 0.78) return mix(c2, c3, (x - 0.54) / 0.24);
    return mix(c3, c4, (x - 0.78) / 0.22);
  }

  vec3 magneticFieldColor(float g) {
    float x = clamp(g, 0.0, 1.0);
    vec3 c0 = vec3(0.24, 0.08, 0.54);
    vec3 c1 = vec3(0.56, 0.22, 0.96);
    vec3 c2 = vec3(0.92, 0.42, 0.98);
    vec3 c3 = vec3(0.99, 0.62, 0.22);
    if (x < 0.35) return mix(c0, c1, x / 0.35);
    if (x < 0.72) return mix(c1, c2, (x - 0.35) / 0.37);
    return mix(c2, c3, (x - 0.72) / 0.28);
  }

  void main() {
    float g = clamp(vGain, 0.0, 1.0);
    vec3 baseCol = (uPalette == 1) ? magneticFieldColor(g) : cstJetColor(g);

    // Crisp Fresnel rim glow keeps inner core translucent so the real 3D antenna shines clearly inside!
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.15);

    // Anti-aliased CST spherical coordinate mesh (16 meridians x 12 elevation parallels)
    float phiCoord = vSphUv.x * 16.0;
    float thetaCoord = vSphUv.y * 12.0;
    float dPhi = abs(fract(phiCoord - 0.5) - 0.5) / max(0.0005, fwidth(phiCoord));
    float dTheta = abs(fract(thetaCoord - 0.5) - 0.5) / max(0.0005, fwidth(thetaCoord));
    float gridLine = 1.0 - min(min(dPhi, dTheta), 1.0);
    gridLine = smoothstep(0.15, 0.95, gridLine);

    // Subtle animated harmonic radiation ripple gliding smoothly across lobe when AC/RF oscillating
    float waveBand = 0.0;
    if (uIsOsc > 0.5) {
      float ripple = 0.5 + 0.5 * sin(g * 14.0 - uTime * 4.4);
      waveBand = pow(ripple, 3.0) * 0.24;
    }

    vec3 gridCol = mix(baseCol * 1.45, vec3(1.0), 0.38);
    vec3 finalCol = baseCol * (0.85 + 0.35 * fresnel + waveBand) + gridCol * gridLine * 0.42;

    float baseAlpha = mix(0.12, 0.42, g) * (0.55 + 0.45 * uStrength);
    float alpha = clamp(baseAlpha + fresnel * 0.38 + gridLine * 0.34 + waveBand * 0.16, 0.0, 0.86);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

// ==================== PART C: ORTHOGONAL 3D TRANSVERSE EM WAVE RIBBON SHADER (E ⊥ H ⊥ k) ====================

const WAVE_RIBBON_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  uniform float uWaveCycles;
  uniform float uLength;
  uniform float uPhaseOffset;

  varying vec2 vUv;
  varying float vWaveVal;

  void main() {
    vUv = uv;
    float rNorm = uv.x; // 0 (feedpoint) -> 1 (far tip)
    float env = smoothstep(0.0, 0.14, rNorm) * pow(max(0.0, 1.0 - rNorm), 0.72);
    float phase = rNorm * uWaveCycles * 6.2831853 - uTime * 4.6 + uPhaseOffset;
    float s = sin(phase);
    vWaveVal = s;

    vec3 displaced = position;
    displaced.x = 0.012 + rNorm * uLength;
    // Ribbon spans from centerline (uv.y = 0) to wave crest (uv.y = 1) along local +Y!
    displaced.y = uv.y * s * uAmp * env;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const WAVE_RIBBON_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uColorLow;
  uniform vec3 uColorPeak;
  uniform float uOpacity;

  varying vec2 vUv;
  varying float vWaveVal;

  void main() {
    float rFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.62, vUv.x);
    float crestEdge = smoothstep(0.76, 1.0, vUv.y);
    float fillBody = 0.22 + 0.45 * vUv.y;
    float peakAmt = abs(vWaveVal);

    vec3 col = mix(uColorLow, uColorPeak, clamp(peakAmt * 0.75 + crestEdge * 0.5, 0.0, 1.0));
    col += vec3(0.32) * crestEdge;

    float alpha = clamp((fillBody * 0.52 + crestEdge * 0.75) * rFade * uOpacity, 0.0, 0.92);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ==================== PART D: ANALYTICAL 3D DIPOLE MAGNETIC FLUX STREAMLINE SHADER ====================

const H_STREAM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const H_STREAM_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uIsOsc;
  uniform vec3 uBaseColor;
  uniform vec3 uPulseColor;

  varying vec2 vUv;

  void main() {
    // 3 crisp glowing directional flux beads traveling smoothly along the dipole field curve (North -> South)
    float flowSpeed = (uIsOsc > 0.5) ? 0.55 : 0.22;
    float beadPhase = fract(vUv.x * 3.0 - uTime * flowSpeed);
    float bead = smoothstep(0.68, 0.96, beadPhase) * smoothstep(1.0, 0.94, beadPhase);

    // Subtle soft fade right at the pole entry points
    float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
    vec3 col = mix(uBaseColor, uPulseColor, bead * 0.85);
    float alpha = clamp((0.30 + 0.68 * bead) * uOpacity * endFade, 0.0, 0.94);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ==================== PARAMETRIC SCIENTIFIC GEOMETRY BUILDERS ====================

function mapEmitterPatternType(kind: EmEmitterKind): number {
  switch (kind) {
    case 'antenna-dipole':
      return 1;
    case 'antenna-patch':
      return 2;
    case 'antenna-loopstick':
    case 'coil-inductor':
    case 'coil-transformer':
    case 'coil-relay':
    case 'wireless-nfc':
      return 3;
    case 'antenna-monopole':
    case 'wireless-wifi':
    default:
      return 0;
  }
}

function isAntennaLobeEmitter(kind: EmEmitterKind): boolean {
  return (
    kind === 'antenna-monopole' ||
    kind === 'antenna-dipole' ||
    kind === 'antenna-patch' ||
    kind === 'wireless-wifi'
  );
}

/** Log-compress physical RF/AC frequency into crisp visually readable spatial wave number k (rad/m) */
function computeVisualWaveNumber(freqHz: number): number {
  if (!Number.isFinite(freqHz) || freqHz <= 0) return 90;
  const logF = Math.max(0, Math.min(10, Math.log10(Math.max(freqHz, 1))));
  const t = Math.max(0, Math.min(1, (logF - 1.5) / 8.0));
  const lambdaVis = 0.082 - t * (0.082 - 0.026);
  return (2 * Math.PI) / lambdaVis;
}

/**
 * Exact textbook Half-Wave Dipole / Monopole 3D far-field radiation lobe:
 * F(θ) = |cos((π/2) cos θ) / sin θ| with normalized gain stored in `aGain` & spherical UVs for CST grid!
 */
function createHalfWaveDipoleLobeGeometry(
  radius = 0.088,
  thetaSegs = 36,
  phiSegs = 56
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const gains: number[] = [];
  const indices: number[] = [];

  for (let ti = 0; ti <= thetaSegs; ti++) {
    const vNorm = ti / thetaSegs;
    const theta = vNorm * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const gain =
      sinT < 1e-4 ? 0 : Math.min(1, Math.abs(Math.cos((Math.PI * 0.5) * cosT) / sinT));
    const r = radius * gain;
    for (let pi = 0; pi <= phiSegs; pi++) {
      const uNorm = pi / phiSegs;
      const phi = uNorm * Math.PI * 2;
      positions.push(r * sinT * Math.cos(phi), r * cosT, r * sinT * Math.sin(phi));
      uvs.push(uNorm, vNorm);
      gains.push(gain);
    }
  }

  const stride = phiSegs + 1;
  for (let ti = 0; ti < thetaSegs; ti++) {
    for (let pi = 0; pi < phiSegs; pi++) {
      const a = ti * stride + pi;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aGain', new THREE.Float32BufferAttribute(gains, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Directive Microstrip Patch 3D far-field radiation lobe along +Y:
 * Forward main beam cos^1.65(θ) + realistic physical -15 dB back-lobe!
 */
function createPatchLobeGeometry(
  length = 0.125,
  thetaSegs = 34,
  phiSegs = 48
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const gains: number[] = [];
  const indices: number[] = [];

  for (let ti = 0; ti <= thetaSegs; ti++) {
    const vNorm = ti / thetaSegs;
    const theta = vNorm * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const gain =
      cosT >= 0
        ? Math.pow(cosT, 1.65)
        : 0.14 * Math.pow(-cosT, 2.0);
    const r = length * gain;
    for (let pi = 0; pi <= phiSegs; pi++) {
      const uNorm = pi / phiSegs;
      const phi = uNorm * Math.PI * 2;
      positions.push(r * sinT * Math.cos(phi), r * cosT, r * sinT * Math.sin(phi));
      uvs.push(uNorm, vNorm);
      gains.push(gain);
    }
  }

  const stride = phiSegs + 1;
  for (let ti = 0; ti < thetaSegs; ti++) {
    for (let pi = 0; pi < phiSegs; pi++) {
      const a = ti * stride + pi;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aGain', new THREE.Float32BufferAttribute(gains, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Analytical Magnetic Dipole intensity envelope shell for coils, baluns, relays, NFC & AM loopsticks:
 * F(θ) = 0.5 * sqrt(1 + 3 cos²θ) (peaks cleanly at magnetic poles along core axis!)
 */
function createMagneticDipoleLobeGeometry(
  radius = 0.064,
  thetaSegs = 30,
  phiSegs = 44
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const gains: number[] = [];
  const indices: number[] = [];

  for (let ti = 0; ti <= thetaSegs; ti++) {
    const vNorm = ti / thetaSegs;
    const theta = vNorm * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const gain = 0.5 * Math.sqrt(1 + 3 * cosT * cosT); // 0.5 at equator, 1.0 at poles
    const r = radius * gain;
    for (let pi = 0; pi <= phiSegs; pi++) {
      const uNorm = pi / phiSegs;
      const phi = uNorm * Math.PI * 2;
      positions.push(r * sinT * Math.cos(phi), r * cosT, r * sinT * Math.sin(phi));
      uvs.push(uNorm, vNorm);
      gains.push(Math.max(0, Math.min(1, (gain - 0.42) / 0.58)));
    }
  }

  const stride = phiSegs + 1;
  for (let ti = 0; ti < thetaSegs; ti++) {
    for (let pi = 0; pi < phiSegs; pi++) {
      const a = ti * stride + pi;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aGain', new THREE.Float32BufferAttribute(gains, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Shared flat ribbon mesh deformed cleanly in GPU vertex shader into a traveling sinusoidal wave */
function createWaveRibbonGeometry(segments = 44): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    positions.push(u, 0, 0);
    uvs.push(u, 0);
    positions.push(u, 1, 0);
    uvs.push(u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2);
    indices.push(a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Exact analytical 3D magnetic dipole flux line tube: r(θ) = R0 * sin²(θ) in the +X/Y meridian plane */
function createDipoleFluxLoopGeometry(maxR = 0.048, tubeRadius = 0.00095): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = 0.06 * Math.PI + t * 0.88 * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const r = maxR * sinT * sinT;
    pts.push(new THREE.Vector3(r * sinT, r * cosT, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 36, tubeRadius, 6, false);
}

/** Sleek holographic polar azimuth compass ring + 4 cardinal ticks in XZ plane */
function createPolarCompassGeometry(radius = 0.068): THREE.BufferGeometry {
  const positions: number[] = [];
  const segs = 64;
  for (let i = 0; i < segs; i++) {
    // Dashed ring: draw every 2nd segment pair cleanly
    if (i % 2 === 1) continue;
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    positions.push(
      Math.cos(a0) * radius, 0, Math.sin(a0) * radius,
      Math.cos(a1) * radius, 0, Math.sin(a1) * radius
    );
  }
  // 4 cardinal azimuth ticks (0°, 90°, 180°, 270°)
  const tickIn = radius - 0.008;
  const tickOut = radius + 0.011;
  for (let q = 0; q < 4; q++) {
    const a = (q * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    positions.push(c * tickIn, 0, s * tickIn, c * tickOut, 0, s * tickOut);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function makeRaycastTransparent(obj: THREE.Object3D): void {
  obj.raycast = NOOP_RAYCAST;
  obj.castShadow = false;
  obj.receiveShadow = false;
  obj.userData.skipFlirOverride = true;
  obj.userData.skipWireframe = true;
  obj.userData.skipMeshSimplify = true;
}

interface PooledEmitterSlot {
  root: THREE.Group;
  eRings: THREE.Mesh[];
  eRingMats: THREE.MeshBasicMaterial[];
  toroidLobe: THREE.Mesh;
  toroidLobeMat: THREE.ShaderMaterial;
  patchLobe: THREE.Mesh;
  patchLobeMat: THREE.ShaderMaterial;
  magneticLobe: THREE.Mesh;
  magneticLobeMat: THREE.ShaderMaterial;
  waveRayGroup: THREE.Group;
  eRibbons: THREE.Mesh[];
  eRibbonMat: THREE.ShaderMaterial;
  hRibbons: THREE.Mesh[];
  hRibbonMat: THREE.ShaderMaterial;
  hFluxGroup: THREE.Group;
  hFluxMeshes: THREE.Mesh[];
  hFluxMat: THREE.ShaderMaterial;
  polarCompass: THREE.LineSegments;
  polarCompassMat: THREE.LineBasicMaterial;
  vswrHalo: THREE.Mesh;
  vswrHaloMat: THREE.MeshBasicMaterial;
  // Cached active telemetry state (zero alloc during update!)
  inUse: boolean;
  kind: EmEmitterKind;
  isOscillating: boolean;
  eStrength01: number;
  hStrength01: number;
  vswr: number;
  speedMul: number;
}

interface PooledBeaconSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  inUse: boolean;
  isMagneticOnly: boolean;
  phaseOffset: number;
}

interface PooledLinkSlot {
  root: THREE.Group;
  arcLine: THREE.Line;
  arcGeo: THREE.BufferGeometry;
  arcPositions: Float32Array;
  arcMat: THREE.LineBasicMaterial;
  pulses: THREE.Mesh[];
  pulseMats: THREE.MeshBasicMaterial[];
  inUse: boolean;
  txPos: THREE.Vector3;
  rxPos: THREE.Vector3;
  ctrlPos: THREE.Vector3;
  strength01: number;
  polarizationFactor: number;
}

export class RfWaveVisualizer3D {
  readonly group = new THREE.Group();

  private active = false;
  private channel: RfWaveChannel = 'em';
  private time = 0;
  private hasOscillatingEmitter = false;
  private hasVisibleStaticEmitter = false;
  private activeEmitterCount = 0;
  private activeBeaconCount = 0;
  private activeLinkCount = 0;
  private staticFrameDirty = false;

  // Part A: 1-draw-call GPU GLSL Wavefront & Interference Floor Slice
  private readonly sliceGeo: THREE.PlaneGeometry;
  private readonly sliceMat: THREE.ShaderMaterial;
  private readonly sliceMesh: THREE.Mesh;
  private readonly uPos: THREE.Vector4[];
  private readonly uAxis: THREE.Vector4[];
  private readonly uMeta: THREE.Vector4[];

  // Shared scientific geometries built ONCE
  private readonly eRingGeo: THREE.TorusGeometry;
  private readonly toroidLobeGeo: THREE.BufferGeometry;
  private readonly patchLobeGeo: THREE.BufferGeometry;
  private readonly magneticLobeGeo: THREE.BufferGeometry;
  private readonly waveRibbonGeo: THREE.BufferGeometry;
  private readonly hFluxInnerGeo: THREE.BufferGeometry;
  private readonly hFluxOuterGeo: THREE.BufferGeometry;
  private readonly polarCompassGeo: THREE.BufferGeometry;
  private readonly vswrHaloGeo: THREE.TorusGeometry;
  private readonly beaconRingGeo: THREE.RingGeometry;
  private readonly linkPulseGeo: THREE.SphereGeometry;

  private readonly emitterSlots: PooledEmitterSlot[] = [];
  private readonly beaconSlots: PooledBeaconSlot[] = [];
  private readonly linkSlots: PooledLinkSlot[] = [];

  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpColorA = new THREE.Color(0x06b6d4);
  private readonly tmpColorB = new THREE.Color(0xfacc15);

  constructor() {
    this.group.name = 'RfWaveVisualizer3D';
    this.group.visible = false;
    makeRaycastTransparent(this.group);

    // 1. Initialize GLSL uniform arrays (MAX_EMITTERS = 8)
    this.uPos = Array.from({ length: MAX_EMITTERS }, () => new THREE.Vector4(0, 0, 0, 0));
    this.uAxis = Array.from({ length: MAX_EMITTERS }, () => new THREE.Vector4(0, 1, 0, 0));
    this.uMeta = Array.from({ length: MAX_EMITTERS }, () => new THREE.Vector4(90, 0, 1, 0));

    this.sliceGeo = new THREE.PlaneGeometry(0.92, 0.56, 1, 1);
    this.sliceGeo.rotateX(-Math.PI / 2);

    this.sliceMat = new THREE.ShaderMaterial({
      vertexShader: SLICE_VERTEX_SHADER,
      fragmentShader: SLICE_FRAGMENT_SHADER,
      uniforms: {
        uPos: { value: this.uPos },
        uAxis: { value: this.uAxis },
        uMeta: { value: this.uMeta },
        uTime: { value: 0 },
        uChannel: { value: 0 },
        uCount: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.sliceMat.userData.skipFlirOverride = true;
    this.sliceMat.userData.skipWireframe = true;

    this.sliceMesh = new THREE.Mesh(this.sliceGeo, this.sliceMat);
    this.sliceMesh.name = 'RfWave_FieldSlice';
    this.sliceMesh.position.set(0, 0.0112, -0.02);
    this.sliceMesh.renderOrder = 6;
    this.sliceMesh.frustumCulled = false;
    makeRaycastTransparent(this.sliceMesh);
    this.group.add(this.sliceMesh);

    // 2. Build shared CST-grade scientific geometries ONCE
    this.eRingGeo = new THREE.TorusGeometry(1, 0.012, 8, 56);
    this.eRingGeo.rotateX(Math.PI / 2);

    this.toroidLobeGeo = createHalfWaveDipoleLobeGeometry(0.088, 36, 56);
    this.patchLobeGeo = createPatchLobeGeometry(0.125, 34, 48);
    this.magneticLobeGeo = createMagneticDipoleLobeGeometry(0.064, 30, 44);
    this.waveRibbonGeo = createWaveRibbonGeometry(44);
    this.hFluxInnerGeo = createDipoleFluxLoopGeometry(0.044, 0.0009);
    this.hFluxOuterGeo = createDipoleFluxLoopGeometry(0.072, 0.00075);
    this.polarCompassGeo = createPolarCompassGeometry(0.078);

    this.vswrHaloGeo = new THREE.TorusGeometry(0.014, 0.0016, 8, 28);
    this.vswrHaloGeo.rotateX(Math.PI / 2);

    this.beaconRingGeo = new THREE.RingGeometry(0.010, 0.0145, 32);
    this.beaconRingGeo.rotateX(-Math.PI / 2);

    this.linkPulseGeo = new THREE.SphereGeometry(0.0034, 10, 8);

    // 3. Pre-allocate 8 pooled 3D volumetric emitter slots (zero per-frame alloc!)
    for (let i = 0; i < MAX_EMITTERS; i++) {
      const root = new THREE.Group();
      root.name = `RfWave_EmitterSlot_${i}`;
      root.visible = false;
      makeRaycastTransparent(root);

      // 3a. Expanding crisp wavefront rings
      const eRings: THREE.Mesh[] = [];
      const eRingMats: THREE.MeshBasicMaterial[] = [];
      for (let r = 0; r < E_RING_COUNT; r++) {
        const mat = new THREE.MeshBasicMaterial({
          color: r === 0 ? 0x38bdf8 : r === 1 ? 0x22d3ee : 0xfacc15,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        mat.userData.skipFlirOverride = true;
        mat.userData.skipWireframe = true;
        const mesh = new THREE.Mesh(this.eRingGeo, mat);
        mesh.renderOrder = 8;
        mesh.visible = false;
        makeRaycastTransparent(mesh);
        root.add(mesh);
        eRings.push(mesh);
        eRingMats.push(mat);
      }

      // 3b. CST-style 3D Far-Field Radiation Lobes (Dipole/Monopole, Patch, Magnetic Dipole)
      const makeLobeMat = (palette: number) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: LOBE_VERTEX_SHADER,
          fragmentShader: LOBE_FRAGMENT_SHADER,
          uniforms: {
            uTime: { value: 0 },
            uStrength: { value: 0.8 },
            uIsOsc: { value: 1.0 },
            uPalette: { value: palette },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
          side: THREE.DoubleSide,
        });
        m.userData.skipFlirOverride = true;
        m.userData.skipWireframe = true;
        return m;
      };

      const toroidLobeMat = makeLobeMat(0);
      const toroidLobe = new THREE.Mesh(this.toroidLobeGeo, toroidLobeMat);
      toroidLobe.renderOrder = 7;
      toroidLobe.visible = false;
      makeRaycastTransparent(toroidLobe);
      root.add(toroidLobe);

      const patchLobeMat = makeLobeMat(0);
      const patchLobe = new THREE.Mesh(this.patchLobeGeo, patchLobeMat);
      patchLobe.renderOrder = 7;
      patchLobe.visible = false;
      makeRaycastTransparent(patchLobe);
      root.add(patchLobe);

      const magneticLobeMat = makeLobeMat(1);
      const magneticLobe = new THREE.Mesh(this.magneticLobeGeo, magneticLobeMat);
      magneticLobe.renderOrder = 7;
      magneticLobe.visible = false;
      makeRaycastTransparent(magneticLobe);
      root.add(magneticLobe);

      // 3c. Orthogonal 3D Transverse Propagating EM Wave Ribbons (E ⊥ H ⊥ k on 4 radial rays)
      const waveRayGroup = new THREE.Group();
      makeRaycastTransparent(waveRayGroup);
      const eRibbonMat = new THREE.ShaderMaterial({
        vertexShader: WAVE_RIBBON_VERTEX_SHADER,
        fragmentShader: WAVE_RIBBON_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: 0.019 },
          uWaveCycles: { value: 2.6 },
          uLength: { value: 0.125 },
          uPhaseOffset: { value: 0.0 },
          uColorLow: { value: new THREE.Color(0x06b6d4) },
          uColorPeak: { value: new THREE.Color(0xfacc15) },
          uOpacity: { value: 0.86 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      eRibbonMat.userData.skipFlirOverride = true;
      eRibbonMat.userData.skipWireframe = true;

      const hRibbonMat = new THREE.ShaderMaterial({
        vertexShader: WAVE_RIBBON_VERTEX_SHADER,
        fragmentShader: WAVE_RIBBON_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: 0.017 },
          uWaveCycles: { value: 2.6 },
          uLength: { value: 0.125 },
          uPhaseOffset: { value: 0.0 },
          uColorLow: { value: new THREE.Color(0x9333ea) },
          uColorPeak: { value: new THREE.Color(0xf472b6) },
          uOpacity: { value: 0.82 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      hRibbonMat.userData.skipFlirOverride = true;
      hRibbonMat.userData.skipWireframe = true;

      const eRibbons: THREE.Mesh[] = [];
      const hRibbons: THREE.Mesh[] = [];
      for (let q = 0; q < WAVE_RAY_COUNT; q++) {
        const yaw = (q / WAVE_RAY_COUNT) * Math.PI * 2;
        const rayPivot = new THREE.Group();
        rayPivot.rotation.y = yaw;
        makeRaycastTransparent(rayPivot);

        // Vertical E-wave oscillating parallel to antenna axis (+Y)
        const eRib = new THREE.Mesh(this.waveRibbonGeo, eRibbonMat);
        eRib.renderOrder = 9;
        eRib.visible = false;
        eRib.frustumCulled = false;
        makeRaycastTransparent(eRib);
        rayPivot.add(eRib);
        eRibbons.push(eRib);

        // Horizontal H-wave rotated 90° around propagation axis (+X) -> strictly E ⊥ H ⊥ k!
        const hRib = new THREE.Mesh(this.waveRibbonGeo, hRibbonMat);
        hRib.rotation.x = Math.PI * 0.5;
        hRib.renderOrder = 9;
        hRib.visible = false;
        hRib.frustumCulled = false;
        makeRaycastTransparent(hRib);
        rayPivot.add(hRib);
        hRibbons.push(hRib);

        waveRayGroup.add(rayPivot);
      }
      root.add(waveRayGroup);

      // 3d. Analytical 3D Magnetic Dipole Flux Streamlines (6 azimuthal meridians × 2 concentric shells)
      const hFluxGroup = new THREE.Group();
      makeRaycastTransparent(hFluxGroup);
      const hFluxMat = new THREE.ShaderMaterial({
        vertexShader: H_STREAM_VERTEX_SHADER,
        fragmentShader: H_STREAM_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.78 },
          uIsOsc: { value: 1.0 },
          uBaseColor: { value: new THREE.Color(0xa855f7) },
          uPulseColor: { value: new THREE.Color(0xfde047) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      hFluxMat.userData.skipFlirOverride = true;
      hFluxMat.userData.skipWireframe = true;

      const hFluxMeshes: THREE.Mesh[] = [];
      for (let m = 0; m < H_MERIDIAN_COUNT; m++) {
        const az = (m / H_MERIDIAN_COUNT) * Math.PI * 2;
        const inner = new THREE.Mesh(this.hFluxInnerGeo, hFluxMat);
        inner.rotation.y = az;
        inner.renderOrder = 8;
        inner.visible = false;
        makeRaycastTransparent(inner);
        hFluxGroup.add(inner);
        hFluxMeshes.push(inner);

        const outer = new THREE.Mesh(this.hFluxOuterGeo, hFluxMat);
        outer.rotation.y = az + Math.PI / H_MERIDIAN_COUNT;
        outer.renderOrder = 8;
        outer.visible = false;
        makeRaycastTransparent(outer);
        hFluxGroup.add(outer);
        hFluxMeshes.push(outer);
      }
      root.add(hFluxGroup);

      // 3e. Holographic Polar Azimuth Reference Compass Ring
      const polarCompassMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      polarCompassMat.userData.skipFlirOverride = true;
      polarCompassMat.userData.skipWireframe = true;
      const polarCompass = new THREE.LineSegments(this.polarCompassGeo, polarCompassMat);
      polarCompass.renderOrder = 7;
      polarCompass.visible = false;
      makeRaycastTransparent(polarCompass);
      root.add(polarCompass);

      // 3f. VSWR Mismatch Standing-Wave Halo
      const vswrHaloMat = new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      vswrHaloMat.userData.skipFlirOverride = true;
      vswrHaloMat.userData.skipWireframe = true;
      const vswrHalo = new THREE.Mesh(this.vswrHaloGeo, vswrHaloMat);
      vswrHalo.renderOrder = 9;
      vswrHalo.visible = false;
      makeRaycastTransparent(vswrHalo);
      root.add(vswrHalo);

      this.group.add(root);
      this.emitterSlots.push({
        root,
        eRings,
        eRingMats,
        toroidLobe,
        toroidLobeMat,
        patchLobe,
        patchLobeMat,
        magneticLobe,
        magneticLobeMat,
        waveRayGroup,
        eRibbons,
        eRibbonMat,
        hRibbons,
        hRibbonMat,
        hFluxGroup,
        hFluxMeshes,
        hFluxMat,
        polarCompass,
        polarCompassMat,
        vswrHalo,
        vswrHaloMat,
        inUse: false,
        kind: 'antenna-monopole',
        isOscillating: false,
        eStrength01: 0,
        hStrength01: 0,
        vswr: 1,
        speedMul: 1,
      });
    }

    // 4. Pre-allocate subtle clickable Target Beacon Rings for unselected energized emitters
    for (let i = 0; i < MAX_BEACONS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      mat.userData.skipFlirOverride = true;
      mat.userData.skipWireframe = true;
      const mesh = new THREE.Mesh(this.beaconRingGeo, mat);
      mesh.name = `RfWave_Beacon_${i}`;
      mesh.renderOrder = 9;
      mesh.visible = false;
      makeRaycastTransparent(mesh);
      this.group.add(mesh);
      this.beaconSlots.push({
        mesh,
        mat,
        inUse: false,
        isMagneticOnly: false,
        phaseOffset: i * 0.7,
      });
    }

    // 5. Pre-allocate 6 pooled TX -> RX Friis Coupling Beam arcs + traveling phase pulses
    for (let i = 0; i < MAX_LINKS; i++) {
      const root = new THREE.Group();
      root.name = `RfWave_CouplingLink_${i}`;
      root.visible = false;
      makeRaycastTransparent(root);

      const arcPositions = new Float32Array((LINK_ARC_SEGMENTS + 1) * 3);
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));

      const arcMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      arcMat.userData.skipFlirOverride = true;
      arcMat.userData.skipWireframe = true;

      const arcLine = new THREE.Line(arcGeo, arcMat);
      arcLine.renderOrder = 9;
      arcLine.frustumCulled = false;
      makeRaycastTransparent(arcLine);
      root.add(arcLine);

      const pulses: THREE.Mesh[] = [];
      const pulseMats: THREE.MeshBasicMaterial[] = [];
      for (let p = 0; p < LINK_PULSE_COUNT; p++) {
        const pMat = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        pMat.userData.skipFlirOverride = true;
        pMat.userData.skipWireframe = true;
        const pMesh = new THREE.Mesh(this.linkPulseGeo, pMat);
        pMesh.renderOrder = 10;
        pMesh.visible = false;
        makeRaycastTransparent(pMesh);
        root.add(pMesh);
        pulses.push(pMesh);
        pulseMats.push(pMat);
      }

      this.group.add(root);
      this.linkSlots.push({
        root,
        arcLine,
        arcGeo,
        arcPositions,
        arcMat,
        pulses,
        pulseMats,
        inUse: false,
        txPos: new THREE.Vector3(),
        rxPos: new THREE.Vector3(),
        ctrlPos: new THREE.Vector3(),
        strength01: 0,
        polarizationFactor: 1,
      });
    }
  }

  /** Toggle Wave Camera ON/OFF and select EM / E-Field / H-Field display channel */
  setActive(enabled: boolean, channel: RfWaveChannel): void {
    const nextActive = Boolean(enabled);
    const nextChannel: RfWaveChannel = channel === 'e' || channel === 'h' ? channel : 'em';
    const changed = this.active !== nextActive || this.channel !== nextChannel;
    this.active = nextActive;
    this.channel = nextChannel;
    this.group.visible = nextActive;

    const chInt = nextChannel === 'e' ? 1 : nextChannel === 'h' ? 2 : 0;
    this.sliceMat.uniforms.uChannel.value = chInt;

    if (changed) {
      this.refreshSlotVisibilityAndStaticPose();
      if (this.active) {
        this.staticFrameDirty = true;
      }
    }
  }

  /**
   * Synchronize live EM field emitters & Friis TX->RX coupling links from MNA simulation.
   * When `scope === 'selected'` (default), ONLY the clicked/selected component renders its full 3D
   * radiation pattern & waves while other energized emitters show a clean subtle clickable beacon ring!
   */
  syncFieldData(
    emitters: readonly EmFieldEmitterTelemetry[],
    links: readonly EmCouplingLinkTelemetry[],
    targetOpts?: RfWaveTargetOptions
  ): void {
    const scope: RfWaveScope = targetOpts?.scope ?? 'selected';
    const selectedId = targetOpts?.selectedComponentId ?? null;

    const visibleEmitters: EmFieldEmitterTelemetry[] = [];
    const beaconEmitters: EmFieldEmitterTelemetry[] = [];

    if (scope === 'all') {
      for (let i = 0; i < Math.min(MAX_EMITTERS, emitters.length); i++) {
        visibleEmitters.push(emitters[i]);
      }
    } else {
      for (const em of emitters) {
        if (selectedId && em.componentId === selectedId) {
          if (visibleEmitters.length < MAX_EMITTERS) visibleEmitters.push(em);
        } else if (beaconEmitters.length < MAX_BEACONS) {
          beaconEmitters.push(em);
        }
      }
    }

    // 1. Populate active full-visualization emitter slots
    const count = Math.min(MAX_EMITTERS, visibleEmitters.length);
    this.activeEmitterCount = count;
    this.sliceMat.uniforms.uCount.value = count;

    let anyOsc = false;
    let anyStatic = false;

    for (let i = 0; i < MAX_EMITTERS; i++) {
      const slot = this.emitterSlots[i];
      if (i >= count) {
        slot.inUse = false;
        slot.root.visible = false;
        this.uPos[i].set(0, 0, 0, 0);
        this.uAxis[i].set(0, 1, 0, 0);
        this.uMeta[i].set(90, 0, 1, 0);
        continue;
      }

      const em = visibleEmitters[i];
      const [wx, wy, wz] = em.worldPosM;
      const [ax, ay, az] = em.axisDir;
      this.tmpAxis.set(ax, ay, az);
      if (this.tmpAxis.lengthSq() < 1e-8) {
        this.tmpAxis.set(0, 1, 0);
      } else {
        this.tmpAxis.normalize();
      }

      const patType = mapEmitterPatternType(em.kind);
      const k = computeVisualWaveNumber(em.freqHz);
      const oscFlag = em.isOscillating ? 1 : 0;
      const eStr = em.isOscillating ? THREE.MathUtils.clamp(em.eStrength01, 0, 1) : 0;
      const hStr = THREE.MathUtils.clamp(em.hStrength01, 0, 1);

      this.uPos[i].set(wx, wy, wz, eStr);
      this.uAxis[i].set(this.tmpAxis.x, this.tmpAxis.y, this.tmpAxis.z, patType);
      this.uMeta[i].set(k, oscFlag, em.vswr, hStr);

      slot.inUse = true;
      slot.kind = em.kind;
      slot.isOscillating = em.isOscillating;
      slot.eStrength01 = eStr;
      slot.hStrength01 = hStr;
      slot.vswr = em.vswr;
      const logF = em.freqHz > 1 ? Math.log10(em.freqHz) : 1;
      slot.speedMul = THREE.MathUtils.clamp(0.62 + ((logF - 1.5) / 8.0) * 0.48, 0.58, 1.15);

      slot.root.position.set(wx, wy, wz);
      this.tmpQuat.setFromUnitVectors(UP_VEC, this.tmpAxis);
      slot.root.quaternion.copy(this.tmpQuat);

      // Keep polar compass flat horizontally beneath the component
      slot.polarCompass.quaternion.copy(this.tmpQuat).invert();
      slot.polarCompass.position.set(0, 0.012 - wy, 0).applyQuaternion(slot.polarCompass.quaternion);

      // Update per-slot shader uniforms
      const waveCycles = THREE.MathUtils.clamp(1.8 + ((logF - 1.5) / 8.0) * 1.6, 1.8, 3.4);
      slot.eRibbonMat.uniforms.uWaveCycles.value = waveCycles;
      slot.hRibbonMat.uniforms.uWaveCycles.value = waveCycles;
      slot.toroidLobeMat.uniforms.uStrength.value = Math.max(eStr, hStr);
      slot.toroidLobeMat.uniforms.uIsOsc.value = oscFlag;
      slot.patchLobeMat.uniforms.uStrength.value = Math.max(eStr, hStr);
      slot.patchLobeMat.uniforms.uIsOsc.value = oscFlag;
      slot.magneticLobeMat.uniforms.uStrength.value = hStr;
      slot.magneticLobeMat.uniforms.uIsOsc.value = oscFlag;
      slot.hFluxMat.uniforms.uIsOsc.value = oscFlag;

      if (em.isOscillating && (eStr > 0.01 || hStr > 0.01)) {
        anyOsc = true;
      } else if (!em.isOscillating && hStr > 0.01) {
        anyStatic = true;
      }
    }

    // 2. Populate subtle clickable Target Beacon Rings on energized unselected emitters
    const bCount = Math.min(MAX_BEACONS, beaconEmitters.length);
    this.activeBeaconCount = bCount;
    for (let i = 0; i < MAX_BEACONS; i++) {
      const bSlot = this.beaconSlots[i];
      if (i >= bCount) {
        bSlot.inUse = false;
        bSlot.mesh.visible = false;
        continue;
      }
      const em = beaconEmitters[i];
      bSlot.inUse = true;
      bSlot.isMagneticOnly = !em.isOscillating || mapEmitterPatternType(em.kind) === 3;
      bSlot.mesh.position.set(em.worldPosM[0], 0.0125, em.worldPosM[2]);
      bSlot.mat.color.setHex(
        this.channel === 'h' || bSlot.isMagneticOnly ? 0xc084fc : 0x38bdf8
      );
      anyOsc = true;
    }

    // 3. Sync curved TX -> RX Friis coupling beams (filtered cleanly to selected component when scoped)
    const filteredLinks =
      scope === 'all'
        ? links
        : selectedId
          ? links.filter((l) => l.txId === selectedId || l.rxId === selectedId)
          : [];
    const linkCount = Math.min(MAX_LINKS, filteredLinks.length);
    this.activeLinkCount = linkCount;
    for (let i = 0; i < MAX_LINKS; i++) {
      const lSlot = this.linkSlots[i];
      if (i >= linkCount) {
        lSlot.inUse = false;
        lSlot.root.visible = false;
        continue;
      }
      const lk = filteredLinks[i];
      const str = THREE.MathUtils.clamp(lk.strength01, 0, 1);
      if (str <= 0.01) {
        lSlot.inUse = false;
        lSlot.root.visible = false;
        continue;
      }
      lSlot.inUse = true;
      lSlot.strength01 = str;
      lSlot.polarizationFactor = THREE.MathUtils.clamp(lk.polarizationFactor, 0, 1);
      lSlot.txPos.set(lk.txPosM[0], lk.txPosM[1], lk.txPosM[2]);
      lSlot.rxPos.set(lk.rxPosM[0], lk.rxPosM[1], lk.rxPosM[2]);

      const dist = lSlot.txPos.distanceTo(lSlot.rxPos);
      const lift = Math.min(0.065, Math.max(0.018, dist * 0.24));
      lSlot.ctrlPos
        .copy(lSlot.txPos)
        .add(lSlot.rxPos)
        .multiplyScalar(0.5);
      lSlot.ctrlPos.y += lift;

      const arr = lSlot.arcPositions;
      for (let s = 0; s <= LINK_ARC_SEGMENTS; s++) {
        const t = s / LINK_ARC_SEGMENTS;
        const omt = 1 - t;
        const b0 = omt * omt;
        const b1 = 2 * omt * t;
        const b2 = t * t;
        arr[s * 3 + 0] = b0 * lSlot.txPos.x + b1 * lSlot.ctrlPos.x + b2 * lSlot.rxPos.x;
        arr[s * 3 + 1] = b0 * lSlot.txPos.y + b1 * lSlot.ctrlPos.y + b2 * lSlot.rxPos.y;
        arr[s * 3 + 2] = b0 * lSlot.txPos.z + b1 * lSlot.ctrlPos.z + b2 * lSlot.rxPos.z;
      }
      (lSlot.arcGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      lSlot.arcMat.color.lerpColors(this.tmpColorA, this.tmpColorB, lSlot.polarizationFactor * 0.65);
      lSlot.arcMat.opacity = 0.28 + str * 0.56;
      anyOsc = true;
    }

    this.hasOscillatingEmitter = anyOsc;
    this.hasVisibleStaticEmitter = anyStatic;
    this.sliceMesh.visible = count > 0;
    this.refreshSlotVisibilityAndStaticPose();
    if (this.active) {
      this.staticFrameDirty = true;
    }
  }

  /** Refresh channel-filtered mesh visibility and static DC pose without allocations */
  private refreshSlotVisibilityAndStaticPose(): void {
    const showE = this.channel === 'em' || this.channel === 'e';
    const showH = this.channel === 'em' || this.channel === 'h';

    for (let i = 0; i < MAX_EMITTERS; i++) {
      const slot = this.emitterSlots[i];
      if (!this.active || !slot.inUse) {
        slot.root.visible = false;
        continue;
      }
      slot.root.visible = true;

      const eVis = showE && slot.isOscillating && slot.eStrength01 > 0.02;
      const hVis = showH && slot.hStrength01 > 0.02;
      const isAntenna = isAntennaLobeEmitter(slot.kind);
      const isPatch = slot.kind === 'antenna-patch';

      // 1. Expanding crisp wavefront rings (E or EM on oscillating emitters)
      for (let r = 0; r < E_RING_COUNT; r++) {
        slot.eRings[r].visible = eVis;
      }

      // 2. CST 3D Volumetric Radiation Lobes
      const showAntennaLobe = isAntenna && ((showE && slot.eStrength01 > 0.02) || (this.channel === 'h' && hVis));
      const lobePalette = this.channel === 'h' ? 1 : 0;
      const lobeStr = this.channel === 'h' ? slot.hStrength01 : Math.max(slot.eStrength01, slot.hStrength01);
      const lobeScale = 0.72 + lobeStr * 0.48;

      slot.toroidLobe.visible = showAntennaLobe && !isPatch;
      slot.patchLobe.visible = showAntennaLobe && isPatch;
      if (showAntennaLobe) {
        slot.toroidLobe.scale.setScalar(lobeScale);
        slot.toroidLobeMat.uniforms.uPalette.value = lobePalette;
        slot.patchLobe.scale.setScalar(lobeScale);
        slot.patchLobeMat.uniforms.uPalette.value = lobePalette;
      }

      // Magnetic dipole intensity lobe for coils, baluns, relays, NFC & AM loopsticks
      const showMagLobe = !isAntenna && hVis;
      slot.magneticLobe.visible = showMagLobe;
      if (showMagLobe) {
        slot.magneticLobe.scale.setScalar(0.68 + slot.hStrength01 * 0.56);
      }

      // 3. Orthogonal 3D Transverse Propagating EM Wave Ribbons (E ⊥ H ⊥ k)
      const showRibbons = slot.isOscillating && isAntenna && (eVis || hVis);
      slot.waveRayGroup.visible = showRibbons;
      if (showRibbons) {
        const ribLen = 0.095 + Math.max(slot.eStrength01, slot.hStrength01) * 0.05;
        slot.eRibbonMat.uniforms.uLength.value = ribLen;
        slot.hRibbonMat.uniforms.uLength.value = ribLen;
        slot.eRibbonMat.uniforms.uAmp.value = 0.013 + slot.eStrength01 * 0.011;
        slot.hRibbonMat.uniforms.uAmp.value = 0.012 + slot.hStrength01 * 0.01;
        slot.eRibbonMat.uniforms.uOpacity.value = 0.46 + slot.eStrength01 * 0.44;
        slot.hRibbonMat.uniforms.uOpacity.value = 0.42 + slot.hStrength01 * 0.42;
        // Patch radiates forward along +Y broadside normal (rotate ray 0 +90° around Z); Dipole/Monopole radiates on 4 equatorial rays!
        slot.waveRayGroup.rotation.z = isPatch ? Math.PI * 0.5 : 0;
        for (let q = 0; q < WAVE_RAY_COUNT; q++) {
          const rayEnabled = !isPatch || q === 0;
          slot.eRibbons[q].visible = eVis && rayEnabled;
          slot.hRibbons[q].visible = hVis && rayEnabled;
        }
      }

      // 4. Analytical 3D Dipole Magnetic Flux Streamlines (6 meridians × 2 shells)
      slot.hFluxGroup.visible = hVis;
      if (hVis) {
        const fluxScale = isAntenna ? 0.65 + slot.hStrength01 * 0.45 : 0.72 + slot.hStrength01 * 0.58;
        slot.hFluxGroup.scale.setScalar(fluxScale);
        slot.hFluxMat.uniforms.uOpacity.value = 0.42 + slot.hStrength01 * 0.48;
        for (const m of slot.hFluxMeshes) {
          m.visible = true;
        }
      }

      // 5. Polar Azimuth Compass Ring
      slot.polarCompass.visible = eVis || hVis;
      slot.polarCompassMat.color.setHex(this.channel === 'h' ? 0xc084fc : 0x38bdf8);

      // 6. VSWR Mismatch Halo
      slot.vswrHalo.visible = showE && slot.isOscillating && slot.vswr > 2.5 && slot.eStrength01 > 0.02;
    }

    // 7. Clickable target beacon rings on unselected active emitters
    for (let i = 0; i < MAX_BEACONS; i++) {
      const bSlot = this.beaconSlots[i];
      bSlot.mesh.visible = this.active && bSlot.inUse;
    }

    // 8. TX -> RX Friis wireless links
    const showLinks = this.active && showE && this.activeLinkCount > 0;
    for (let i = 0; i < MAX_LINKS; i++) {
      const lSlot = this.linkSlots[i];
      const vis = showLinks && lSlot.inUse;
      lSlot.root.visible = vis;
      for (let p = 0; p < LINK_PULSE_COUNT; p++) {
        lSlot.pulses[p].visible = vis;
      }
    }
  }

  /** Whether any continuous oscillation animation requires RAF rendering right now */
  hasActiveAnimation(): boolean {
    if (!this.active) return false;
    if (this.staticFrameDirty) return true;
    if (this.activeBeaconCount > 0) return true;
    if (!this.hasOscillatingEmitter) return false;
    const showE = this.channel === 'em' || this.channel === 'e';
    const showH = this.channel === 'em' || this.channel === 'h';
    if (showE && this.activeLinkCount > 0) return true;
    for (let i = 0; i < this.activeEmitterCount; i++) {
      const slot = this.emitterSlots[i];
      if (!slot.inUse || !slot.isOscillating) continue;
      if ((showE && slot.eStrength01 > 0.01) || (showH && slot.hStrength01 > 0.01)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Advance traveling wavefronts, CST lobe ripples, orthogonal E/H wave ribbons, magnetic flux flow & beacons.
   * Returns `true` ONLY when visible and a frame render is needed (strict zero-cost idle when OFF or static-DC settled!).
   */
  update(dtSec: number): boolean {
    if (!this.active) return false;

    const animActive = this.hasActiveAnimation();
    if (!animActive) {
      return false;
    }

    const continuous =
      this.activeBeaconCount > 0 ||
      (this.hasOscillatingEmitter && this.isAnyOscillatingVisibleInChannel());
    if (!continuous) {
      this.staticFrameDirty = false;
      return this.hasVisibleStaticEmitter || this.activeEmitterCount >= 0;
    }

    this.staticFrameDirty = false;
    const clampedDt = Math.min(0.05, Math.max(0, dtSec));
    this.time = (this.time + clampedDt) % 628.3185;
    this.sliceMat.uniforms.uTime.value = this.time;

    const showE = this.channel === 'em' || this.channel === 'e';
    const showH = this.channel === 'em' || this.channel === 'h';

    for (let i = 0; i < this.activeEmitterCount; i++) {
      const slot = this.emitterSlots[i];
      if (!slot.inUse) continue;

      const tScaled = this.time * slot.speedMul;
      slot.toroidLobeMat.uniforms.uTime.value = tScaled;
      slot.patchLobeMat.uniforms.uTime.value = tScaled;
      slot.magneticLobeMat.uniforms.uTime.value = tScaled;
      slot.eRibbonMat.uniforms.uTime.value = tScaled;
      slot.hRibbonMat.uniforms.uTime.value = tScaled;
      slot.hFluxMat.uniforms.uTime.value = tScaled;

      if (slot.isOscillating) {
        if (showE && slot.eStrength01 > 0.02) {
          const isPatch = slot.kind === 'antenna-patch';
          const isNearCoil = mapEmitterPatternType(slot.kind) === 3;
          const maxR = isNearCoil ? 0.070 : 0.140;
          const minR = 0.014;

          for (let r = 0; r < E_RING_COUNT; r++) {
            const phase = (tScaled * 0.58 + r / E_RING_COUNT) % 1;
            const ring = slot.eRings[r];
            const mat = slot.eRingMats[r];
            if (isPatch) {
              const radius = 0.014 + phase * 0.068;
              ring.position.set(0, phase * 0.132, 0);
              ring.scale.set(radius, radius, radius);
            } else {
              const radius = minR + phase * (maxR - minR);
              ring.position.set(0, 0, 0);
              ring.scale.set(radius, radius, radius);
            }
            const fadeIn = Math.min(1, phase * 5);
            const fadeOut = (1 - phase) * (1 - phase);
            mat.opacity = (0.14 + slot.eStrength01 * 0.38) * fadeIn * fadeOut;
          }

          if (slot.vswrHalo.visible) {
            const pulse = 0.5 + 0.5 * Math.sin(this.time * 6.5);
            const s = 0.88 + pulse * 0.28;
            slot.vswrHalo.scale.set(s, s, s);
            slot.vswrHaloMat.opacity = 0.36 + pulse * 0.48;
          }
        }
      }
    }

    // Gentle breathing target beacon rings on unselected active emitters
    for (let i = 0; i < this.activeBeaconCount; i++) {
      const bSlot = this.beaconSlots[i];
      if (!bSlot.inUse) continue;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.2 + bSlot.phaseOffset);
      const s = 0.88 + pulse * 0.34;
      bSlot.mesh.scale.set(s, s, s);
      bSlot.mat.opacity = 0.24 + pulse * 0.44;
    }

    if (showE && this.activeLinkCount > 0) {
      for (let i = 0; i < this.activeLinkCount; i++) {
        const lSlot = this.linkSlots[i];
        if (!lSlot.inUse || !lSlot.root.visible) continue;
        for (let p = 0; p < LINK_PULSE_COUNT; p++) {
          const t = (this.time * 0.78 + p / LINK_PULSE_COUNT) % 1;
          const omt = 1 - t;
          const b0 = omt * omt;
          const b1 = 2 * omt * t;
          const b2 = t * t;
          const px = b0 * lSlot.txPos.x + b1 * lSlot.ctrlPos.x + b2 * lSlot.rxPos.x;
          const py = b0 * lSlot.txPos.y + b1 * lSlot.ctrlPos.y + b2 * lSlot.rxPos.y;
          const pz = b0 * lSlot.txPos.z + b1 * lSlot.ctrlPos.z + b2 * lSlot.rxPos.z;
          const pulseMesh = lSlot.pulses[p];
          pulseMesh.position.set(px, py, pz);
          const edgeFade = Math.sin(t * Math.PI);
          const sc = (0.75 + lSlot.strength01 * 0.55) * (0.55 + 0.45 * edgeFade);
          pulseMesh.scale.setScalar(sc);
          lSlot.pulseMats[p].opacity = (0.35 + lSlot.strength01 * 0.58) * edgeFade;
        }
      }
    }

    return true;
  }

  private isAnyOscillatingVisibleInChannel(): boolean {
    const showE = this.channel === 'em' || this.channel === 'e';
    const showH = this.channel === 'em' || this.channel === 'h';
    if (showE && this.activeLinkCount > 0) return true;
    for (let i = 0; i < this.activeEmitterCount; i++) {
      const slot = this.emitterSlots[i];
      if (!slot.inUse || !slot.isOscillating) continue;
      if ((showE && slot.eStrength01 > 0.01) || (showH && slot.hStrength01 > 0.01)) {
        return true;
      }
    }
    return false;
  }

  dispose(): void {
    this.active = false;
    this.group.visible = false;
    this.sliceGeo.dispose();
    this.sliceMat.dispose();
    this.eRingGeo.dispose();
    this.toroidLobeGeo.dispose();
    this.patchLobeGeo.dispose();
    this.magneticLobeGeo.dispose();
    this.waveRibbonGeo.dispose();
    this.hFluxInnerGeo.dispose();
    this.hFluxOuterGeo.dispose();
    this.polarCompassGeo.dispose();
    this.vswrHaloGeo.dispose();
    this.beaconRingGeo.dispose();
    this.linkPulseGeo.dispose();

    for (const slot of this.emitterSlots) {
      for (const m of slot.eRingMats) m.dispose();
      slot.toroidLobeMat.dispose();
      slot.patchLobeMat.dispose();
      slot.magneticLobeMat.dispose();
      slot.eRibbonMat.dispose();
      slot.hRibbonMat.dispose();
      slot.hFluxMat.dispose();
      slot.polarCompassMat.dispose();
      slot.vswrHaloMat.dispose();
    }
    for (const bSlot of this.beaconSlots) {
      bSlot.mat.dispose();
    }
    for (const lSlot of this.linkSlots) {
      lSlot.arcGeo.dispose();
      lSlot.arcMat.dispose();
      for (const m of lSlot.pulseMats) m.dispose();
    }
    this.emitterSlots.length = 0;
    this.beaconSlots.length = 0;
    this.linkSlots.length = 0;
    this.group.clear();
  }
}
