import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  TRANSLUCENT_LED_ACRYLIC_SPEC,
  TRANSLUCENT_OPTICAL_SPECS,
  calibrateGlbMaterials,
  hasInternalLedHardware,
  setSubtreeCrispReflections,
} from '../src/engine3d/AssetLoader';
import { LAB_CATALOG, materializeLabPreset } from '../src/core/labs';
import { compileNetlist } from '../src/core/netlist';
import { buildPcbFromWorkbench, buildSamplePcbCircuit } from '../src/core/pcb';
import {
  PCB_SOLDERMASK_PALETTES,
  PcbEngine3D,
  computeGlbPinAlignment,
  computeGlbYawOffsetForPads,
  isSmdPad,
  pcbMmToWorldXZ,
  rotateLocalPadMm,
} from '../src/engine3d/PcbEngine3D';
import { StudioEngine } from '../src/engine3d/StudioEngine';

describe('Phase 26–27 — Crystal-Clear Distance Rendering, Selective Clearcoat & Translucent Optical LED PBR', () => {
  it('exposes setCrispEdges/getCrispEdges on StudioEngine, preserves 16x hardware anisotropy, selective glossy clearcoat, and far linear fog', () => {
    // 1. StudioEngine exposes getCrispEdges/setCrispEdges (default true)
    const studio = new StudioEngine();
    expect(studio.getCrispEdges()).toBe(true);
    studio.setCrispEdges(false);
    expect(studio.getCrispEdges()).toBe(false);
    studio.setCrispEdges(true);
    expect(studio.getCrispEdges()).toBe(true);

    // 2. Selective glossy clearcoat & hardware-max 16x texture anisotropy (never capped at 4x!)
    const group = new THREE.Group();
    const mapTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    mapTex.anisotropy = 1;
    mapTex.generateMipmaps = false;

    const ledDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.0025, 8, 6),
      new THREE.MeshStandardMaterial({ name: 'Mat_LED_Dome', color: 0xdc2626 })
    );
    const wimaCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.007, 0.006, 0.003),
      new THREE.MeshStandardMaterial({ name: 'Mat_Cap_Film_WIMA_Red', color: 0xcc2222, map: mapTex })
    );
    const breadboardAbs = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.009, 0.055),
      new THREE.MeshStandardMaterial({ name: 'Mat_Breadboard_ABS', color: 0xd8d4ca })
    );
    group.add(ledDome, wimaCap, breadboardAbs);

    calibrateGlbMaterials(group, { maxAnisotropy: 16, crispReflections: true });
    expect(ledDome.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect((ledDome.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.85, 2);
    expect(wimaCap.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect((wimaCap.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.65, 2);
    expect((wimaCap.material as THREE.MeshPhysicalMaterial).map?.anisotropy).toBe(16);
    expect((wimaCap.material as THREE.MeshPhysicalMaterial).map?.generateMipmaps).toBe(true);
    // Matte breadboard ABS stays fast MeshStandardMaterial (not MeshPhysicalMaterial!)
    expect(breadboardAbs.material).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);

    setSubtreeCrispReflections(group, false);
    expect((ledDome.material as THREE.MeshPhysicalMaterial).clearcoat).toBe(0);
    expect((wimaCap.material as THREE.MeshPhysicalMaterial).clearcoat).toBe(0);

    setSubtreeCrispReflections(group, true);
    expect((ledDome.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.85, 2);

    // 3. Far linear fog guard: WorkbenchEnvironment uses linear Fog(2.5, 9.5), zero FogExp2 near haze!
    const envSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine3d/WorkbenchEnvironment.ts'),
      'utf8'
    );
    expect(envSrc).not.toContain('FogExp2');
    expect(envSrc).toContain('new THREE.Fog(');
    expect(envSrc).toContain('2.5, 9.5');
  });

  it('calibrates dipped ceramic, glossy PVC, brushed aluminum, enameled copper, tinned leads, and translucent optical acrylic 5mm LEDs', () => {
    // 1. Ceramic disc (body + pad-printed face), electrolytic (sleeve + brushed aluminum), toroid (copper + lead + matte core)
    const heroGroup = new THREE.Group();
    const ceramicBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.004, 8, 6),
      new THREE.MeshStandardMaterial({ name: 'Mat_Cap_Ceramic_Body', color: 0xd96a22 })
    );
    const ceramicFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.003, 8),
      new THREE.MeshStandardMaterial({ name: 'Mat_Cap_Ceramic_Face', color: 0xd96a22 })
    );
    const elecSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.016, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Cap_Electrolytic_Sleeve', color: 0x1d4ed8 })
    );
    const alumCan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0048, 0.0048, 0.001, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Aluminum_Can', color: 0xdce2ea })
    );
    const copperCoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.006, 0.001, 6, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Enameled_Copper', color: 0xb85014 })
    );
    const tinnedLead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0003, 0.0003, 0.008, 8),
      new THREE.MeshStandardMaterial({ name: 'Mat_Tinned_Lead', color: 0xcccccc })
    );
    const toroidCore = new THREE.Mesh(
      new THREE.TorusGeometry(0.006, 0.002, 6, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Toroid_Core_Yellow', color: 0xeab308 })
    );
    heroGroup.add(ceramicBody, ceramicFace, elecSleeve, alumCan, copperCoil, tinnedLead, toroidCore);

    calibrateGlbMaterials(heroGroup, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });

    // Dipped ceramic body & face share glossy clearcoat 0.90 and preserve warm terracotta albedo
    for (const mesh of [ceramicBody, ceramicFace]) {
      const m = mesh.material as THREE.MeshPhysicalMaterial;
      expect(m).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(m.roughness).toBeCloseTo(0.18, 2);
      expect(m.metalness).toBeCloseTo(0.0, 2);
      expect(m.clearcoat).toBeCloseTo(0.9, 2);
      expect(m.clearcoatRoughness).toBeCloseTo(0.09, 2);
      expect(m.userData.envBoost).toBeCloseTo(1.35, 2);
      expect(m.color.getHex()).toBe(0xd96a22);
    }

    // Electrolytic PVC sleeve & brushed aluminum can
    const sleeveMat = elecSleeve.material as THREE.MeshPhysicalMaterial;
    expect(sleeveMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(sleeveMat.roughness).toBeCloseTo(0.2, 2);
    expect(sleeveMat.metalness).toBeCloseTo(0.04, 2);
    expect(sleeveMat.clearcoat).toBeCloseTo(0.84, 2);
    expect(sleeveMat.clearcoatRoughness).toBeCloseTo(0.11, 2);
    expect(sleeveMat.userData.envBoost).toBeCloseTo(1.25, 2);

    const alumMat = alumCan.material as THREE.MeshStandardMaterial;
    expect(alumMat).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(alumMat.roughness).toBeCloseTo(0.18, 2);
    expect(alumMat.metalness).toBeCloseTo(0.96, 2);
    expect(alumMat.userData.envBoost).toBeCloseTo(1.35, 2);

    // Enameled copper magnet wire & gleaming tinned leads vs matte toroid core
    const copperMat = copperCoil.material as THREE.MeshPhysicalMaterial;
    expect(copperMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(copperMat.color.getHex()).toBe(0xd85a1a);
    expect(copperMat.roughness).toBeCloseTo(0.16, 2);
    expect(copperMat.metalness).toBeCloseTo(0.94, 2);
    expect(copperMat.clearcoat).toBeCloseTo(0.72, 2);
    expect(copperMat.clearcoatRoughness).toBeCloseTo(0.1, 2);
    expect(copperMat.userData.envBoost).toBeCloseTo(1.42, 2);

    const leadMat = tinnedLead.material as THREE.MeshStandardMaterial;
    expect(leadMat.color.getHex()).toBe(0xe6edf5);
    expect(leadMat.roughness).toBeCloseTo(0.19, 2);
    expect(leadMat.metalness).toBeCloseTo(0.94, 2);
    expect(leadMat.userData.envBoost).toBeCloseTo(1.32, 2);

    expect(toroidCore.material).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);

    // 2. Translucent optical acrylic 5mm LED when internal lead-frame hardware is present
    const ledGroup = new THREE.Group();
    const internalFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.0012, 0.004, 0.0005),
      new THREE.MeshStandardMaterial({ name: 'Mat_LED_Internal', color: 0xcbd5e1 })
    );
    internalFrame.name = 'LED_Internal_Frame';
    const acrylicDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.0025, 12, 8),
      new THREE.MeshStandardMaterial({ name: 'Mat_LED_Dome', color: 0xdc2626 })
    );
    acrylicDome.name = 'LED_Dome';
    ledGroup.add(internalFrame, acrylicDome);

    expect(hasInternalLedHardware(ledGroup)).toBe(true);
    calibrateGlbMaterials(ledGroup, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });

    const domeMat = acrylicDome.material as THREE.MeshPhysicalMaterial;
    expect(domeMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(domeMat.roughness).toBeCloseTo(TRANSLUCENT_LED_ACRYLIC_SPEC.roughness, 2);
    expect(domeMat.clearcoat).toBeCloseTo(1.0, 2);
    expect(domeMat.clearcoatRoughness).toBeCloseTo(0.04, 2);
    expect(domeMat.ior).toBeCloseTo(1.5, 2);
    expect(domeMat.transparent).toBe(true);
    expect(domeMat.opacity).toBeCloseTo(0.68, 2);
    expect(domeMat.depthWrite).toBe(false);
    expect(domeMat.userData.envBoost).toBeCloseTo(1.55, 2);
    expect(domeMat.userData.translucentLedAcrylic).toBe(true);
    expect(acrylicDome.renderOrder).toBeGreaterThanOrEqual(2);
    expect(acrylicDome.receiveShadow).toBe(false);

    // Internal cathode anvil stays opaque silver-steel rendered before the dome
    const anvilMat = internalFrame.material as THREE.MeshStandardMaterial;
    expect(anvilMat.transparent).toBe(false);
    expect(anvilMat.metalness).toBeCloseTo(0.96, 2);
    expect(anvilMat.roughness).toBeCloseTo(0.16, 2);
    expect(internalFrame.renderOrder).toBe(0);

    // Toggling Crisp Edges off preserves LED acrylic translucency while disabling clearcoat
    setSubtreeCrispReflections(ledGroup, false, 1.0);
    expect(domeMat.clearcoat).toBe(0);
    expect(domeMat.transparent).toBe(true);
    expect(domeMat.opacity).toBeCloseTo(0.68, 2);
    setSubtreeCrispReflections(ledGroup, true, 1.0);
    expect(domeMat.clearcoat).toBeCloseTo(1.0, 2);

    // 3. Legacy opaque LED without internal lead-frame stays opaque
    const legacyLed = new THREE.Group();
    const legacyDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.0025, 8, 6),
      new THREE.MeshStandardMaterial({ name: 'Mat_LED_Dome', color: 0xdc2626 })
    );
    legacyLed.add(legacyDome);
    expect(hasInternalLedHardware(legacyLed)).toBe(false);
    calibrateGlbMaterials(legacyLed, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });
    expect((legacyDome.material as THREE.MeshPhysicalMaterial).transparent).toBe(false);
    expect((legacyDome.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.85, 2);
  });

  it('Phase 33: calibrates red-orange glass Zener diode, crystal glass fuse, clear 3-die RGB LED, translucent SG90 servo, PIR Fresnel, and soldermask PCBs', () => {
    // 1. Red-Orange Glass Zener Diode (`Diode_Internal_Core` + `Diode_Body` glass/cathode/marking)
    const zenerGroup = new THREE.Group();
    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0007, 0.0007, 0.003, 12),
      [
        new THREE.MeshStandardMaterial({ name: 'Mat_Zener_CopperSlug', color: 0xd66c3e }),
        new THREE.MeshStandardMaterial({ name: 'Mat_Zener_SiliconDie', color: 0x3b4252 }),
      ]
    );
    coreMesh.name = 'Diode_Internal_Core';

    const glassMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00132, 0.00132, 0.0052, 16),
      new THREE.MeshStandardMaterial({ name: 'Mat_Zener_Glass', color: 0xd92d18, transparent: true, opacity: 0.6 })
    );
    glassMesh.name = 'Diode_Body';

    const cathodeBandMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00134, 0.00134, 0.001, 16),
      new THREE.MeshStandardMaterial({ name: 'Mat_Zener_CathodeBand', color: 0x0d1016 })
    );
    const markingMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00135, 0.00135, 0.002, 16),
      new THREE.MeshStandardMaterial({ name: 'Mat_Zener_Marking', transparent: true, opacity: 1.0 })
    );
    zenerGroup.add(coreMesh, glassMesh, cathodeBandMesh, markingMesh);

    calibrateGlbMaterials(zenerGroup, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });

    const [copperMat, dieMat] = coreMesh.material as THREE.MeshStandardMaterial[];
    expect(coreMesh.renderOrder).toBe(0);
    expect(copperMat).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(copperMat.roughness).toBeCloseTo(0.16, 2);
    expect(copperMat.metalness).toBeCloseTo(0.95, 2);
    expect(copperMat.userData.envBoost).toBeCloseTo(1.45, 2);
    expect(dieMat.roughness).toBeCloseTo(0.22, 2);
    expect(dieMat.metalness).toBeCloseTo(0.86, 2);
    expect(dieMat.userData.envBoost).toBeCloseTo(1.25, 2);

    const zenerGlass = glassMesh.material as THREE.MeshPhysicalMaterial;
    expect(zenerGlass).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(zenerGlass.roughness).toBeCloseTo(TRANSLUCENT_OPTICAL_SPECS.Mat_Zener_Glass.roughness, 2);
    expect(zenerGlass.clearcoat).toBeCloseTo(1.0, 2);
    expect(zenerGlass.clearcoatRoughness).toBeCloseTo(0.03, 2);
    expect(zenerGlass.ior).toBeCloseTo(1.52, 2);
    expect(zenerGlass.transparent).toBe(true);
    expect(zenerGlass.opacity).toBeCloseTo(0.62, 2);
    expect(zenerGlass.depthWrite).toBe(false);
    expect(zenerGlass.userData.envBoost).toBeCloseTo(1.55, 2);
    expect(glassMesh.renderOrder).toBe(2);
    expect(glassMesh.receiveShadow).toBe(false);

    const bandMat = cathodeBandMesh.material as THREE.MeshPhysicalMaterial;
    expect(bandMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(bandMat.clearcoat).toBeCloseTo(0.45, 2);
    expect(bandMat.roughness).toBeCloseTo(0.24, 2);
    expect(bandMat.transparent).toBe(false);

    const markMat = markingMesh.material as THREE.MeshStandardMaterial;
    expect(markMat.alphaTest).toBeCloseTo(0.5, 2);
    expect(markMat.transparent).toBe(false);
    expect(markMat.depthWrite).toBe(true);
    expect(markingMesh.renderOrder).toBe(3);

    // 2. Glass fuse, clear 3-die RGB LED, translucent SG90 servo, frosted PIR Fresnel
    const opticsGroup = new THREE.Group();
    const fuseFilament = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0001, 0.0001, 0.015, 6),
      new THREE.MeshStandardMaterial({ name: 'Mat_Metal_Steel' })
    );
    fuseFilament.name = 'Fuse_Filament';
    const fuseGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0025, 0.0025, 0.014, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Fuse_Glass', transparent: true, opacity: 0.4 })
    );
    fuseGlass.name = 'Fuse_Glass';

    const rgbLedGroup = new THREE.Group();
    const rgbInternal = new THREE.Mesh(
      new THREE.BoxGeometry(0.001, 0.004, 0.001),
      new THREE.MeshStandardMaterial({ name: 'Mat_LED_Internal' })
    );
    rgbInternal.name = 'LED_RGB_Internal';
    const rgbDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.0025, 12, 8),
      new THREE.MeshStandardMaterial({ name: 'Mat_RGB_LED_Dome', transparent: true, opacity: 0.65 })
    );
    rgbDome.name = 'RGB_LED_Dome';
    rgbLedGroup.add(rgbInternal, rgbDome);

    const servoCase = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.022, 0.012),
      new THREE.MeshStandardMaterial({ name: 'Mat_Servo_Blue_Translucent', color: 0x1d4ed8, transparent: true, opacity: 0.78 })
    );
    const pirDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 12, 8),
      new THREE.MeshStandardMaterial({ name: 'Mat_PIR_Fresnel', color: 0xf1f5f9 })
    );
    opticsGroup.add(fuseFilament, fuseGlass, rgbLedGroup, servoCase, pirDome);

    expect(hasInternalLedHardware(rgbLedGroup)).toBe(true);
    calibrateGlbMaterials(opticsGroup, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });

    const fuseMat = fuseGlass.material as THREE.MeshPhysicalMaterial;
    expect(fuseMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(fuseMat.roughness).toBeCloseTo(0.04, 2);
    expect(fuseMat.clearcoat).toBeCloseTo(1.0, 2);
    expect(fuseMat.clearcoatRoughness).toBeCloseTo(0.02, 2);
    expect(fuseMat.ior).toBeCloseTo(1.5, 2);
    expect(fuseMat.transparent).toBe(true);
    expect(fuseMat.opacity).toBeCloseTo(0.34, 2);
    expect(fuseMat.depthWrite).toBe(false);
    expect(fuseGlass.renderOrder).toBe(2);
    expect(fuseFilament.renderOrder).toBe(0);

    const rgbMat = rgbDome.material as THREE.MeshPhysicalMaterial;
    expect(rgbMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(rgbMat.roughness).toBeCloseTo(0.07, 2);
    expect(rgbMat.clearcoat).toBeCloseTo(1.0, 2);
    expect(rgbMat.transparent).toBe(true);
    expect(rgbMat.opacity).toBeCloseTo(0.68, 2);
    expect(rgbMat.depthWrite).toBe(false);
    expect(rgbMat.userData.translucentLedAcrylic).toBe(true);
    expect(rgbDome.renderOrder).toBe(2);

    const servoMat = servoCase.material as THREE.MeshPhysicalMaterial;
    expect(servoMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(servoMat.roughness).toBeCloseTo(0.14, 2);
    expect(servoMat.clearcoat).toBeCloseTo(0.9, 2);
    expect(servoMat.clearcoatRoughness).toBeCloseTo(0.08, 2);
    expect(servoMat.transparent).toBe(true);
    expect(servoMat.opacity).toBeCloseTo(0.78, 2);
    expect(servoCase.renderOrder).toBe(2);

    const pirMat = pirDome.material as THREE.MeshPhysicalMaterial;
    expect(pirMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(pirMat.roughness).toBeCloseTo(0.32, 2);
    expect(pirMat.clearcoat).toBeCloseTo(0.35, 2);
    expect(pirMat.clearcoatRoughness).toBeCloseTo(0.22, 2);

    // 3. Arduino Uno v2 & all 10 upgraded module soldermask PCBs (preserves baked BaseColor/Normal/Roughness maps!)
    const pcbGroup = new THREE.Group();
    const baseTex = new THREE.DataTexture(new Uint8Array([0, 110, 120, 255]), 1, 1);
    const normTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    const mrTex = new THREE.DataTexture(new Uint8Array([0, 90, 0, 255]), 1, 1);
    const pcbNames = [
      'Mat_Uno_PCB_Top',
      'Mat_ESP32_PCB',
      'Mat_Relay_PCB',
      'Mat_HCSR04_PCB',
      'Mat_LCD_PCB',
      'Mat_OLED_PCB',
      'Mat_RC522_PCB',
      'Mat_PIR_PCB',
      'Mat_Soil_PCB',
      'Mat_Buzzer_PCB',
    ];
    const pcbMeshes = pcbNames.map((name) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.0016, 0.03),
        new THREE.MeshStandardMaterial({
          name,
          roughness: 1.0,
          metalness: 0.0,
          map: baseTex,
          normalMap: normTex,
          roughnessMap: mrTex,
        })
      );
      pcbGroup.add(m);
      return m;
    });
    const pcbEdge = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.0016, 0.03),
      new THREE.MeshStandardMaterial({ name: 'Mat_Uno_PCB_Edge', color: 0x6b7c59 })
    );
    const atmegaTop = new THREE.Mesh(
      new THREE.PlaneGeometry(0.03, 0.007),
      new THREE.MeshStandardMaterial({ name: 'Mat_Uno_ATmega_Top', map: baseTex })
    );
    const smdCapTop = new THREE.Mesh(
      new THREE.CircleGeometry(0.003, 12),
      new THREE.MeshStandardMaterial({ name: 'Mat_Uno_SMDCap_Top', map: baseTex })
    );
    const headerLabels = new THREE.Mesh(
      new THREE.PlaneGeometry(0.04, 0.008),
      new THREE.MeshStandardMaterial({ name: 'Mat_Uno_Header_Labels', map: baseTex })
    );
    pcbGroup.add(pcbEdge, atmegaTop, smdCapTop, headerLabels);

    calibrateGlbMaterials(pcbGroup, { envIntensity: 1.0, maxAnisotropy: 16, crispReflections: true });

    for (const pm of pcbMeshes) {
      const mat = pm.material as THREE.MeshPhysicalMaterial;
      expect(mat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(mat.clearcoat).toBeCloseTo(0.55, 2);
      expect(mat.clearcoatRoughness).toBeCloseTo(0.18, 2);
      // Preserves baked textures & roughness multiplier when roughnessMap is present!
      expect(mat.map).toBe(baseTex);
      expect(mat.normalMap).toBe(normTex);
      expect(mat.roughnessMap).toBe(mrTex);
      expect(mat.roughness).toBe(1.0);
      expect(mat.map?.anisotropy).toBe(16);
    }
    // FR-4 fiberglass PCB edge stays matte MeshStandardMaterial
    expect(pcbEdge.material).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect((atmegaTop.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.28, 2);
    expect((smdCapTop.material as THREE.MeshStandardMaterial).metalness).toBeCloseTo(0.92, 2);
    expect((headerLabels.material as THREE.MeshStandardMaterial).map).toBe(baseTex);

    // Toggling Crisp Edges off disables clearcoat while preserving glass/servo translucency!
    setSubtreeCrispReflections(zenerGroup, false, 1.0);
    expect(zenerGlass.clearcoat).toBe(0);
    expect(zenerGlass.transparent).toBe(true);
    expect(zenerGlass.opacity).toBeCloseTo(0.62, 2);
    setSubtreeCrispReflections(zenerGroup, true, 1.0);
    expect(zenerGlass.clearcoat).toBeCloseTo(1.0, 2);
  });

  it('Phase 34: PcbEngine3D enforces lazy-only barrel isolation, exact 2D-to-3D pad parity, 6 soldermask palettes, and auto pin-orientation alignment', () => {
    // 1. Strictly lazy-only: PcbEngine3D must NOT be re-exported from src/engine3d/index.ts!
    const engineBarrel = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine3d/index.ts'),
      'utf8'
    );
    expect(engineBarrel).not.toContain('PcbEngine3D');

    // 2. All 6 soldermask palettes exist with distinct base -> pour -> trace contrast
    const maskKeys = ['green', 'teal', 'blue', 'black', 'red', 'purple'] as const;
    for (const key of maskKeys) {
      const pal = PCB_SOLDERMASK_PALETTES[key];
      expect(pal).toBeDefined();
      expect(pal.maskBase).not.toBe(pal.maskPour);
      expect(pal.maskPour).not.toBe(pal.maskTrace);
      expect(pal.clearcoat).toBeGreaterThan(0.3);
    }

    // 3. Exact 2D mm -> 3D world XZ & clockwise pad rotation parity with Three.js rotation.y = -degToRad(rot)
    expect(pcbMmToWorldXZ(40, 25, 80, 50)).toEqual([0, 0]);
    const [wx0, wz0] = pcbMmToWorldXZ(0, 0, 80, 50);
    expect(wx0).toBeCloseTo(-0.04, 6);
    expect(wz0).toBeCloseTo(-0.025, 6);

    for (const rotDeg of [0, 90, 180, 270] as const) {
      const lx = 5.08;
      const ly = -2.54;
      const [rx, ry] = rotateLocalPadMm(lx, ly, rotDeg);
      const v = new THREE.Vector3(lx, 0, ly).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -THREE.MathUtils.degToRad(rotDeg)
      );
      expect(rx).toBeCloseTo(v.x, 6);
      expect(ry).toBeCloseTo(v.z, 6);
    }

    // 4. Auto GLB yaw alignment for horizontal vs vertical DIP-8 & polarized LED polarity
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/models/asset-manifest.json'), 'utf8')
    );
    const dip8Entry = manifest.assets.ic_dip8;
    const ledEntry = manifest.assets.led_5mm;

    const horizDipFp = {
      id: 'fp-u1',
      sourceComponentId: 'u1',
      catalogId: 'ic-ne555',
      designator: 'U1',
      value: 'NE555',
      partNumber: 'NE555P',
      glbPath: '/models/ic_dip8.glb',
      packageName: 'DIP-8',
      xMm: 40,
      yMm: 25,
      rotationDeg: 0 as const,
      widthMm: 10,
      heightMm: 8,
      courtyardPadMm: 1,
      heightTier: 2 as const,
      isPolarized: true,
      isTwoPinAxial: false,
      polarityNoteFa: '',
      polarityNoteEn: '',
      pads: [
        { id: '1', pinId: '1', pinName: 'GND', localXMm: -3.81, localYMm: 3.81, drillMm: 0.8, diameterMm: 1.6, shape: 'rect' as const, netId: null },
        { id: '2', pinId: '2', pinName: 'TRIG', localXMm: -1.27, localYMm: 3.81, drillMm: 0.8, diameterMm: 1.6, shape: 'circle' as const, netId: null },
        { id: '3', pinId: '3', pinName: 'OUT', localXMm: 1.27, localYMm: 3.81, drillMm: 0.8, diameterMm: 1.6, shape: 'circle' as const, netId: null },
      ],
    };
    expect(computeGlbYawOffsetForPads(horizDipFp, dip8Entry)).toBeCloseTo(0, 5);

    const vertDipFp = {
      ...horizDipFp,
      pads: [
        { id: '1', pinId: '1', pinName: 'GND', localXMm: -3.81, localYMm: -3.81, drillMm: 0.8, diameterMm: 1.6, shape: 'rect' as const, netId: null },
        { id: '2', pinId: '2', pinName: 'TRIG', localXMm: -3.81, localYMm: -1.27, drillMm: 0.8, diameterMm: 1.6, shape: 'circle' as const, netId: null },
        { id: '3', pinId: '3', pinName: 'OUT', localXMm: -3.81, localYMm: 1.27, drillMm: 0.8, diameterMm: 1.6, shape: 'circle' as const, netId: null },
      ],
    };
    expect(computeGlbYawOffsetForPads(vertDipFp, dip8Entry)).toBeCloseTo(-Math.PI * 0.5, 5);

    const ledFp = {
      ...horizDipFp,
      id: 'fp-led1',
      catalogId: 'led-red',
      designator: 'LED1',
      glbPath: '/models/led_5mm.glb',
      pads: [
        { id: 'A', pinId: 'A', pinName: 'Anode (+)', localXMm: -1.27, localYMm: 0, drillMm: 0.8, diameterMm: 1.6, shape: 'rect' as const, netId: null },
        { id: 'K', pinId: 'K', pinName: 'Cathode (-)', localXMm: 1.27, localYMm: 0, drillMm: 0.8, diameterMm: 1.6, shape: 'circle' as const, netId: null },
      ],
    };
    expect(Math.abs(computeGlbYawOffsetForPads(ledFp, ledEntry))).toBeCloseTo(Math.PI, 5);

    // 5. Real @core sample circuits integration (led-driver, zener-regulator, ne555-blinker)
    const pcbEngine = new PcbEngine3D();
    for (const sampleId of ['led-driver', 'zener-regulator', 'ne555-blinker'] as const) {
      const sampleDoc = buildSamplePcbCircuit(sampleId);
      expect(sampleDoc.footprints.length).toBeGreaterThanOrEqual(4);
      pcbEngine.setDocument(sampleDoc);
      pcbEngine.setAssemblyStep(0);
      expect(pcbEngine.getAssemblyStep()).toBe(0);
      pcbEngine.setAssemblyStep(sampleDoc.assemblySteps.length - 1);
      expect(pcbEngine.getAssemblyStep()).toBe(sampleDoc.assemblySteps.length - 1);

      // Every non-empty GLB path in every sample footprint must exist in asset-manifest.json
      for (const fp of sampleDoc.footprints) {
        if (!fp.glbPath) continue;
        const entry = Object.values(manifest.assets).find(
          (a: unknown) => (a as { path?: string }).path === fp.glbPath
        );
        expect(entry, `Missing manifest GLB for ${sampleId}/${fp.designator}: ${fp.glbPath}`).toBeDefined();
      }
    }

    pcbEngine.setTheme('light');
    pcbEngine.setCameraPreset('bottom');
    expect(pcbEngine.getCameraPreset()).toBe('bottom');
    pcbEngine.setShowCopperXray(true);
    expect(pcbEngine.isCopperXrayEnabled()).toBe(true);
    pcbEngine.dispose();
  });

  it('Phase 39: loads all 11 real commercial PCB GLBs with <=0.08mm pin parity, true SMD castellated pads, and zero procedural connector placeholders', () => {
    // 1. Barrel isolation & removal of dead procedural connector box builders in PcbEngine3D.ts
    const engineBarrel = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine3d/index.ts'),
      'utf8'
    );
    expect(engineBarrel).not.toContain('PcbEngine3D');

    const pcbEngineSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine3d/PcbEngine3D.ts'),
      'utf8'
    );
    const removedBuilders = [
      'createProceduralScrewTerminalBlock3D',
      'createProceduralJstXhConnector3D',
      'createProceduralFemaleHeader3D',
      'createProceduralMaleServoHeader3D',
      'computeConnectorAxisFrame',
      'buildProceduralPcbConnector3D',
    ];
    for (const symbol of removedBuilders) {
      expect(pcbEngineSrc, `Dead procedural builder ${symbol} must be removed`).not.toContain(symbol);
    }
    expect(pcbEngineSrc).toContain('AssetLoader.loadSceneClone(fp.glbPath');
    expect(pcbEngineSrc).toContain('PCB_ENIG_SmdPads');
    expect(pcbEngineSrc).not.toContain('/header|hdr|conn/i.test(fp.packageName)');

    // 2. Verify all 11 real commercial PCB GLBs across live Labs #14, #15, #16, #17, #18, #38, #40 at 0/90/180/270°!
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/models/asset-manifest.json'), 'utf8')
    ) as { assets: Record<string, { path?: string; pins?: Array<{ id: string; localTipPos: [number, number, number] }> }> };

    const byGlbPath = new Map<string, (typeof manifest.assets)[string]>();
    for (const entry of Object.values(manifest.assets)) {
      if (entry.path) byGlbPath.set(entry.path, entry);
    }

    const expectedCommercialGlbs = [
      '/models/pcb_atmega328p_dip28.glb',
      '/models/pcb_esp32_wroom32.glb',
      '/models/pcb_relay_srd05.glb',
      '/models/pcb_buzzer_12mm.glb',
      '/models/pcb_kf301_2p.glb',
      '/models/pcb_jst_xh_3p.glb',
      '/models/pcb_jst_xh_4p.glb',
      '/models/pcb_hdr_1x3m.glb',
      '/models/pcb_hdr_1x4f.glb',
      '/models/pcb_hdr_1x8f.glb',
      '/models/pcb_hdr_1x16f.glb',
    ];
    const targetLabIds = [
      'lab-14-esp32-weather-oled',
      'lab-15-arduino-motion-alarm',
      'lab-16-hcsr04-radar-lcd',
      'lab-17-soil-auto-irrigation',
      'lab-18-rfid-door-lock',
      'lab-38-esp32-smart-greenhouse',
      'lab-40-autonomous-smart-lab-capstone',
    ];

    const verifiedCommercialGlbs = new Set<string>();
    let esp32SmdVerified = false;

    for (const labId of targetLabIds) {
      const lab = LAB_CATALOG.find((l) => l.id === labId);
      expect(lab, `Missing curated lab ${labId}`).toBeDefined();
      const snap = materializeLabPreset(lab!.id, lab!.buildPreset());
      const net = compileNetlist({
        modules: snap.modules,
        components: snap.components,
        wires: snap.wires,
        instruments: snap.instruments,
        rigol: snap.rigol,
      });
      const doc = buildPcbFromWorkbench({
        components: snap.components,
        netlist: net,
        psu: snap.psu,
        acSource: snap.acSource,
      });

      for (const fp of doc.footprints) {
        // Zero empty GLB paths anywhere across Phase 39 boards!
        expect(fp.glbPath, `${labId}/${fp.designator} must have a real .glb path`).toMatch(/^\/models\/.+\.glb$/);

        if (!expectedCommercialGlbs.includes(fp.glbPath)) continue;
        const manifestEntry = byGlbPath.get(fp.glbPath) ?? null;
        expect(manifestEntry, `Missing manifest entry for ${fp.glbPath}`).not.toBeNull();

        if (fp.glbPath === '/models/pcb_esp32_wroom32.glb') {
          expect(fp.pads.length).toBe(38);
          expect(fp.pads.every(isSmdPad)).toBe(true);
          esp32SmdVerified = true;
        } else {
          expect(fp.pads.every((p) => !isSmdPad(p))).toBe(true);
        }

        for (const rotDeg of [0, 90, 180, 270] as const) {
          const alignment = computeGlbPinAlignment(
            { ...fp, rotationDeg: rotDeg },
            manifestEntry as unknown as Parameters<typeof computeGlbPinAlignment>[1]
          );
          expect(
            alignment.pinAligned,
            `${labId}/${fp.designator} (${fp.glbPath}) @${rotDeg}° must align`
          ).toBe(true);
          expect(
            alignment.maxErrorM,
            `${labId}/${fp.designator} (${fp.glbPath}) @${rotDeg}° maxErrorM=${alignment.maxErrorM}`
          ).toBeLessThanOrEqual(0.00008);

          // KF301-2P numeric pins must never flip 180° backwards!
          if (fp.glbPath === '/models/pcb_kf301_2p.glb') {
            expect(alignment.yawRad).toBeCloseTo(0, 5);
          }
        }
        verifiedCommercialGlbs.add(fp.glbPath);
      }
    }

    expect(esp32SmdVerified).toBe(true);
    for (const glb of expectedCommercialGlbs) {
      expect(verifiedCommercialGlbs.has(glb), `Commercial PCB GLB not exercised: ${glb}`).toBe(true);
    }
  });
});
