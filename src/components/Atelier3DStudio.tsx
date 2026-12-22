import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';

export type MetalChoice = 'champagne' | 'rose' | 'platinum' | 'rhodium';
export type GemChoice = 'diamond' | 'emerald' | 'ruby' | 'sapphire';
export type LightingChoice = 'candlelit' | 'daylight' | 'nocturne';
export type SettingChoice = 'halo' | 'solitaire';
export type CameraPreset = 'atelier' | 'crown' | 'profile';

export interface AtelierSpec {
  metal: MetalChoice;
  gem: GemChoice;
  setting: SettingChoice;
  lighting: LightingChoice;
  engraving: string;
}

interface Atelier3DStudioProps {
  externalPreset?: { metal: MetalChoice; gem: GemChoice } | null;
  onCommissionSpec: (spec: AtelierSpec) => void;
  theme: 'dark' | 'light';
}

const METAL_CONFIG: Record<
  MetalChoice,
  { label: string; color: number; metalness: number; roughness: number; swatch: string }
> = {
  champagne: {
    label: '18K Champagne Gold',
    color: 0xd9b87c,
    metalness: 0.96,
    roughness: 0.14,
    swatch: '#d9b87c',
  },
  rose: {
    label: '18K Rose Vermeil',
    color: 0xd99e90,
    metalness: 0.95,
    roughness: 0.15,
    swatch: '#d99e90',
  },
  platinum: {
    label: 'Satin Platinum',
    color: 0xe6e8ed,
    metalness: 0.98,
    roughness: 0.18,
    swatch: '#e6e8ed',
  },
  rhodium: {
    label: 'Blackened Rhodium',
    color: 0x3b3a42,
    metalness: 0.92,
    roughness: 0.22,
    swatch: '#3b3a42',
  },
};

const GEM_CONFIG: Record<
  GemChoice,
  {
    label: string;
    color: number;
    emissive: number;
    emissiveIntensity: number;
    iridescence: number;
    envIntensity: number;
    swatch: string;
    carat: string;
  }
> = {
  diamond: {
    label: 'D-IF White Diamond',
    color: 0xf7fbff,
    emissive: 0x111722,
    emissiveIntensity: 0.45,
    iridescence: 0.55,
    envIntensity: 3.3,
    swatch: '#eef5ff',
    carat: '2.60 ct',
  },
  emerald: {
    label: 'Colombian Emerald',
    color: 0x056b3e,
    emissive: 0x043d23,
    emissiveIntensity: 0.85,
    iridescence: 0.16,
    envIntensity: 2.1,
    swatch: '#0a7a47',
    carat: '2.95 ct',
  },
  ruby: {
    label: 'Pigeon-Blood Ruby',
    color: 0x8f0620,
    emissive: 0x4d0312,
    emissiveIntensity: 0.9,
    iridescence: 0.14,
    envIntensity: 2.1,
    swatch: '#9c0925',
    carat: '2.80 ct',
  },
  sapphire: {
    label: 'Midnight Sapphire',
    color: 0x0c2882,
    emissive: 0x061957,
    emissiveIntensity: 0.9,
    iridescence: 0.18,
    envIntensity: 2.2,
    swatch: '#1337a6',
    carat: '2.85 ct',
  },
};

const LIGHTING_CONFIG: Record<
  LightingChoice,
  {
    label: string;
    keyColor: number;
    keyIntensity: number;
    rimColor: number;
    rimIntensity: number;
    bgHex: string;
  }
> = {
  candlelit: {
    label: 'Candlelit Salon',
    keyColor: 0xffdfb0,
    keyIntensity: 2.6,
    rimColor: 0xd99e90,
    rimIntensity: 1.9,
    bgHex: 'radial-gradient(circle at 50% 45%, rgba(201,167,109,0.16), rgba(11,10,12,0.98) 72%)',
  },
  daylight: {
    label: 'Parisian Daylight',
    keyColor: 0xffffff,
    keyIntensity: 2.8,
    rimColor: 0xdbe7ff,
    rimIntensity: 1.7,
    bgHex: 'radial-gradient(circle at 50% 45%, rgba(235,240,255,0.14), rgba(11,10,12,0.98) 72%)',
  },
  nocturne: {
    label: 'Nocturne Rim',
    keyColor: 0xbdd0ff,
    keyIntensity: 2.2,
    rimColor: 0x9e3b68,
    rimIntensity: 2.4,
    bgHex: 'radial-gradient(circle at 50% 45%, rgba(92,28,58,0.26), rgba(11,10,12,0.98) 72%)',
  },
};

const CAMERA_POSITIONS: Record<CameraPreset, THREE.Vector3> = {
  atelier: new THREE.Vector3(3.65, 2.55, 4.45),
  crown: new THREE.Vector3(0.05, 5.4, 1.05),
  profile: new THREE.Vector3(6.1, 0.72, 0.15),
};

export function Atelier3DStudio({
  externalPreset,
  onCommissionSpec,
  theme,
}: Atelier3DStudioProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const [metal, setMetal] = useState<MetalChoice>('champagne');
  const [gem, setGem] = useState<GemChoice>('emerald');
  const [setting, setSetting] = useState<SettingChoice>('halo');
  const [lighting, setLighting] = useState<LightingChoice>('candlelit');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('atelier');
  const [engraving, setEngraving] = useState('SÉLÈNE · MMXXVI');
  const [zoomDistance, setZoomDistance] = useState(1);

  // Sync external preset when jumped from a Signature Piece modal
  useEffect(() => {
    if (externalPreset) {
      setMetal(externalPreset.metal);
      setGem(externalPreset.gem);
    }
  }, [externalPreset]);

  // Refs to live Three.js materials & objects so option changes update smoothly without re-creating WebGL context
  const threeRefs = useRef<{
    metalMat?: THREE.MeshStandardMaterial;
    gemMat?: THREE.MeshPhysicalMaterial;
    haloGroup?: THREE.Group;
    keyLight?: THREE.SpotLight;
    rimLight?: THREE.PointLight;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    targetCamPos?: THREE.Vector3;
    zoomScale: number;
  }>({ zoomScale: 1 });

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();

    const width = host.clientWidth || 640;
    const height = host.clientHeight || 540;
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.copy(CAMERA_POSITIONS.atelier);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    host.appendChild(renderer.domElement);

    // Rich Studio Reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // OrbitControls — zoom disabled so page scroll is NEVER hijacked
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.target.set(0, 0.24, 0);

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambient);

    const keyLight = new THREE.SpotLight(0xffdfb0, 2.6, 20, Math.PI / 5, 0.65);
    keyLight.position.set(4.5, 6.5, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xd99e90, 1.9, 18);
    rimLight.position.set(-4.5, 2.5, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xeef5ff, 1.1, 14);
    fillLight.position.set(0, -3.5, 3);
    scene.add(fillLight);

    // Materials
    const metalMat = new THREE.MeshStandardMaterial({
      color: METAL_CONFIG.champagne.color,
      metalness: METAL_CONFIG.champagne.metalness,
      roughness: METAL_CONFIG.champagne.roughness,
      envMapIntensity: 1.55,
    });

    const gemMat = new THREE.MeshPhysicalMaterial({
      color: GEM_CONFIG.emerald.color,
      metalness: 0.08,
      roughness: 0.02,
      ior: 2.417,
      reflectivity: 1,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: GEM_CONFIG.emerald.iridescence,
      iridescenceIOR: 1.35,
      sheen: 0,
      envMapIntensity: GEM_CONFIG.emerald.envIntensity,
      flatShading: true,
      emissive: GEM_CONFIG.emerald.emissive,
      emissiveIntensity: GEM_CONFIG.emerald.emissiveIntensity,
    });

    const haloDiamondMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7fbff,
      metalness: 0.05,
      roughness: 0.02,
      ior: 2.417,
      reflectivity: 1,
      clearcoat: 1,
      envMapIntensity: 3.8,
      flatShading: true,
      emissive: 0x161b26,
      emissiveIntensity: 0.5,
    });

    // Ring Root Group
    const ringGroup = new THREE.Group();
    scene.add(ringGroup);

    // 1. Sculpted Cathedral Band
    const shankGeo = new THREE.TorusGeometry(1.06, 0.11, 36, 96);
    const shank = new THREE.Mesh(shankGeo, metalMat);
    shank.scale.set(1, 1, 1.35);
    ringGroup.add(shank);

    // Inner Comfort-Fit Collar Trim
    const collarGeo = new THREE.TorusGeometry(0.99, 0.025, 16, 80);
    const collar = new THREE.Mesh(collarGeo, metalMat);
    collar.position.z = 0.07;
    ringGroup.add(collar);
    const collarBack = collar.clone();
    collarBack.position.z = -0.07;
    ringGroup.add(collarBack);

    // Cathedral Shoulder Bridges flanking gallery
    for (const dir of [-1, 1]) {
      const shoulderGeo = new THREE.CylinderGeometry(0.055, 0.085, 0.52, 20);
      const shoulder = new THREE.Mesh(shoulderGeo, metalMat);
      shoulder.position.set(dir * 0.34, 1.06, 0);
      shoulder.rotation.z = dir * 0.55;
      ringGroup.add(shoulder);
    }

    // Gallery Basket Seat
    const basketGeo = new THREE.CylinderGeometry(0.42, 0.25, 0.26, 24, 1, true);
    const basketMat = metalMat.clone();
    basketMat.side = THREE.DoubleSide;
    const basket = new THREE.Mesh(basketGeo, metalMat);
    basket.position.y = 1.24;
    ringGroup.add(basket);

    // 6 Delicate Claw Prongs clasping the stone
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const radius = 0.43;
      const prongGeo = new THREE.CylinderGeometry(0.024, 0.036, 0.44, 12);
      const prong = new THREE.Mesh(prongGeo, metalMat);
      prong.position.set(
        Math.cos(angle) * radius,
        1.42,
        Math.sin(angle) * radius
      );
      prong.rotation.z = -Math.cos(angle) * 0.22;
      prong.rotation.x = Math.sin(angle) * 0.22;
      ringGroup.add(prong);

      const tipGeo = new THREE.SphereGeometry(0.028, 12, 12);
      const tip = new THREE.Mesh(tipGeo, metalMat);
      tip.position.set(
        Math.cos(angle) * (radius - 0.03),
        1.64,
        Math.sin(angle) * (radius - 0.03)
      );
      ringGroup.add(tip);
    }

    // 2. Faceted Brilliant-Cut Center Gemstone (Pavilion + Girdle + Crown)
    const stoneGroup = new THREE.Group();
    stoneGroup.position.y = 1.48;
    ringGroup.add(stoneGroup);

    const facets = 10;
    const pavilionGeo = new THREE.ConeGeometry(0.43, 0.42, facets);
    pavilionGeo.rotateX(Math.PI);
    const pavilion = new THREE.Mesh(pavilionGeo, gemMat);
    pavilion.position.y = -0.14;
    stoneGroup.add(pavilion);

    const girdleGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.05, facets);
    const girdle = new THREE.Mesh(girdleGeo, gemMat);
    girdle.position.y = 0.08;
    stoneGroup.add(girdle);

    const crownGeo = new THREE.CylinderGeometry(0.26, 0.43, 0.16, facets);
    const crown = new THREE.Mesh(crownGeo, gemMat);
    crown.position.y = 0.185;
    stoneGroup.add(crown);

    // 3. Celestial Halo + Micro-Pavé Shoulder Stones Group
    const haloGroup = new THREE.Group();
    ringGroup.add(haloGroup);

    const haloBaseGeo = new THREE.TorusGeometry(0.56, 0.04, 16, 48);
    haloBaseGeo.rotateX(Math.PI / 2);
    const haloBase = new THREE.Mesh(haloBaseGeo, metalMat);
    haloBase.position.y = 1.44;
    haloGroup.add(haloBase);

    const haloCount = 16;
    const microGemGeo = new THREE.OctahedronGeometry(0.055, 0);
    for (let i = 0; i < haloCount; i++) {
      const a = (i / haloCount) * Math.PI * 2;
      const bead = new THREE.Mesh(microGemGeo, haloDiamondMat);
      bead.position.set(Math.cos(a) * 0.56, 1.48, Math.sin(a) * 0.56);
      bead.rotation.set(a, a * 0.5, 0);
      haloGroup.add(bead);
    }

    // Shoulder Micro-Pavé Stones along upper band
    for (const dir of [-1, 1]) {
      for (let j = 1; j <= 5; j++) {
        const theta = Math.PI / 2 - dir * (0.34 + j * 0.12);
        const pave = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.042, 0),
          haloDiamondMat
        );
        pave.position.set(
          Math.cos(theta) * 1.15,
          Math.sin(theta) * 1.15,
          0
        );
        haloGroup.add(pave);
      }
    }

    // 4. Subtle Celestial Orbital Ring & Stardust Motes
    const orbitRingGeo = new THREE.TorusGeometry(1.95, 0.006, 8, 96);
    orbitRingGeo.rotateX(Math.PI / 2.35);
    orbitRingGeo.rotateZ(0.22);
    const orbitRingMat = new THREE.MeshBasicMaterial({
      color: 0xc9a76d,
      transparent: true,
      opacity: 0.25,
    });
    const orbitRing = new THREE.Mesh(orbitRingGeo, orbitRingMat);
    orbitRing.position.y = 0.5;
    scene.add(orbitRing);

    const dustCount = 48;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 1.65 + Math.random() * 1.25;
      dustPositions[i * 3] = Math.cos(angle) * radius;
      dustPositions[i * 3 + 1] = (Math.random() - 0.3) * 2.4;
      dustPositions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xe6cfa2,
      size: 0.035,
      transparent: true,
      opacity: 0.65,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    threeRefs.current = {
      metalMat,
      gemMat,
      haloGroup,
      keyLight,
      rimLight,
      camera,
      controls,
      zoomScale: 1,
    };

    // Pause WebGL render loop when offscreen
    let isVisible = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    io.observe(host);

    const onResize = () => {
      if (!host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isVisible) return;

      const t = clock.getElapsedTime();
      ringGroup.rotation.y += 0.0032;
      ringGroup.position.y = Math.sin(t * 1.15) * 0.045;
      orbitRing.rotation.z = 0.22 + Math.sin(t * 0.4) * 0.05;
      dustPoints.rotation.y -= 0.0012;

      if (threeRefs.current.targetCamPos) {
        const scaled = threeRefs.current.targetCamPos
          .clone()
          .multiplyScalar(threeRefs.current.zoomScale);
        camera.position.lerp(scaled, 0.075);
        if (camera.position.distanceTo(scaled) < 0.04) {
          threeRefs.current.targetCamPos = undefined;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      io.disconnect();
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      controls.dispose();
      pmrem.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Reactive Updates for Metal, Gem, Halo, Lighting, and Camera Preset
  useEffect(() => {
    const r = threeRefs.current;
    if (r.metalMat) {
      const cfg = METAL_CONFIG[metal];
      r.metalMat.color.setHex(cfg.color);
      r.metalMat.metalness = cfg.metalness;
      r.metalMat.roughness = cfg.roughness;
    }
    if (r.gemMat) {
      const cfg = GEM_CONFIG[gem];
      r.gemMat.color.setHex(cfg.color);
      r.gemMat.emissive.setHex(cfg.emissive);
      r.gemMat.emissiveIntensity = cfg.emissiveIntensity;
      r.gemMat.iridescence = cfg.iridescence;
      r.gemMat.envMapIntensity = cfg.envIntensity;
    }
    if (r.haloGroup) {
      r.haloGroup.visible = setting === 'halo';
    }
    if (r.keyLight && r.rimLight) {
      const l = LIGHTING_CONFIG[lighting];
      r.keyLight.color.setHex(l.keyColor);
      r.keyLight.intensity = l.keyIntensity;
      r.rimLight.color.setHex(l.rimColor);
      r.rimLight.intensity = l.rimIntensity;
    }
  }, [metal, gem, setting, lighting]);

  useEffect(() => {
    threeRefs.current.zoomScale = zoomDistance;
    threeRefs.current.targetCamPos = CAMERA_POSITIONS[cameraPreset].clone();
  }, [cameraPreset, zoomDistance]);

  const handleResetView = () => {
    setZoomDistance(1);
    setCameraPreset('atelier');
    threeRefs.current.targetCamPos = CAMERA_POSITIONS.atelier.clone();
  };

  return (
    <section
      id="atelier-3d"
      ref={containerRef}
      data-nav-theme={theme}
      className="relative overflow-hidden border-y border-[var(--border-subtle)] bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-32"
    >
      {/* Atmospheric Lighting Background */}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-1000"
        style={{
          background:
            theme === 'light'
              ? 'radial-gradient(circle at 50% 45%, rgba(166,124,59,0.08), rgba(246,241,231,0) 72%)'
              : LIGHTING_CONFIG[lighting].bgHex,
        }}
      />

      <div className="relative mx-auto max-w-[1440px] px-6 sm:px-10">
        {/* Header */}
        <div className="mb-12 flex flex-col justify-between gap-6 border-b border-[var(--border-gold)] pb-8 lg:flex-row lg:items-end">
          <div>
            <p className="font-sans-ui mb-3 text-[10px] font-semibold tracking-[0.34em] text-[var(--accent-bright)] uppercase">
              03 / The Digital Atelier
            </p>
            <h2 className="font-serif-editorial text-4xl leading-[1.03] font-light sm:text-6xl">
              Bespoke{' '}
              <span className="italic text-[var(--accent-bright)]">3D Ring Studio</span>
            </h2>
          </div>
          <p className="max-w-md font-sans-ui text-xs leading-relaxed font-light text-[var(--text-secondary)] sm:text-sm">
            Orbit the cathedral setting in real time. Calibrate precious alloy,
            center gemstone provenance, pavé halo architecture, and salon
            illumination.
          </p>
        </div>

        {/* 12-Col Studio Split */}
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Left 7 Cols: Interactive Three.js WebGL Stage (obsidian vitrine preserves diamond fire) */}
          <div className="reticle-frame relative flex min-h-[470px] flex-col justify-between overflow-hidden border border-[var(--border-gold)] bg-[#0b0a0c] shadow-2xl sm:min-h-[560px] lg:col-span-7">
            <div
              className="pointer-events-none absolute inset-0 transition-all duration-1000"
              style={{ background: LIGHTING_CONFIG[lighting].bgHex }}
            />
            <span className="reticle-corner tl" />
            <span className="reticle-corner tr" />
            <span className="reticle-corner bl" />
            <span className="reticle-corner br" />

            {/* Top HUD Strip */}
            <div className="pointer-events-none relative z-10 flex items-center justify-between px-6 pt-5">
              <div>
                <p className="font-sans-ui text-[9px] tracking-[0.3em] text-[#c9a76d] uppercase">
                  Live WebGL Specimen
                </p>
                <p className="font-serif-editorial text-lg font-light text-[#f6f1e7] italic">
                  {GEM_CONFIG[gem].label} · {GEM_CONFIG[gem].carat}
                </p>
              </div>
              <span className="border border-[#c9a76d]/35 bg-[#0b0a0c]/70 px-3 py-1 font-sans-ui text-[9px] tracking-[0.26em] text-[#e6cfa2] uppercase">
                Drag to Orbit 360°
              </span>
            </div>

            {/* 3D Canvas Host */}
            <div
              ref={canvasHostRef}
              data-cursor="ORBIT"
              className="absolute inset-0 z-0 cursor-grab active:cursor-grabbing"
            />

            {/* Bottom HUD Controls: Camera Presets + Safe Zoom Buttons */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-[#0b0a0c]/65 px-5 py-3.5 backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['atelier', '3/4 Atelier'],
                    ['crown', 'Crown Macro'],
                    ['profile', 'Profile'],
                  ] as const
                ).map(([preset, title]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCameraPreset(preset)}
                    className={`rounded-full border px-3 py-1 font-sans-ui text-[9px] font-medium tracking-[0.2em] uppercase transition-all ${
                      cameraPreset === preset
                        ? 'border-[#e6cfa2] bg-[#c9a76d] text-[#0b0a0c]'
                        : 'border-white/15 text-[#bdb19f] hover:border-[#c9a76d]/60 hover:text-[#f6f1e7]'
                    }`}
                  >
                    {title}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomDistance((z) => Math.max(0.7, z - 0.14))}
                  aria-label="Zoom in 3D ring"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-[#e6cfa2] transition-colors hover:border-[#e6cfa2]"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomDistance((z) => Math.min(1.35, z + 0.14))}
                  aria-label="Zoom out 3D ring"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-[#e6cfa2] transition-colors hover:border-[#e6cfa2]"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  aria-label="Reset camera view"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-[#bdb19f] transition-colors hover:border-[#e6cfa2] hover:text-[#e6cfa2]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Tactile Atelier Controls */}
          <div className="flex flex-col justify-between border border-[var(--border-gold)] bg-[var(--bg-surface)]/95 p-6 backdrop-blur-xl transition-colors duration-700 sm:p-8 lg:col-span-5">
            <div className="space-y-6">
              {/* Metal Selector */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-sans-ui text-[10px] font-semibold tracking-[0.28em] text-[var(--accent)] uppercase">
                    01 · Precious Metal
                  </span>
                  <span className="font-serif-editorial text-sm italic text-[var(--accent-bright)]">
                    {METAL_CONFIG[metal].label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {(Object.keys(METAL_CONFIG) as MetalChoice[]).map((key) => {
                    const active = metal === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMetal(key)}
                        className={`flex flex-col items-center gap-2 border p-2.5 transition-all ${
                          active
                            ? 'border-[var(--accent-bright)] bg-[var(--accent)]/15'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 hover:border-[var(--border-gold)]'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rounded-full border border-[var(--border-subtle)] shadow-inner"
                          style={{ backgroundColor: METAL_CONFIG[key].swatch }}
                        />
                        <span className="font-sans-ui text-[9px] tracking-[0.16em] text-[var(--text-primary)] uppercase">
                          {key}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Center Stone */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-sans-ui text-[10px] font-semibold tracking-[0.28em] text-[var(--accent)] uppercase">
                    02 · Center Gemstone
                  </span>
                  <span className="font-serif-editorial text-sm italic text-[var(--accent-bright)]">
                    {GEM_CONFIG[gem].label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {(Object.keys(GEM_CONFIG) as GemChoice[]).map((key) => {
                    const active = gem === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setGem(key)}
                        className={`flex flex-col items-center gap-2 border p-2.5 transition-all ${
                          active
                            ? 'border-[var(--accent-bright)] bg-[var(--accent)]/15'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 hover:border-[var(--border-gold)]'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rotate-45 border border-[var(--border-subtle)]"
                          style={{ backgroundColor: GEM_CONFIG[key].swatch }}
                        />
                        <span className="font-sans-ui text-[9px] tracking-[0.14em] text-[var(--text-primary)] uppercase">
                          {key}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Setting Architecture + Lighting */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <span className="font-sans-ui mb-2 block text-[10px] font-semibold tracking-[0.28em] text-[var(--accent)] uppercase">
                    03 · Setting Cut
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['halo', 'Halo Pavé'],
                        ['solitaire', 'Solitaire'],
                      ] as const
                    ).map(([val, title]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setSetting(val)}
                        className={`border py-2.5 font-sans-ui text-[10px] tracking-[0.18em] uppercase transition-all ${
                          setting === val
                            ? 'border-[var(--accent-bright)] bg-[var(--accent)] font-semibold text-[var(--bg-page)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]'
                        }`}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="font-sans-ui mb-2 block text-[10px] font-semibold tracking-[0.28em] text-[var(--accent)] uppercase">
                    04 · Illumination
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['candlelit', 'Salon'],
                        ['daylight', 'Day'],
                        ['nocturne', 'Night'],
                      ] as const
                    ).map(([val, title]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setLighting(val)}
                        className={`border py-2.5 font-sans-ui text-[9px] tracking-[0.16em] uppercase transition-all ${
                          lighting === val
                            ? 'border-[var(--accent-bright)] bg-[var(--accent)] font-semibold text-[var(--bg-page)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-gold)]'
                        }`}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Inner Band Engraving */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="atelier-engraving"
                    className="font-sans-ui text-[10px] font-semibold tracking-[0.28em] text-[var(--accent)] uppercase"
                  >
                    05 · Inner Band Hallmark
                  </label>
                  <span className="font-serif-editorial text-xs italic text-[var(--text-secondary)]">
                    Complimentary Hand-Engraving
                  </span>
                </div>
                <input
                  id="atelier-engraving"
                  type="text"
                  maxLength={22}
                  value={engraving}
                  onChange={(e) => setEngraving(e.target.value)}
                  className="w-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-4 py-2.5 font-serif-editorial text-lg tracking-[0.12em] text-[var(--accent-bright)] italic focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {/* Commission Action */}
            <div className="mt-8 border-t border-[var(--border-subtle)] pt-6">
              <button
                type="button"
                onClick={() =>
                  onCommissionSpec({
                    metal,
                    gem,
                    setting,
                    lighting,
                    engraving,
                  })
                }
                data-cursor="BOOK"
                className="btn-luxury btn-luxury-adaptive flex w-full items-center justify-center gap-3 border border-[var(--accent)] py-4 font-sans-ui text-[11px] font-semibold tracking-[0.28em] text-[var(--text-primary)] uppercase"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Commission This Configuration</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
