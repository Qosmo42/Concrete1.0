import * as THREE from 'three';

export function createAlpineSky(scene, renderer, mapId = 'bosco') {
  const isTokyo = mapId === 'tokyo';
  const skyGeo = new THREE.SphereGeometry(900, 32, 24);
  const sunDir = isTokyo
    ? new THREE.Vector3(-0.35, 0.24, -0.90).normalize()
    : new THREE.Vector3(0.42, 0.34, -0.84).normalize();

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uIsTokyo: { value: isTokyo ? 1.0 : 0.0 },
      uMistDensity: { value: 1.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uIsTokyo;
      uniform float uMistDensity;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Warm golden-olive Italian alpine morning mist vs Tokyo midnight neon-mist twilight!
        vec3 horizon = mix(vec3(0.56, 0.56, 0.48), vec3(0.14, 0.12, 0.24), uIsTokyo);
        vec3 mid = mix(vec3(0.35, 0.39, 0.34), vec3(0.06, 0.07, 0.16), uIsTokyo);
        vec3 zenith = mix(vec3(0.20, 0.25, 0.24), vec3(0.02, 0.03, 0.08), uIsTokyo);

        vec3 col = mix(horizon, mid, pow(h, 0.55));
        col = mix(col, zenith, pow(h, 1.55));

        if (d.y > -0.05) {
          vec2 uv = d.xz / (max(d.y, 0.08) + 0.16) * 1.45;
          float c1 = fbm(uv + vec2(uTime * 0.008, uTime * 0.004));
          float c2 = fbm(uv * 2.1 - vec2(uTime * 0.005, 0.0));
          float cloud = smoothstep(0.32, 0.78, c1 * 0.7 + c2 * 0.3);
          vec3 cloudDark = mix(vec3(0.24, 0.28, 0.30), vec3(0.05, 0.06, 0.12), uIsTokyo);
          vec3 cloudLit = mix(vec3(0.68, 0.67, 0.62), vec3(0.34, 0.18, 0.38), uIsTokyo);
          float sunAlign = pow(max(dot(d, uSunDir), 0.0), 4.0);
          vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.25, 0.85, c2 + sunAlign * 0.45));
          col = mix(col, cloudCol, cloud * smoothstep(0.0, 0.22, h) * 0.78);
        }

        // Warm misty sun break in Italy / subtle cyan-magenta city dome glow in Tokyo!
        float sunAmt = max(dot(d, uSunDir), 0.0);
        if (uIsTokyo < 0.5) {
          col += vec3(0.95, 0.78, 0.52) * pow(sunAmt, 10.0) * 0.36;
          col += vec3(1.0, 0.90, 0.72) * pow(sunAmt, 96.0) * 0.85;
        } else {
          float cityGlow = exp(-abs(d.y) * 5.8);
          float az = sin(atan(d.x, d.z) * 3.0) * 0.5 + 0.5;
          col += mix(vec3(0.08, 0.24, 0.38), vec3(0.36, 0.10, 0.26), az) * cityGlow * 0.65;
          // Subtle moon haze
          col += vec3(0.68, 0.80, 1.0) * pow(sunAmt, 64.0) * 0.42;
        }

        float mistBand = exp(-abs(d.y) * 7.5);
        vec3 mistCol = mix(vec3(0.56, 0.56, 0.48), vec3(0.14, 0.12, 0.22), uIsTokyo);
        col = mix(col, mistCol, mistBand * 0.62 * uMistDensity);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // Distant mountain ridge (Italy) or faint urban horizon silhouette (Tokyo)
  const ridgeGeo = new THREE.CylinderGeometry(720, 740, 260, 64, 1, true);
  const pos = ridgeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const peak = isTokyo
        ? (Math.floor(Math.abs(Math.sin(a * 17.0) * 4)) * 22 + 16)
        : (Math.sin(a * 5.0) * 32 + Math.sin(a * 11.0 + 1.3) * 18 + Math.sin(a * 23.0 + 0.4) * 9 + Math.cos(a * 3.0) * 26);
      pos.setY(i, (isTokyo ? 26 : 42) + peak);
    } else {
      pos.setY(i, -110);
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshBasicMaterial({
    color: isTokyo ? 0x131624 : 0x3b4544,
    side: THREE.BackSide,
    fog: true,
    transparent: true,
    opacity: isTokyo ? 0.85 : 0.72
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  scene.add(ridgeMesh);

  // Iconic distant red-and-white Tokyo Tower silhouette for Japan map!
  let towerGrp = null;
  if (isTokyo) {
    towerGrp = new THREE.Group();
    const tMat = new THREE.MeshStandardMaterial({
      color: 0xff4628,
      emissive: 0xff2a14,
      emissiveIntensity: 1.8,
      roughness: 0.4
    });
    const wMat = new THREE.MeshBasicMaterial({ color: 0xffeef2 });
    const base = new THREE.Mesh(new THREE.ConeGeometry(28, 195, 4), tMat);
    base.position.y = 97;
    const deck1 = new THREE.Mesh(new THREE.BoxGeometry(24, 9, 24), wMat);
    deck1.position.y = 85;
    const deck2 = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 12), wMat);
    deck2.position.y = 148;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.2, 58, 6), wMat);
    spire.position.y = 216;
    towerGrp.add(base, deck1, deck2, spire);
    towerGrp.position.set(-220, -10, -520);
    scene.add(towerGrp);
  }

  function bakeEnvMap() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat));

    const groundBounce = new THREE.Mesh(
      new THREE.SphereGeometry(48, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: skyMat.uniforms.uIsTokyo.value > 0.5 ? 0x101322 : 0x1d281f, side: THREE.BackSide })
    );
    envScene.add(groundBounce);

    const sunCard = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: skyMat.uniforms.uIsTokyo.value > 0.5 ? 0x62e8ff : 0xfff0d0, side: THREE.DoubleSide })
    );
    sunCard.position.copy(sunDir).multiplyScalar(36);
    sunCard.lookAt(0, 0, 0);
    envScene.add(sunCard);

    if (skyMat.uniforms.uIsTokyo.value > 0.5) {
      const pinkCard = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 12),
        new THREE.MeshBasicMaterial({ color: 0xff49a4, side: THREE.DoubleSide })
      );
      pinkCard.position.set(24, 10, -18);
      pinkCard.lookAt(0, 0, 0);
      envScene.add(pinkCard);
    }

    const envRT = pmrem.fromScene(envScene, 0.03);
    scene.environment = envRT.texture;
    pmrem.dispose();
  }
  bakeEnvMap();

  return {
    skyMesh,
    skyMat,
    ridgeMesh,
    sunDir,
    update(time, camPos) {
      skyMat.uniforms.uTime.value = time;
      skyMesh.position.copy(camPos);
      ridgeMesh.position.set(camPos.x, 0, camPos.z);
    }
  };
}
