import * as THREE from 'three';
import { createPlateTexture, createCarbonTexture, createTaillightLensTexture } from './textures.js';
import { createPassenger } from './props.js';

export const PAINT_SWATCHES = [
  { name: 'Verde Bosco', hex: '#1b5c47' },
  { name: 'Rosso Corsa', hex: '#a61c22' },
  { name: 'Blu Lago', hex: '#1d4675' },
  { name: 'Giallo Modena', hex: '#e0a91f' },
  { name: 'Argento Nurburgring', hex: '#a8b1b8' },
  { name: 'Bianco Perla', hex: '#dfe3e6' },
  { name: 'Grigio Titanio', hex: '#434a52' },
  { name: 'Nero Stellato', hex: '#181a1e' },
  { name: 'Arancio Tramonto', hex: '#c84f1d' },
  { name: 'Bronzo Alpi', hex: '#6c5138' }
];

export const PAINT_FINISHES = {
  metallic: { label: 'Metallic Gloss', metalness: 0.72, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04 },
  pearl: { label: 'Pearl Liquid', metalness: 0.58, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.02 },
  matte: { label: 'Satin Matte', metalness: 0.35, roughness: 0.46, clearcoat: 0.12, clearcoatRoughness: 0.5 }
};

export const CAR_SPECS = [
  {
    id: 'strale82',
    name: 'Verona Strale 82',
    shortName: 'Strale 82',
    tag: '1982 GROUP B CLASSIC',
    plate: 'VR 362 ST',
    defaultColor: '#1b5c47',
    defaultFinish: 'metallic',
    defaultStripes: true,
    stripeColor: '#c9cfd1',
    topSpeedMph: 162,
    accel: 17.5,
    brakeForce: 29,
    handling: 2.35,
    grip: 10.5,
    redlineRpm: 8000,
    idleRpm: 950,
    gears: 6,
    engineProfile: 'classicV8',
    stats: { speed: 78, accel: 76, grip: 80 },
    cockpitPos: [0.34, 1.05, 0.06],
    chaseDist: 5.35,
    chaseHeight: 1.88
  },
  {
    id: 'aureliaGT',
    name: 'Aurelia GT Spyder',
    shortName: 'Aurelia GT',
    tag: 'MODERN GRAND TOURER',
    plate: 'AU 714 GT',
    defaultColor: '#9e1c22',
    defaultFinish: 'pearl',
    defaultStripes: false,
    stripeColor: '#e6e8ea',
    topSpeedMph: 184,
    accel: 21.0,
    brakeForce: 33,
    handling: 2.6,
    grip: 11.8,
    redlineRpm: 8500,
    idleRpm: 850,
    gears: 6,
    engineProfile: 'modernV12',
    stats: { speed: 88, accel: 86, grip: 88 },
    cockpitPos: [0.35, 1.04, 0.04],
    chaseDist: 5.55,
    chaseHeight: 1.84
  },
  {
    id: 'valtortaEvo',
    name: 'Valtorta Corsa Evo',
    shortName: 'Corsa Evo',
    tag: 'MID-ENGINE HYPERCAR',
    plate: 'VT 009 EV',
    defaultColor: '#dfe3e6',
    defaultFinish: 'metallic',
    defaultStripes: true,
    stripeColor: '#1f2328',
    topSpeedMph: 208,
    accel: 25.5,
    brakeForce: 38,
    handling: 2.9,
    grip: 13.4,
    redlineRpm: 9400,
    idleRpm: 1100,
    gears: 7,
    engineProfile: 'hyperV10',
    stats: { speed: 98, accel: 96, grip: 95 },
    cockpitPos: [0.32, 1.01, 0.02],
    chaseDist: 5.75,
    chaseHeight: 1.76
  }
];

/**
 * Builds a truly sculpted, tapered 3D automotive hull by lofting cross-sections from tail (-Z) to nose (+Z).
 * Each section: { z, wBottom, wBelt, wRoof, yBottom, yBelt, yRoof, crown }
 * Creates real tumblehome (narrower rounded roof over wide muscular fenders), unlike boxy ExtrudeGeometry!
 */
function buildLoftedHull(sections) {
  // 10 perimeter points clockwise around each cross-section (seen from +Z looking toward -Z)
  const rings = sections.map((s) => {
    const c = s.crown || 0.03;
    const rc = s.roofCrown || 0.035;
    const yMid = THREE.MathUtils.lerp(s.yBottom, s.yBelt, 0.55);
    const wMid = Math.max(s.wBottom, s.wBelt) + (s.bulge || 0.02);
    return [
      [0, s.yBottom],
      [s.wBottom, s.yBottom + 0.02],
      [wMid, yMid],
      [s.wBelt, s.yBelt],
      [s.wRoof, s.yRoof],
      [0, s.yRoof + rc],
      [-s.wRoof, s.yRoof],
      [-s.wBelt, s.yBelt],
      [-wMid, yMid],
      [-s.wBottom, s.yBottom + 0.02]
    ].map(([x, y]) => [x, y + (y > s.yBelt - 0.01 && Math.abs(x) < 0.01 ? c : 0), s.z]);
  });

  const ringLen = rings[0].length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < rings.length; i++) {
    const v = i / (rings.length - 1);
    for (let j = 0; j < ringLen; j++) {
      const p = rings[i][j];
      positions.push(p[0], p[1], p[2]);
      uvs.push(j / ringLen, v);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      const a = i * ringLen + j;
      const b = i * ringLen + jn;
      const c = (i + 1) * ringLen + jn;
      const d = (i + 1) * ringLen + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  // Cap rear (i=0) and front (i=last)
  const capRing = (ringIdx, flip) => {
    const s = sections[ringIdx];
    const centerIdx = positions.length / 3;
    positions.push(0, (s.yBottom + s.yRoof) * 0.5, s.z);
    uvs.push(0.5, 0.5);
    const base = ringIdx * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      if (flip) indices.push(centerIdx, base + j, base + jn);
      else indices.push(centerIdx, base + jn, base + j);
    }
  };
  capRing(0, true);
  capRing(rings.length - 1, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to extrude a 2D car side profile (defined in [z, y] where +z is front)
 * into a smooth beveled 3D automotive body centered along X!
 */
function extrudeSideProfile(points, width, bevel = 0.08, bevelSegs = 4) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.length === 4) {
      // Quadratic curve [cx, cy, x, y]
      shape.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    } else {
      shape.lineTo(p[0], p[1]);
    }
  }
  shape.closePath();

  const innerW = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: 16
  });
  // Center along Z of extrusion, then rotate so shape's X axis maps to car's +Z (forward)!
  geo.translate(0, 0, -innerW / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createWheel(radius, width, rimColor, caliperColor, spokeCount = 5) {
  const wheelGrp = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.78, metalness: 0.06 });
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheelGrp.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.22, metalness: 0.92 });
  const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.70, radius * 0.04, 10, 24), rimMat);
  lip.rotation.y = Math.PI / 2;
  lip.position.x = width * 0.45;
  wheelGrp.add(lip);
  const lipIn = lip.clone();
  lipIn.position.x = -width * 0.45;
  wheelGrp.add(lipIn);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width * 0.96, 20),
    new THREE.MeshStandardMaterial({ color: 0x0e1012, roughness: 0.5, metalness: 0.65 })
  );
  barrel.rotation.z = Math.PI / 2;
  wheelGrp.add(barrel);

  // Brake rotor disc + colored caliper
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.34, 18),
    new THREE.MeshStandardMaterial({ color: 0x70777d, roughness: 0.32, metalness: 0.85 })
  );
  disc.rotation.z = Math.PI / 2;
  wheelGrp.add(disc);

  const spokeGeo = new THREE.BoxGeometry(0.028, radius * 0.64, 0.036);
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const s = new THREE.Mesh(spokeGeo, rimMat);
    s.position.set(width * 0.42, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
    s.rotation.x = a;
    wheelGrp.add(s);
    const sIn = s.clone();
    sIn.position.x = -width * 0.42;
    wheelGrp.add(sIn);
  }

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width + 0.028, 12),
    new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.24, metalness: 0.78 })
  );
  cap.rotation.z = Math.PI / 2;
  wheelGrp.add(cap);

  return wheelGrp;
}

function createRearFasciaBadge(title, subtitle) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d0f11';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#cfd4d8';
  ctx.font = '600 32px "Rajdhani", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title.split('').join(' '), 256, 44);
  ctx.fillStyle = '#9aa1a6';
  ctx.font = '500 20px "Rajdhani", "Inter", sans-serif';
  ctx.fillText(subtitle.split('').join(' '), 256, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCockpitClusterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function draw(speedMph, rpm, redline, gear, braking) {
    ctx.fillStyle = '#0a0d11';
    ctx.fillRect(0, 0, 512, 140);
    ctx.strokeStyle = 'rgba(244,182,49,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 504, 132);

    const pct = Math.min(1, rpm / redline);
    const segments = 24;
    for (let i = 0; i < segments; i++) {
      const f = i / segments;
      ctx.fillStyle = f <= pct ? (f > 0.85 ? '#ff3624' : f > 0.65 ? '#f4b631' : '#e6eef4') : '#1c2228';
      ctx.fillRect(28 + i * 19.2, 18, 14, 16);
    }

    ctx.fillStyle = '#f4b631';
    ctx.fillRect(228, 52, 56, 62);
    ctx.fillStyle = '#0a0d11';
    ctx.font = 'bold 44px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(gear), 256, 84);

    ctx.fillStyle = '#f2f6f9';
    ctx.font = 'bold 54px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(speedMph)), 186, 88);
    ctx.fillStyle = '#8b96a2';
    ctx.font = '600 16px Inter, sans-serif';
    ctx.fillText('MPH', 186, 118);

    ctx.fillStyle = '#d4dee6';
    ctx.font = 'bold 38px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText((rpm / 1000).toFixed(1) + 'k', 318, 86);
    ctx.fillStyle = braking ? '#ff3828' : '#707b88';
    ctx.font = '600 16px Inter, sans-serif';
    ctx.fillText(braking ? 'BRAKE' : 'RPM', 318, 118);

    tex.needsUpdate = true;
  }

  draw(0, 950, 8000, 1, false);
  return { tex, draw };
}

function createWindshieldRainShader() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uRain: { value: 0.7 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uRain;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float drops(vec2 uv, float t, float scale) {
        vec2 g = uv * scale;
        vec2 id = floor(g);
        vec2 f = fract(g) - 0.5;
        float r = hash(id);
        float dropY = fract(t * (0.28 + r * 0.42) + r * 7.3) - 0.5;
        vec2 p = vec2((r - 0.5) * 0.55, dropY);
        float d = length((f - p) * vec2(1.0, 0.58));
        float bead = smoothstep(0.11, 0.03, d);
        float trail = smoothstep(0.042, 0.01, abs(f.x - p.x)) * smoothstep(p.y - 0.02, p.y + 0.34, f.y) * smoothstep(p.y + 0.42, p.y + 0.05, f.y) * 0.34;
        return (bead + trail) * step(0.52, r);
      }

      void main() {
        float d1 = drops(vUv, uTime, 15.0);
        float d2 = drops(vUv + vec2(0.31, 0.17), uTime * 0.85, 26.0);
        float water = (d1 + d2 * 0.65) * uRain;
        vec3 dropCol = vec3(0.78, 0.84, 0.88);
        float edgeTint = pow(abs(vUv.x - 0.5) * 2.0, 3.2) * 0.10;
        float alpha = clamp(edgeTint + water * 0.30, 0.0, 0.42);
        gl_FragColor = vec4(dropCol, alpha);
      }
    `
  });
}

function buildCockpitInterior(spec) {
  const grp = new THREE.Group();
  grp.name = 'cockpitInterior';

  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.82, metalness: 0.06 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.76, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.35, metalness: 0.72 });
  const accentStripMat = new THREE.MeshBasicMaterial({ color: 0xf4b631 });
  const cluster = createCockpitClusterTexture();
  const driverX = spec.cockpitPos[0];

  // Low sleek dashboard set below eye line so the ENTIRE winding mountain road is crystal clear!
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.46), leatherMat);
  dash.position.set(0, 0.69, 0.76);
  grp.add(dash);

  // Subtle amber cockpit mood strip running across the dash
  const dashLine = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.012, 0.012), accentStripMat);
  dashLine.position.set(0, 0.72, 0.525);
  grp.add(dashLine);

  // Full center console tunnel + animated gear shifter knob!
  const centerTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.05), leatherMat);
  centerTunnel.position.set(0, 0.50, 0.24);
  grp.add(centerTunnel);
  const shifterPivot = new THREE.Group();
  shifterPivot.position.set(0, 0.62, 0.42);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 8), trimMat);
  stick.position.y = 0.08;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf4b631, roughness: 0.22, metalness: 0.5 }));
  knob.position.y = 0.165;
  shifterPivot.add(stick, knob);
  grp.add(shifterPivot);

  // Sculpted side door panels + armrests so looking LEFT/RIGHT feels like sitting in a real sports car!
  [-0.78, 0.78].forEach((dx) => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 1.38), leatherMat);
    door.position.set(dx, 0.64, 0.10);
    const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.68), seatMat);
    armRest.position.set(dx * 0.94, 0.70, 0.16);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1.05), accentStripMat);
    strip.position.set(dx * 0.93, 0.78, 0.15);
    grp.add(door, armRest, strip);
  });

  // Twin sculpted leather bucket seats (driver + passenger seat!)
  [driverX, -driverX].forEach((sx) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.10, 0.46), seatMat);
    cushion.position.set(sx, 0.42, -0.02);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.10), seatMat);
    backrest.position.set(sx, 0.72, -0.26);
    backrest.rotation.x = -0.18;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.09), leatherMat);
    headrest.position.set(sx, 1.04, -0.32);
    grp.add(cushion, backrest, headrest);
  });

  // Rear bulkhead shelf behind seats
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.46, 0.10), leatherMat);
  rearWall.position.set(0, 0.66, -0.62);
  grp.add(rearWall);

  // Subtle curved gauge visor directly in front of driver (never blocking road!)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.105),
    new THREE.MeshBasicMaterial({ map: cluster.tex })
  );
  screen.position.set(driverX, 0.805, 0.61);
  screen.rotation.set(0.18, Math.PI, 0);
  grp.add(screen);

  // Low sculpted steering wheel placed cleanly in the lower third of viewport
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(driverX, 0.72, 0.48);
  wheelPivot.rotation.x = -0.34;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.014, 12, 32), leatherMat);
  wheelPivot.add(rim);
  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.022, 0.024),
    new THREE.MeshStandardMaterial({ color: 0xf4b631, roughness: 0.3 })
  );
  marker.position.set(0, 0.135, 0);
  wheelPivot.add(marker);
  const sL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.020, 0.014), trimMat);
  sL.position.set(0.065, -0.01, 0);
  const sR = sL.clone();
  sR.position.x = -0.065;
  const sB = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.12, 0.014), trimMat);
  sB.position.set(0, -0.07, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.036, 16), leatherMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(sL, sR, sB, hub);
  grp.add(wheelPivot);

  // Slim authentic outer A-pillars & B-pillars framing the interior panoramic view
  const pillarGeo = new THREE.BoxGeometry(0.045, 0.66, 0.055);
  const pL = new THREE.Mesh(pillarGeo, leatherMat);
  pL.position.set(0.76, 1.07, 0.62);
  pL.rotation.set(0.62, 0, 0.12);
  const pR = pL.clone();
  pR.position.x = -0.76;
  pR.rotation.z = -0.12;
  grp.add(pL, pR);

  // Rearview mirror up high in center-top
  const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.07, 0.016), trimMat);
  mirrorArm.position.set(0, 1.29, 0.45);
  const mirrorBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.048, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x384545, roughness: 0.08, metalness: 0.94 })
  );
  mirrorBody.position.set(0, 1.245, 0.45);
  grp.add(mirrorArm, mirrorBody);

  // Raindrop windshield glass shader
  const rainGlassMat = createWindshieldRainShader();
  const rainPane = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.62), rainGlassMat);
  rainPane.position.set(0, 1.03, 0.72);
  rainPane.rotation.x = 0.62;
  grp.add(rainPane);

  // VISIBLE animated dual windshield wipers sweeping across the base of the glass!
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x101215, roughness: 0.4, metalness: 0.6 });
  const makeWiperPivot = (px) => {
    const pv = new THREE.Group();
    pv.position.set(px, 0.79, 0.87);
    pv.rotation.x = 0.62;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.44, 0.012), wiperMat);
    arm.position.set(0, 0.22, 0.01);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.34, 0.016), wiperMat);
    blade.position.set(0.008, 0.31, 0.016);
    pv.add(arm, blade);
    return pv;
  };
  const wiperL = makeWiperPivot(0.46);
  const wiperR = makeWiperPivot(-0.18);
  grp.add(wiperL, wiperR);

  return { grp, wheelPivot, shifterPivot, wiperL, wiperR, rainGlassMat, cluster };
}

export function createCar(spec, customization = {}) {
  const root = new THREE.Group();
  root.name = `car_${spec.id}`;
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);
  const enableLights = customization.enableLights !== false;

  const carbonTex = createCarbonTexture();
  const paintColor = new THREE.Color(customization.color || spec.defaultColor);
  const finishKey = customization.finish || spec.defaultFinish;
  const finish = PAINT_FINISHES[finishKey] || PAINT_FINISHES.metallic;
  const showStripes = customization.stripes !== undefined ? customization.stripes : spec.defaultStripes;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: finish.metalness,
    roughness: finish.roughness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: finish.clearcoatRoughness,
    envMapIntensity: 1.45
  });

  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.stripeColor),
    metalness: 0.45,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.62, metalness: 0.32 });
  const carbonMat = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.34, metalness: 0.45 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe4, roughness: 0.14, metalness: 0.96 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x11191c,
    roughness: 0.04,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.8
  });

  const tailLensTex = createTaillightLensTexture();
  const tailLensMat = new THREE.MeshStandardMaterial({
    map: tailLensTex,
    emissive: 0xff3b18,
    emissiveMap: tailLensTex,
    emissiveIntensity: 1.9,
    roughness: 0.14,
    metalness: 0.1
  });
  const tailGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff1e10,
    emissive: 0xff1a0a,
    emissiveIntensity: 3.4,
    roughness: 0.15
  });
  const tailInnerMat = new THREE.MeshStandardMaterial({
    color: 0xff9b1e,
    emissive: 0xff7e0d,
    emissiveIntensity: 2.2,
    roughness: 0.18
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xfff2cc,
    emissiveIntensity: 4.5,
    roughness: 0.1
  });

  const plateMat = new THREE.MeshStandardMaterial({ map: createPlateTexture(spec.plate), roughness: 0.35, metalness: 0.22 });
  const stripeMeshes = [];
  const wheelPivots = [];
  const wheelRotors = [];
  const exteriorRoofParts = []; // hidden when sitting inside 1st-person cockpit!

  // Dark underbody floorpan common to all 3 cars
  const floorpan = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 4.12), darkTrimMat);
  floorpan.position.set(0, 0.24, 0);
  bodyTilt.add(floorpan);

  if (spec.id === 'strale82') {
    // ════════════════════════════════════════════════════════════════
    // 1) VERONA STRALE 82 — Tapered Lofted Italian Wedge Classic! (Screenshot Match!)
    // ════════════════════════════════════════════════════════════════
    const bodyGeo = buildLoftedHull([
      { z: -2.14, wBottom: 0.88, wBelt: 0.94, wRoof: 0.88, yBottom: 0.30, yBelt: 0.72, yRoof: 0.89, bulge: 0.03, roofCrown: 0.015 },
      { z: -1.80, wBottom: 0.92, wBelt: 0.97, wRoof: 0.86, yBottom: 0.28, yBelt: 0.78, yRoof: 0.93, bulge: 0.05, roofCrown: 0.02 },
      { z: -1.24, wBottom: 0.94, wBelt: 0.98, wRoof: 0.82, yBottom: 0.26, yBelt: 0.82, yRoof: 0.98, bulge: 0.07, roofCrown: 0.02 }, // wide rear haunches!
      { z: -0.58, wBottom: 0.90, wBelt: 0.92, wRoof: 0.72, yBottom: 0.26, yBelt: 0.82, yRoof: 1.18, bulge: 0.03, roofCrown: 0.03 }, // sleek cabin tumblehome!
      { z:  0.22, wBottom: 0.89, wBelt: 0.91, wRoof: 0.70, yBottom: 0.26, yBelt: 0.80, yRoof: 1.17, bulge: 0.02, roofCrown: 0.03 },
      { z:  0.76, wBottom: 0.90, wBelt: 0.92, wRoof: 0.80, yBottom: 0.26, yBelt: 0.76, yRoof: 0.80, bulge: 0.03, roofCrown: 0.025 }, // base of windshield
      { z:  1.28, wBottom: 0.90, wBelt: 0.93, wRoof: 0.81, yBottom: 0.26, yBelt: 0.71, yRoof: 0.74, bulge: 0.05, roofCrown: 0.02 },  // front fender crown
      { z:  1.96, wBottom: 0.84, wBelt: 0.87, wRoof: 0.78, yBottom: 0.24, yBelt: 0.60, yRoof: 0.63, bulge: 0.02, roofCrown: 0.015 },
      { z:  2.16, wBottom: 0.78, wBelt: 0.81, wRoof: 0.73, yBottom: 0.26, yBelt: 0.50, yRoof: 0.54, bulge: 0.01, roofCrown: 0.01 }
    ]);
    const mainShell = new THREE.Mesh(bodyGeo, paintMat);
    mainShell.castShadow = true;
    mainShell.receiveShadow = true;
    bodyTilt.add(mainShell);
    exteriorRoofParts.push(mainShell);

    // Low hood visible in 1st-person cockpit
    const hoodGeo = buildLoftedHull([
      { z: 0.70, wBottom: 0.86, wBelt: 0.88, wRoof: 0.78, yBottom: 0.28, yBelt: 0.75, yRoof: 0.78, crown: 0.02 },
      { z: 1.98, wBottom: 0.82, wBelt: 0.85, wRoof: 0.76, yBottom: 0.26, yBelt: 0.59, yRoof: 0.62, crown: 0.015 }
    ]);
    bodyTilt.add(new THREE.Mesh(hoodGeo, paintMat));

    // Recessed glossy windshield & side cabin glass
    const sideGlass = new THREE.Mesh(
      buildLoftedHull([
        { z: -0.52, wBottom: 0.74, wBelt: 0.73, wRoof: 0.68, yBottom: 0.84, yBelt: 1.00, yRoof: 1.15 },
        { z:  0.18, wBottom: 0.73, wBelt: 0.72, wRoof: 0.66, yBottom: 0.82, yBelt: 1.00, yRoof: 1.14 },
        { z:  0.66, wBottom: 0.78, wBelt: 0.77, wRoof: 0.73, yBottom: 0.80, yBelt: 0.82, yRoof: 0.84 }
      ]),
      glassMat
    );
    bodyTilt.add(sideGlass);
    exteriorRoofParts.push(sideGlass);

    // Iconic matte-black rear window LOUVER bay (raised cleanly ABOVE the lofted hull so zero green clips through!)
    const louverBack = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.92), darkTrimMat);
    louverBack.position.set(0, 1.115, -0.96);
    louverBack.rotation.x = Math.PI * 0.415;
    bodyTilt.add(louverBack);
    for (let i = 0; i < 9; i++) {
      const f = i / 8;
      const w = THREE.MathUtils.lerp(1.06, 1.24, f);
      const slat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.022, 0.088), darkTrimMat);
      slat.position.set(0, 1.22 - f * 0.195, -0.58 - f * 0.72);
      slat.rotation.x = 0.24;
      bodyTilt.add(slat);
    }

    // Two sculpted emerald C-pillar buttresses flanking the louvers (exact Strale 82 silhouette!)
    [-0.64, 0.64].forEach((bx) => {
      const butt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.96), paintMat);
      butt.position.set(bx, 1.07, -0.96);
      butt.rotation.x = 0.25;
      bodyTilt.add(butt);
      exteriorRoofParts.push(butt);
    });

    // Lower louvered engine deck grille under rear window
    const deckVent = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.036, 0.34), darkTrimMat);
    deckVent.position.set(0, 0.985, -1.62);
    bodyTilt.add(deckVent);
    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.02, 0.022), new THREE.MeshStandardMaterial({ color: 0x0b0c0e }));
      rib.position.set(0, 1.008, -1.49 - i * 0.052);
      bodyTilt.add(rib);
    }

    // Tiny authentic fallen autumn leaf resting on the rear deck grille (subtle detail from Screenshot 2!)
    const leafGeo = new THREE.CircleGeometry(0.055, 6);
    leafGeo.scale(1.3, 0.75, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xb07c36, roughness: 0.85, side: THREE.DoubleSide });
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(0.32, 1.028, -1.56);
    leaf.rotation.set(-Math.PI / 2, 0.4, 0.6);
    bodyTilt.add(leaf);

    // Twin iconic silver racing stripes (matte satin so tail bounce light never blows them out orange!)
    const matteStripeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.stripeColor), roughness: 0.52, metalness: 0.25 });
    [-0.145, 0.145].forEach((sx) => {
      const stHood = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.014, 1.32), stripeMat);
      stHood.position.set(sx, 0.74, 1.44);
      stHood.rotation.x = 0.165;
      const stRoof = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.014, 0.82), stripeMat);
      stRoof.position.set(sx, 1.215, -0.18);
      const stDeck = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.014, 0.56), matteStripeMat);
      stDeck.position.set(sx, 0.968, -1.84);
      stDeck.rotation.x = -0.05;
      const stTail = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.12, 0.014), new THREE.MeshBasicMaterial({ color: 0x9aa2a4 }));
      stTail.position.set(sx, 0.855, -2.148);
      stripeMeshes.push(stHood, stRoof, stDeck, stTail);
      bodyTilt.add(stHood, stRoof, stDeck, stTail);
      exteriorRoofParts.push(stRoof);
    });

    // Crisp wide matte-black rear ducktail lip spoiler
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.055, 0.17), darkTrimMat);
    spoiler.position.set(0, 0.94, -2.07);
    spoiler.rotation.x = 0.22;
    bodyTilt.add(spoiler);

    // Recessed dark rear fascia panel + VERONA STRALE 82 lettering
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.31, 0.07), darkTrimMat);
    fascia.position.set(0, 0.62, -2.13);
    bodyTilt.add(fascia);
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.165),
      new THREE.MeshBasicMaterial({ map: createRearFasciaBadge('VERONA', 'STRALE 82') })
    );
    badge.position.set(0, 0.62, -2.172);
    badge.rotation.y = Math.PI;
    bodyTilt.add(badge);

    // PHOTOREALISTIC QUAD ROUND TAILLIGHTS (ribbed glowing concentric red/amber lenses!)
    [-0.75, -0.52, 0.52, 0.75].forEach((tx) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.06, 24), darkTrimMat);
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(tx, 0.62, -2.15);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.098, 24), tailLensMat);
      lens.position.set(tx, 0.62, -2.182);
      lens.rotation.y = Math.PI;
      bodyTilt.add(bezel, lens);
    });

    // Textured ribbed rear bumper + lower cooling vents + Italian plate VR 362 ST
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.15, 0.16), darkTrimMat);
    rBumper.position.set(0, 0.39, -2.14);
    bodyTilt.add(rBumper);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.135), plateMat);
    plate.position.set(0, 0.39, -2.226);
    plate.rotation.y = Math.PI;
    bodyTilt.add(plate);

    // Quad twin chrome exhausts with dark inner bores
    [-0.70, -0.54, 0.54, 0.70].forEach((ex) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.24, 16), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.22, -2.14);
      const bore = new THREE.Mesh(new THREE.CircleGeometry(0.038, 12), new THREE.MeshBasicMaterial({ color: 0x050505 }));
      bore.position.set(ex, 0.22, -2.265);
      bore.rotation.y = Math.PI;
      bodyTilt.add(pipe, bore);
    });

    // Front headlights + chin splitter
    [-0.64, 0.64].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.08), headLightMat);
      hl.position.set(hx, 0.51, 2.13);
      bodyTilt.add(hl);
    });
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.06, 0.22), darkTrimMat);
    splitter.position.set(0, 0.22, 2.12);
    bodyTilt.add(splitter);

    // Sculpted side mirrors
    [-0.92, 0.92].forEach((mx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.12), darkTrimMat);
      m.position.set(mx, 0.87, 0.44);
      bodyTilt.add(m);
    });

    const wheelPositions = [
      { x: 0.91, y: 0.34, z: 1.24, steer: true, r: 0.34, w: 0.26 },
      { x: -0.91, y: 0.34, z: 1.24, steer: true, r: 0.34, w: 0.26 },
      { x: 0.94, y: 0.36, z: -1.24, steer: false, r: 0.36, w: 0.30 },
      { x: -0.94, y: 0.36, z: -1.24, steer: false, r: 0.36, w: 0.30 }
    ];
    wheelPositions.forEach((wp) => {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wp.y, wp.z);
      const rotor = createWheel(wp.r, wp.w, 0xc4cad0, 0xd4a428, 5);
      pivot.add(rotor);
      root.add(pivot);
      wheelPivots.push({ pivot, steer: wp.steer, radius: wp.r });
      wheelRotors.push(rotor);
    });
  } else if (spec.id === 'aureliaGT') {
    // ════════════════════════════════════════════════════════════════
    // 2) AURELIA GT SPYDER — Tapered Lofted Italian Grand Tourer!
    // ════════════════════════════════════════════════════════════════
    const bodyGeo = buildLoftedHull([
      { z: -2.20, wBottom: 0.88, wBelt: 0.96, wRoof: 0.86, yBottom: 0.30, yBelt: 0.72, yRoof: 0.84, bulge: 0.04, roofCrown: 0.02 },
      { z: -1.84, wBottom: 0.94, wBelt: 0.99, wRoof: 0.85, yBottom: 0.28, yBelt: 0.78, yRoof: 0.90, bulge: 0.06, roofCrown: 0.025 },
      { z: -1.28, wBottom: 0.96, wBelt: 1.01, wRoof: 0.81, yBottom: 0.26, yBelt: 0.82, yRoof: 0.96, bulge: 0.08, roofCrown: 0.025 },
      { z: -0.56, wBottom: 0.91, wBelt: 0.94, wRoof: 0.71, yBottom: 0.25, yBelt: 0.82, yRoof: 1.15, bulge: 0.03, roofCrown: 0.04 },
      { z:  0.18, wBottom: 0.90, wBelt: 0.93, wRoof: 0.69, yBottom: 0.25, yBelt: 0.80, yRoof: 1.14, bulge: 0.02, roofCrown: 0.04 },
      { z:  0.76, wBottom: 0.91, wBelt: 0.94, wRoof: 0.80, yBottom: 0.25, yBelt: 0.78, yRoof: 0.82, bulge: 0.04, roofCrown: 0.03 },
      { z:  1.34, wBottom: 0.92, wBelt: 0.96, wRoof: 0.82, yBottom: 0.25, yBelt: 0.72, yRoof: 0.75, bulge: 0.06, roofCrown: 0.025 },
      { z:  2.02, wBottom: 0.85, wBelt: 0.89, wRoof: 0.76, yBottom: 0.24, yBelt: 0.56, yRoof: 0.59, bulge: 0.02, roofCrown: 0.02 },
      { z:  2.26, wBottom: 0.76, wBelt: 0.80, wRoof: 0.68, yBottom: 0.25, yBelt: 0.46, yRoof: 0.49, bulge: 0.01, roofCrown: 0.01 }
    ]);
    const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyTilt.add(bodyMesh);
    exteriorRoofParts.push(bodyMesh);

    const hoodGeo = buildLoftedHull([
      { z: 0.70, wBottom: 0.88, wBelt: 0.90, wRoof: 0.78, yBottom: 0.27, yBelt: 0.76, yRoof: 0.80, crown: 0.025 },
      { z: 2.04, wBottom: 0.82, wBelt: 0.86, wRoof: 0.74, yBottom: 0.25, yBelt: 0.55, yRoof: 0.58, crown: 0.02 }
    ]);
    bodyTilt.add(new THREE.Mesh(hoodGeo, paintMat));

    // Twin hood vents
    [-0.42, 0.42].forEach((vx) => {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.48), carbonMat);
      vent.position.set(vx, 0.74, 1.32);
      vent.rotation.x = 0.16;
      bodyTilt.add(vent);
    });

    // Sleek tapered glass canopy
    const glassShell = new THREE.Mesh(
      buildLoftedHull([
        { z: -0.96, wBottom: 0.78, wBelt: 0.76, wRoof: 0.70, yBottom: 0.90, yBelt: 0.95, yRoof: 0.99 },
        { z: -0.50, wBottom: 0.73, wBelt: 0.71, wRoof: 0.66, yBottom: 0.84, yBelt: 1.00, yRoof: 1.13 },
        { z:  0.14, wBottom: 0.72, wBelt: 0.70, wRoof: 0.65, yBottom: 0.82, yBelt: 1.00, yRoof: 1.12 },
        { z:  0.66, wBottom: 0.78, wBelt: 0.77, wRoof: 0.72, yBottom: 0.80, yBelt: 0.83, yRoof: 0.86 }
      ]),
      glassMat
    );
    bodyTilt.add(glassShell);
    exteriorRoofParts.push(glassShell);

    // Optional racing stripes
    [-0.11, 0.11].forEach((sx) => {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 1.38), stripeMat);
      s1.position.set(sx, 0.82, 1.38);
      s1.rotation.x = 0.15;
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.84), stripeMat);
      s2.position.set(sx, 1.26, -0.18);
      stripeMeshes.push(s1, s2);
      bodyTilt.add(s1, s2);
      exteriorRoofParts.push(s2);
    });

    // Continuous full-width LED light bar + twin sculpted outer rings
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.048, 0.06), tailGlowMat);
    rearBar.position.set(0, 0.69, -2.23);
    bodyTilt.add(rearBar);
    [-0.70, 0.70].forEach((tx) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.019, 10, 24), tailGlowMat);
      ring.position.set(tx, 0.69, -2.245);
      bodyTilt.add(ring);
    });

    // Rear badge & plate
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.145),
      new THREE.MeshBasicMaterial({ map: createRearFasciaBadge('AURELIA', 'GT SPYDER') })
    );
    badge.position.set(0, 0.56, -2.25);
    badge.rotation.y = Math.PI;
    bodyTilt.add(badge);

    // Carbon rear diffuser + fins + quad titanium exhaust tips
    const diff = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 0.26), carbonMat);
    diff.position.set(0, 0.30, -2.18);
    bodyTilt.add(diff);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.24), darkTrimMat);
      fin.position.set(i * 0.22, 0.28, -2.22);
      bodyTilt.add(fin);
    }
    [-0.64, -0.50, 0.50, 0.64].forEach((ex) => {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.20, 14), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(ex, 0.28, -2.28);
      bodyTilt.add(tip);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.135), plateMat);
    plate.position.set(0, 0.43, -2.26);
    plate.rotation.y = Math.PI;
    bodyTilt.add(plate);

    // Slim aero mirrors & front matrix LED blades
    [-1.03, 1.03].forEach((mx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.065, 0.14), carbonMat);
      m.position.set(mx, 0.87, 0.55);
      bodyTilt.add(m);
    });
    [-0.68, 0.68].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.08), headLightMat);
      hl.position.set(hx, 0.54, 2.21);
      hl.rotation.z = hx > 0 ? 0.10 : -0.10;
      bodyTilt.add(hl);
    });

    const wpArr = [
      { x: 0.96, y: 0.35, z: 1.32, steer: true, r: 0.35, w: 0.27 },
      { x: -0.96, y: 0.35, z: 1.32, steer: true, r: 0.35, w: 0.27 },
      { x: 0.98, y: 0.37, z: -1.30, steer: false, r: 0.37, w: 0.32 },
      { x: -0.98, y: 0.37, z: -1.30, steer: false, r: 0.37, w: 0.32 }
    ];
    wpArr.forEach((wp) => {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wp.y, wp.z);
      const rotor = createWheel(wp.r, wp.w, 0x3b4046, 0xd8b21c, 10);
      pivot.add(rotor);
      root.add(pivot);
      wheelPivots.push({ pivot, steer: wp.steer, radius: wp.r });
      wheelRotors.push(rotor);
    });
  } else {
    // ════════════════════════════════════════════════════════════════
    // 3) VALTORTA CORSA EVO — Tapered Lofted Mid-Engine Track Hypercar!
    // ════════════════════════════════════════════════════════════════
    const bodyGeo = buildLoftedHull([
      { z: -2.22, wBottom: 0.94, wBelt: 1.00, wRoof: 0.90, yBottom: 0.24, yBelt: 0.64, yRoof: 0.74, bulge: 0.04, roofCrown: 0.02 },
      { z: -1.78, wBottom: 0.98, wBelt: 1.04, wRoof: 0.88, yBottom: 0.22, yBelt: 0.72, yRoof: 0.82, bulge: 0.06, roofCrown: 0.02 },
      { z: -1.24, wBottom: 1.00, wBelt: 1.05, wRoof: 0.84, yBottom: 0.21, yBelt: 0.76, yRoof: 0.88, bulge: 0.07, roofCrown: 0.02 },
      { z: -0.52, wBottom: 0.95, wBelt: 0.98, wRoof: 0.66, yBottom: 0.21, yBelt: 0.74, yRoof: 1.06, bulge: 0.03, roofCrown: 0.035 }, // fighter-jet pinch!
      { z:  0.22, wBottom: 0.94, wBelt: 0.96, wRoof: 0.64, yBottom: 0.21, yBelt: 0.70, yRoof: 1.05, bulge: 0.02, roofCrown: 0.035 },
      { z:  0.80, wBottom: 0.95, wBelt: 0.98, wRoof: 0.82, yBottom: 0.21, yBelt: 0.66, yRoof: 0.70, bulge: 0.04, roofCrown: 0.02 },
      { z:  1.38, wBottom: 0.95, wBelt: 0.99, wRoof: 0.84, yBottom: 0.21, yBelt: 0.62, yRoof: 0.65, bulge: 0.05, roofCrown: 0.02 },
      { z:  2.08, wBottom: 0.88, wBelt: 0.90, wRoof: 0.78, yBottom: 0.20, yBelt: 0.48, yRoof: 0.50, bulge: 0.02, roofCrown: 0.015 },
      { z:  2.30, wBottom: 0.80, wBelt: 0.82, wRoof: 0.70, yBottom: 0.20, yBelt: 0.36, yRoof: 0.39, bulge: 0.01, roofCrown: 0.01 }
    ]);
    const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyTilt.add(bodyMesh);
    exteriorRoofParts.push(bodyMesh);

    const hoodGeo = buildLoftedHull([
      { z: 0.74, wBottom: 0.90, wBelt: 0.92, wRoof: 0.80, yBottom: 0.23, yBelt: 0.65, yRoof: 0.68, crown: 0.02 },
      { z: 2.12, wBottom: 0.82, wBelt: 0.86, wRoof: 0.74, yBottom: 0.21, yBelt: 0.46, yRoof: 0.48, crown: 0.01 }
    ]);
    bodyTilt.add(new THREE.Mesh(hoodGeo, paintMat));

    const canopy = new THREE.Mesh(
      buildLoftedHull([
        { z: -0.58, wBottom: 0.68, wBelt: 0.65, wRoof: 0.58, yBottom: 0.78, yBelt: 0.92, yRoof: 1.03 },
        { z:  0.18, wBottom: 0.66, wBelt: 0.64, wRoof: 0.56, yBottom: 0.74, yBelt: 0.92, yRoof: 1.02 },
        { z:  0.68, wBottom: 0.76, wBelt: 0.74, wRoof: 0.68, yBottom: 0.70, yBelt: 0.73, yRoof: 0.76 }
      ]),
      glassMat
    );
    bodyTilt.add(canopy);
    exteriorRoofParts.push(canopy);

    // Carbon side intake blades + roof air scoop
    [-0.99, 0.99].forEach((sx) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 1.18), carbonMat);
      blade.position.set(sx, 0.52, -0.45);
      bodyTilt.add(blade);
    });
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.68), carbonMat);
    scoop.position.set(0, 1.15, -0.35);
    bodyTilt.add(scoop);
    exteriorRoofParts.push(scoop);

    // Exposed V10 red cylinder banks under rear deck
    [-0.22, 0.22].forEach((cx) => {
      const bank = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.08, 0.88),
        new THREE.MeshStandardMaterial({ color: 0xb3201b, roughness: 0.32, metalness: 0.65 })
      );
      bank.position.set(cx, 0.86, -1.25);
      bodyTilt.add(bank);
    });

    // Optional front racing stripes
    [-0.14, 0.14].forEach((sx) => {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 1.48), stripeMat);
      s1.position.set(sx, 0.66, 1.42);
      s1.rotation.x = 0.18;
      stripeMeshes.push(s1);
      bodyTilt.add(s1);
    });

    // Towering swan-neck carbon GT rear wing!
    const pylonL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.26), carbonMat);
    pylonL.position.set(0.36, 0.94, -1.86);
    const pylonR = pylonL.clone();
    pylonR.position.x = -0.36;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.045, 0.38), carbonMat);
    wingBlade.position.set(0, 1.16, -1.96);
    wingBlade.rotation.x = 0.14;
    const endL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.46), paintMat);
    endL.position.set(1.04, 1.14, -1.96);
    const endR = endL.clone();
    endR.position.x = -1.04;
    bodyTilt.add(pylonL, pylonR, wingBlade, endL, endR);

    // Razor-thin LED blade taillights + central high-exit twin exhausts
    [-0.64, 0.64].forEach((tx) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.044, 0.06), tailGlowMat);
      blade.position.set(tx, 0.62, -2.26);
      bodyTilt.add(blade);
    });
    const exHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.12), carbonMat);
    exHousing.position.set(0, 0.56, -2.25);
    bodyTilt.add(exHousing);
    [-0.11, 0.11].forEach((ex) => {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.20, 16), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(ex, 0.56, -2.29);
      bodyTilt.add(tip);
    });

    const diff = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 0.32), carbonMat);
    diff.position.set(0, 0.28, -2.18);
    bodyTilt.add(diff);
    for (let i = -3; i <= 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.32), darkTrimMat);
      fin.position.set(i * 0.24, 0.26, -2.22);
      bodyTilt.add(fin);
    }
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.14),
      new THREE.MeshBasicMaterial({ map: createRearFasciaBadge('VALTORTA', 'CORSA EVO') })
    );
    badge.position.set(0, 0.70, -2.255);
    badge.rotation.y = Math.PI;
    bodyTilt.add(badge);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateMat);
    plate.position.set(0, 0.42, -2.285);
    plate.rotation.y = Math.PI;
    bodyTilt.add(plate);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.05, 0.30), carbonMat);
    splitter.position.set(0, 0.18, 2.26);
    bodyTilt.add(splitter);
    [-0.72, 0.72].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.048, 0.08), headLightMat);
      hl.position.set(hx, 0.46, 2.24);
      bodyTilt.add(hl);
    });

    const wpArr = [
      { x: 1.00, y: 0.34, z: 1.34, steer: true, r: 0.34, w: 0.28 },
      { x: -1.00, y: 0.34, z: 1.34, steer: true, r: 0.34, w: 0.28 },
      { x: 1.03, y: 0.38, z: -1.32, steer: false, r: 0.38, w: 0.34 },
      { x: -1.03, y: 0.38, z: -1.32, steer: false, r: 0.38, w: 0.34 }
    ];
    wpArr.forEach((wp) => {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wp.y, wp.z);
      const rotor = createWheel(wp.r, wp.w, 0x24282e, 0x2cb7c9, 8);
      pivot.add(rotor);
      root.add(pivot);
      wheelPivots.push({ pivot, steer: wp.steer, radius: wp.r });
      wheelRotors.push(rotor);
    });
  }

  // Forward headlights + red rear bounce light (ONLY on player car to prevent 30+ dynamic lights lagging low-end PCs!)
  const headSpotL = enableLights ? new THREE.SpotLight(0xfff1d2, 24, 68, Math.PI * 0.22, 0.55, 1.4) : null;
  const headSpotR = enableLights ? new THREE.SpotLight(0xfff1d2, 24, 68, Math.PI * 0.22, 0.55, 1.4) : null;
  const tailLight = enableLights ? new THREE.PointLight(0xff2210, 2.4, 9, 2) : null;
  if (enableLights) {
    headSpotL.position.set(0.66, 0.62, 2.15);
    headSpotL.target.position.set(0.3, -0.35, 22);
    headSpotR.position.set(-0.66, 0.62, 2.15);
    headSpotR.target.position.set(-0.3, -0.35, 22);
    tailLight.position.set(0, 0.54, -2.72);
    bodyTilt.add(headSpotL, headSpotL.target, headSpotR, headSpotR.target, tailLight);
  }

  // Skip building heavy cockpit interior & windshield shaders on ambient traffic/AI cars!
  const cockpit = enableLights ? buildCockpitInterior(spec) : null;
  if (cockpit) {
    cockpit.grp.visible = false;
    bodyTilt.add(cockpit.grp);
  }

  // Co-driver / Passenger slot (toggled & styled live from Garage/Pause!)
  let passengerObj = createPassenger(customization.passenger || 'none', spec.cockpitPos, enableLights);
  bodyTilt.add(passengerObj.root);

  function setPassenger(styleId) {
    bodyTilt.remove(passengerObj.root);
    passengerObj = createPassenger(styleId, spec.cockpitPos, enableLights);
    bodyTilt.add(passengerObj.root);
  }

  stripeMeshes.forEach((m) => { m.visible = showStripes; });

  function setCustomization({ color, finish, stripes }) {
    if (color) paintMat.color.set(color);
    if (finish && PAINT_FINISHES[finish]) {
      const f = PAINT_FINISHES[finish];
      paintMat.metalness = f.metalness;
      paintMat.roughness = f.roughness;
      paintMat.clearcoat = f.clearcoat;
      paintMat.clearcoatRoughness = f.clearcoatRoughness;
      paintMat.needsUpdate = true;
    }
    if (stripes !== undefined) {
      stripeMeshes.forEach((m) => { m.visible = stripes; });
    }
  }

  function setBraking(braking) {
    tailGlowMat.emissiveIntensity = braking ? 7.2 : 3.2;
    tailInnerMat.emissiveIntensity = braking ? 5.5 : 2.0;
    tailLensMat.emissiveIntensity = braking ? 4.4 : 1.9;
    if (tailLight) tailLight.intensity = braking ? 7.5 : 2.4;
  }

  function setHeadlights(on) {
    if (headSpotL) headSpotL.intensity = on ? 24 : 0;
    if (headSpotR) headSpotR.intensity = on ? 24 : 0;
    headLightMat.emissiveIntensity = on ? 4.5 : 0.4;
  }

  function setCockpitVisible(isFirstPerson) {
    if (cockpit) cockpit.grp.visible = isFirstPerson;
    exteriorRoofParts.forEach((m) => { m.visible = !isFirstPerson; });
  }

  let wheelSpinAngle = 0;
  let lastClusterTime = 0;
  function updateAnimation(dt, { speedMs, steerAngle, pitch, roll, rpm, gear, braking, time, rainIntensity }) {
    bodyTilt.rotation.x = pitch;
    bodyTilt.rotation.z = roll;

    wheelSpinAngle += (speedMs / 0.35) * dt;
    wheelPivots.forEach((wp, i) => {
      if (wp.steer) wp.pivot.rotation.y = steerAngle;
      wheelRotors[i].rotation.x = wheelSpinAngle;
    });

    passengerObj.update(time, roll, pitch);

    if (cockpit && cockpit.grp.visible) {
      cockpit.wheelPivot.rotation.z = -steerAngle * 3.5;
      // Animate manual gear shifter leaning into gate!
      const gx = gear === -1 ? 0.24 : gear === 0 ? 0 : ((gear % 2 === 1 ? -0.18 : 0.18));
      const gz = gear === 0 ? 0 : (gear <= 2 ? 0.22 : gear <= 4 ? 0.0 : -0.22);
      cockpit.shifterPivot.rotation.z = THREE.MathUtils.lerp(cockpit.shifterPivot.rotation.z, gx, Math.min(1, dt * 12));
      cockpit.shifterPivot.rotation.x = THREE.MathUtils.lerp(cockpit.shifterPivot.rotation.x, gz, Math.min(1, dt * 12));

      cockpit.rainGlassMat.uniforms.uTime.value = time;
      cockpit.rainGlassMat.uniforms.uRain.value = rainIntensity;
      if (rainIntensity > 0.08) {
        const freq = 1.6 + rainIntensity * 2.2;
        const sweep = (Math.sin(time * freq) * 0.5 + 0.5) * 1.48 - 0.15;
        cockpit.wiperL.rotation.z = sweep;
        cockpit.wiperR.rotation.z = sweep;
      } else {
        cockpit.wiperL.rotation.z = -0.15;
        cockpit.wiperR.rotation.z = -0.15;
      }
      // Throttle 512x140 canvas GPU texture upload to ~10 Hz (eliminates huge cockpit lag!)
      if (time - lastClusterTime > 0.095) {
        lastClusterTime = time;
        const gLabel = gear === -1 ? 'R' : gear === 0 ? 'N' : gear;
        cockpit.cluster.draw(Math.abs(speedMs) * 2.23694, rpm, spec.redlineRpm, gLabel, braking);
      }
    }
  }

  return {
    spec,
    root,
    bodyTilt,
    paintMat,
    cockpit,
    setCustomization,
    setPassenger,
    setBraking,
    setHeadlights,
    setCockpitVisible,
    updateAnimation
  };
}
