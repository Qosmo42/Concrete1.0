// Physically placed sky: Preetham daylight sky, real stars (to mag 7), Milky Way, planets and a phase-correct Moon.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Astronomy, GEO, siderealDeg } from './sunstudy.js';

const D2R = Math.PI / 180;
const R_STARS = 9000;

function bvToRGB(bv) {
  // Ballesteros-style approximation of star colour from B-V
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  // blackbody to rgb (Tanner Helland approx)
  const T = t / 100; let r, g, b;
  if (T <= 66) { r = 255; g = 99.47 * Math.log(T) - 161.12; b = T <= 19 ? 0 : 138.52 * Math.log(T - 10) - 305.04; }
  else { r = 329.7 * Math.pow(T - 60, -0.1332); g = 288.12 * Math.pow(T - 60, -0.0755); b = 255; }
  const c = x => Math.max(0, Math.min(255, x)) / 255;
  return [c(r), c(g), c(b)];
}
function eqVec(raDeg, decDeg, r = 1) {
  const ra = raDeg * D2R, dec = decDeg * D2R;
  return [r * Math.cos(dec) * Math.cos(ra), r * Math.cos(dec) * Math.sin(ra), r * Math.sin(dec)];
}

export class CelestialSky {
  constructor(scene, data) {
    this.scene = scene;
    // Daylight sky
    this.sky = new Sky(); this.sky.scale.setScalar(20000); this.sky.renderOrder = -20;
    this.sky.material.depthWrite = false; this.sky.material.depthTest = false;
    const u = this.sky.material.uniforms;
    u.turbidity.value = 2.2; u.rayleigh.value = 1.2; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    this.dim = { value: 1 }; this.disc = { value: 1 }; this.nightSky = { value: new THREE.Color(0, 0, 0) };
    const patch = (mat) => { mat.onBeforeCompile = sh => { sh.uniforms.uDim = this.dim; sh.uniforms.uDisc = this.disc; sh.uniforms.uNightSky = this.nightSky; sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uDim;\nuniform float uDisc;\nuniform vec3 uNightSky;\nvoid main() {').replace('* Fex ) * sundisk;', '* Fex ) * sundisk * uDisc;').replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uDim + uNightSky * mix( 1.0, 0.45, clamp( direction.y * 1.6, 0.0, 1.0 ) ), 1.0 );'); }; };
    patch(this.sky.material); this.patchSky = patch;
    scene.add(this.sky);

    // Equatorial frame group (rotated each frame by sidereal time and latitude)
    this.eq = new THREE.Group(); this.eq.matrixAutoUpdate = false; scene.add(this.eq);

    // Stars
    const s = data.stars.data, n = s.length / 4;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = eqVec(s[i * 4], s[i * 4 + 1], R_STARS); pos.set(v, i * 3);
      col.set(bvToRGB(s[i * 4 + 3]), i * 3); mag[i] = s[i * 4 + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uNight: { value: 0 }, uPx: { value: 1 }, uLimit: { value: 6.8 } },
      vertexShader: `attribute float mag; attribute vec3 color; varying vec3 vCol; varying float vA;
        uniform float uNight; uniform float uPx; uniform float uLimit;
        void main(){ vec4 wp = modelMatrix*vec4(position,1.); vec3 d = normalize(wp.xyz - cameraPosition*0.);
          float alt = asin(clamp(d.y,-1.,1.));
          float airmass = 1./max(sin(max(alt,0.01))+0.15*pow(max(alt*57.3+3.885,0.01),-1.253),0.02);
          float m = mag + 0.25*(airmass-1.);
          float b = clamp(1.25 - 0.17*m, 0.03, 1.2);
          vA = b * smoothstep(-0.01,0.03,alt) * uNight * (1.0 - smoothstep(uLimit-0.6, uLimit+0.4, m));
          vCol = mix(vec3(1.), color, 0.55);
          gl_PointSize = uPx * clamp(1.6 + 4.0*b*b, 1.6, 8.0);
          gl_Position = projectionMatrix*viewMatrix*vec4(cameraPosition + d*${R_STARS - 50}.,1.); }`,
      fragmentShader: `varying vec3 vCol; varying float vA; void main(){ vec2 p = gl_PointCoord-0.5; float r = length(p);
          float core = exp(-r*r*20.); float halo = exp(-r*r*6.)*0.22; float a = (core+halo)*vA; if(a<0.003) discard;
          gl_FragColor = vec4(vCol*a, a); }`,
      transparent: false, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(g, this.starMat); this.stars.renderOrder = -15; this.stars.frustumCulled = false;
    this.eq.add(this.stars);

    // Milky Way texture rendered from the d3-celestial outline (5 brightness levels) into an RA/Dec map
    const W = 2048, Hh = 1024, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, Hh);
    const px = (ra, dec) => [(ra / 360) * W, (90 - dec) / 180 * Hh];
    ctx.globalCompositeOperation = 'lighter';
    for (const f of data.milkyway.features) {
      const lvl = +f.id.replace('ol', ''); ctx.fillStyle = `rgba(255,255,255,${0.075 + lvl * 0.01})`;
      for (const poly of f.geometry.coordinates) for (const ring of poly) {
        for (const shift of [-360, 0, 360]) {
          ctx.beginPath(); let prev = null;
          ring.forEach(([ra, dec], i) => { let r = ra + shift; if (prev !== null) { while (r - prev > 180) r -= 360; while (r - prev < -180) r += 360; } prev = r; const [x, y] = px(r, dec); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
          ctx.closePath(); ctx.fill();
        }
      }
    }
    // soften and add dust-lane texture
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = Hh; const g2 = c2.getContext('2d');
    g2.filter = 'blur(7px)'; g2.drawImage(c, 0, 0); g2.filter = 'none';
    const img = g2.getImageData(0, 0, W, Hh), d = img.data; let seed = 3;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < d.length; i += 4) { const k = 0.82 + rnd() * 0.36; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    g2.putImageData(img, 0, 0);
    this._mwCanvas = c2;
    const mwTex = new THREE.CanvasTexture(c2); mwTex.colorSpace = THREE.SRGBColorSpace; mwTex.wrapS = THREE.RepeatWrapping;
    this.mwMat = new THREE.ShaderMaterial({
      uniforms: { tMW: { value: mwTex }, uNight: { value: 0 } },
      vertexShader: `varying vec3 vEq; varying float vAlt; void main(){ vEq = position; vec4 wp = modelMatrix*vec4(position,1.); vAlt = normalize(wp.xyz).y;
        gl_Position = projectionMatrix*viewMatrix*vec4(cameraPosition + normalize(wp.xyz)*${R_STARS - 100}.,1.); }`,
      fragmentShader: `uniform sampler2D tMW; uniform float uNight; varying vec3 vEq; varying float vAlt;
        void main(){ vec3 p = normalize(vEq); float ra = atan(p.y,p.x); if(ra<0.) ra += 6.2831853; float dec = asin(p.z);
          vec2 uv = vec2(ra/6.2831853, 0.5 + dec/3.14159265);
          float v = texture2D(tMW, uv).r;
          float ext = smoothstep(0.0, 0.35, vAlt);
          vec3 c = vec3(0.82,0.86,1.0)*pow(v,1.15)*1.25*uNight*ext;
          gl_FragColor = vec4(c, 1.); }`,
      transparent: false, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    });
    this.mw = new THREE.Mesh(new THREE.SphereGeometry(R_STARS - 100, 96, 48), this.mwMat); this.mw.renderOrder = -16; this.mw.frustumCulled = false;
    this.eq.add(this.mw);

    // Constellation lines (toggle)
    const lp = [];
    for (const f of data.constellations.features) for (const line of f.geometry.coordinates) for (let i = 0; i < line.length - 1; i++) lp.push(...eqVec(line[i][0], line[i][1], R_STARS - 200), ...eqVec(line[i + 1][0], line[i + 1][1], R_STARS - 200));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    this.conMat = new THREE.LineBasicMaterial({ color: 0x6f86b8, transparent: false, blending: THREE.AdditiveBlending, opacity: 0, depthTest: false, depthWrite: false });
    this.constellations = new THREE.LineSegments(lg, this.conMat); this.constellations.renderOrder = -14; this.constellations.frustumCulled = false; this.constellations.visible = false;
    this.eq.add(this.constellations);

    // Planets
    this.planetBodies = ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Mercury'];
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(15), 3));
    pg.setAttribute('mag', new THREE.Float32BufferAttribute(new Float32Array(5), 1));
    pg.setAttribute('color', new THREE.Float32BufferAttribute([1, .97, .9, 1, .95, .85, 1, .7, .55, 1, .92, .75, .95, .9, .85], 3));
    this.planets = new THREE.Points(pg, this.starMat.clone()); this.planets.renderOrder = -15; this.planets.frustumCulled = false;
    this.planets.material.uniforms.uLimit.value = 7; scene.add(this.planets);

    // Moon: shaded sphere lit by the true sun direction
    const mc = document.createElement('canvas'); mc.width = 512; mc.height = 256; const mg = mc.getContext('2d');
    mg.fillStyle = '#c9c6bf'; mg.fillRect(0, 0, 512, 256); seed = 17;
    for (let i = 0; i < 40; i++) { const x = rnd() * 512, y = 40 + rnd() * 176, r = 10 + rnd() * 45; const gr = mg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(70,72,78,0.55)'); gr.addColorStop(1, 'rgba(70,72,78,0)'); mg.fillStyle = gr; mg.fillRect(0, 0, 512, 256); }
    for (let i = 0; i < 400; i++) { const x = rnd() * 512, y = rnd() * 256, r = 1 + rnd() * 4; mg.strokeStyle = 'rgba(255,255,255,0.25)'; mg.beginPath(); mg.arc(x, y, r, 0, 7); mg.stroke(); }
    const mTex = new THREE.CanvasTexture(mc); mTex.colorSpace = THREE.SRGBColorSpace;
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: { tMoon: { value: mTex }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uVis: { value: 1 } },
      vertexShader: `varying vec3 vN; varying vec2 vUv; void main(){ vN = normalize(mat3(modelMatrix)*normal); vUv = uv; gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D tMoon; uniform vec3 uSun; uniform float uVis; varying vec3 vN; varying vec2 vUv;
        void main(){ float l = max(dot(normalize(vN), normalize(uSun)), 0.); vec3 a = texture2D(tMoon, vUv).rgb;
          vec3 c = a*(l*2.6 + 0.012); gl_FragColor = vec4(c*uVis, 1.); }`,
      depthWrite: false, depthTest: false,
    });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.moonMat); this.moon.renderOrder = -12; this.moon.frustumCulled = false;
    scene.add(this.moon);
  }

  setConstellations(on) { this.constellations.visible = on; }

  // date: JS Date (UTC instant). sun: {alt, az}, sunDirWorld: Vector3
  update(date, sun, sunDirWorld, camera, pixelRatio) {
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sunDirWorld);
    const alt = sun.alt;
    // darker sky above Queenstown on clear nights: lower rayleigh slightly as sun sets
    u.rayleigh.value = alt > 0 ? 1.15 : THREE.MathUtils.lerp(1.15, 0.5, Math.min(1, -alt / 12));
    this.sky.position.copy(camera.position);

    const night = THREE.MathUtils.smoothstep(-alt, 4, 16); // 0 in daylight, 1 by astronomical night
    this.night = night;
    this.dim.value = 1.0 - 0.992 * THREE.MathUtils.smoothstep(-alt, 1.5, 15);
    // clear-night airglow: a deep blue that stays readable (brighter toward the horizon) so the night isn't a black void
    this.nightSky.value.setRGB(0.020, 0.032, 0.068).multiplyScalar(THREE.MathUtils.smoothstep(-alt, 2, 12));
    this.starMat.uniforms.uNight.value = night; this.starMat.uniforms.uPx.value = pixelRatio;
    this.mwMat.uniforms.uNight.value = Math.pow(THREE.MathUtils.smoothstep(-alt, 10, 18), 1.5);
    this.conMat.opacity = 0.35 * night;
    this.planets.material.uniforms.uNight.value = THREE.MathUtils.smoothstep(-alt, 1, 9);
    this.planets.material.uniforms.uPx.value = pixelRatio;

    // equatorial -> world rotation for this instant
    const lst = (siderealDeg(date) + GEO.lon) * D2R, phi = GEO.lat * D2R;
    const sL = Math.sin(lst), cL = Math.cos(lst), sP = Math.sin(phi), cP = Math.cos(phi);
    // rows: East, Up, -North  (world x, y, z)
    const E = [-sL, cL, 0];
    const N = [-cL * sP, -sL * sP, cP];
    const U = [cL * cP, sL * cP, sP];
    const m = new THREE.Matrix4().set(
      E[0], E[1], E[2], 0,
      U[0], U[1], U[2], 0,
      -N[0], -N[1], -N[2], 0,
      0, 0, 0, 1);
    this.eq.matrix.copy(m); this.eq.matrixWorldNeedsUpdate = true;
    this.eqMatrix = m;

    // planets
    const obs = new Astronomy.Observer(GEO.lat, GEO.lon, GEO.height);
    const pa = this.planets.geometry.attributes;
    this.planetBodies.forEach((b, i) => {
      const eq = Astronomy.Equator(Astronomy.Body[b], date, obs, true, true);
      const hz = Astronomy.Horizon(date, obs, eq.ra, eq.dec, 'normal');
      const v = new THREE.Vector3(Math.cos(hz.altitude * D2R) * Math.sin(hz.azimuth * D2R), Math.sin(hz.altitude * D2R), -Math.cos(hz.altitude * D2R) * Math.cos(hz.azimuth * D2R)).multiplyScalar(R_STARS - 60);
      pa.position.setXYZ(i, v.x, v.y, v.z);
      const ill = Astronomy.Illumination(Astronomy.Body[b], date); pa.mag.setX(i, ill.mag);
    });
    pa.position.needsUpdate = true; pa.mag.needsUpdate = true;

    // moon
    const meq = Astronomy.Equator(Astronomy.Body.Moon, date, obs, true, true);
    const mhz = Astronomy.Horizon(date, obs, meq.ra, meq.dec, 'normal');
    const md = new THREE.Vector3(Math.cos(mhz.altitude * D2R) * Math.sin(mhz.azimuth * D2R), Math.sin(mhz.altitude * D2R), -Math.cos(mhz.altitude * D2R) * Math.cos(mhz.azimuth * D2R));
    const dist = 8000; this.moon.position.copy(camera.position).addScaledVector(md, dist);
    this.moon.scale.setScalar(dist * Math.tan(0.26 * D2R) * 1.15);
    this.moonMat.uniforms.uSun.value.copy(sunDirWorld);
    this.moonMat.uniforms.uVis.value = THREE.MathUtils.smoothstep(mhz.altitude, -0.5, 1.0) * THREE.MathUtils.lerp(0.35, 1, night);
    this.moonDir = md; this.moonAlt = mhz.altitude;
    this.moonFrac = Astronomy.Illumination(Astronomy.Body.Moon, date).phase_fraction;
  }
}
