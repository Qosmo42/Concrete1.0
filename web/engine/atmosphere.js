// Sky, sun, moon, stars and image-based lighting, all driven by the time of day.

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { sunAt } from '../../src/sun.js';

const tmpA = new THREE.Color(); const tmpB = new THREE.Color();
const mixColor = (out, a, b, k) => out.copy(tmpA.set(a)).lerp(tmpB.set(b), k);

export class Atmosphere {
  constructor(scene, renderer, { center = new THREE.Vector3(), shadowExtent = 30 } = {}) {
    this.scene = scene; this.renderer = renderer; this.center = center;

    this.sky = new Sky();
    this.sky.scale.setScalar(450);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 3; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.0022; u.mieDirectionalG.value = 0.74;
    u.cloudScale.value = 0.0045; u.cloudCoverage.value = 0.35; u.cloudDensity.value = 0.35; u.cloudSpeed.value = 0.00003;
    scene.add(this.sky);

    // Stars: fixed random points on the upper dome, faded in at night.
    const n = 1400; const pos = new Float32Array(n * 3);
    let seed = 1234567;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2; const y = 0.08 + rnd() * 0.92; const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 400, y * 400, Math.sin(th) * r * 400], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(sg, this.starMat);
    scene.add(this.stars);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -shadowExtent; sc.right = shadowExtent; sc.top = shadowExtent; sc.bottom = -shadowExtent;
    sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 3;
    this.sun.target.position.copy(center);
    this.moon = new THREE.DirectionalLight(0x9fb3ff, 0);
    this.moon.position.set(30, 60, 40);
    scene.add(this.hemi, this.sun, this.sun.target, this.moon);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(100);
    this.envSky.material.uniforms = this.sky.material.uniforms; // share parameters
    this.envScene.add(this.envSky);
    this.envTarget = null;
    this.envHour = null;
    this.state = sunAt(17.25);
  }

  setShadowMapSize(size) {
    const s = this.sun.shadow;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    if (s.map) { s.map.dispose(); s.map = null; }
  }

  /** Apply an hour of the day. Returns the sun state (night, golden, …). */
  setHour(hour, { fog } = {}) {
    const st = sunAt(hour);
    this.state = st;
    const [dx, dy, dz] = st.dir;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.set(dx, dy, dz);
    u.showSunDisc.value = st.night > 0.5 ? 0 : 1;
    u.cloudCoverage.value = 0.35;

    // Sun light: warm and low at golden hour, white at noon, off at night.
    this.sun.position.set(this.center.x + dx * 90, Math.max(4, dy * 90), this.center.z + dz * 90);
    mixColor(this.sun.color, '#fff4e5', '#ffb46b', st.golden);
    this.sun.intensity = st.sunIntensity * 1.9;
    this.sun.castShadow = st.night < 0.95;

    this.moon.intensity = 0.55 * st.night;
    this.moon.castShadow = false;

    // Sky/ground bounce.
    mixColor(this.hemi.color, '#cfe3ff', '#ffd9b0', st.golden).lerp(tmpB.set('#3a4a8a'), st.night);
    mixColor(this.hemi.groundColor, '#8a7d6c', '#6b5340', st.golden).lerp(tmpB.set('#151826'), st.night);
    this.hemi.intensity = (1.1 + 0.4 * (1 - st.golden)) * (1 - st.night) + 0.9 * st.night;

    this.starMat.opacity = st.night;
    if (fog) {
      mixColor(fog.color, '#9fb8cf', '#d9a77e', st.golden).lerp(tmpB.set('#141c40'), st.night);
    }
    // The physical sky is HDR-bright, so daytime exposure sits well below 1.
    this.renderer.toneMappingExposure = 0.42 + 0.08 * st.golden + 0.75 * st.night;

    // Reflections: regenerate the environment map when the hour moved enough.
    if (this.envHour === null || Math.abs(this.envHour - st.hour) > 0.2) {
      this.envHour = st.hour;
      const old = this.envTarget;
      this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 500);
      this.scene.environment = this.envTarget.texture;
      this.scene.environmentIntensity = 0.6 * (1 - st.night) + 0.35 * st.night;
      if (old) old.dispose();
    }
    return st;
  }

  tick(t) {
    this.sky.material.uniforms.time.value = t * 0.001;
  }
}
