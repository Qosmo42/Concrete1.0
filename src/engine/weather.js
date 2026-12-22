import * as THREE from 'three';
import { createSoftParticleTexture } from './textures.js';

export function createWeatherAndParticles(scene) {
  const softTex = createSoftParticleTexture();

  // 1) Falling 3D rain streaks (trimmed for fast low-end rendering!)
  const rainCount = 650;
  const rainPos = new Float32Array(rainCount * 6); // 2 vertices per streak line
  const rainVel = new Float32Array(rainCount);
  const rainSpread = 58;
  const rainHeight = 28;
  for (let i = 0; i < rainCount; i++) {
    const x = (Math.random() - 0.5) * rainSpread;
    const y = Math.random() * rainHeight;
    const z = (Math.random() - 0.5) * rainSpread;
    const len = 0.65 + Math.random() * 0.75;
    rainPos[i * 6] = x;
    rainPos[i * 6 + 1] = y;
    rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x + 0.08;
    rainPos[i * 6 + 4] = y - len;
    rainPos[i * 6 + 5] = z;
    rainVel[i] = 21 + Math.random() * 14;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xc2d0d8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  // 2) Wet tire spray & mist plume particles trailing rear wheels
  const sprayCount = 120;
  const sprayPositions = new Float32Array(sprayCount * 3);
  const sprayLife = new Float32Array(sprayCount);
  const sprayMaxLife = new Float32Array(sprayCount);
  const sprayVel = [];
  for (let i = 0; i < sprayCount; i++) {
    sprayPositions[i * 3 + 1] = -999;
    sprayLife[i] = 0;
    sprayMaxLife[i] = 0.5;
    sprayVel.push(new THREE.Vector3());
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPositions, 3));
  const sprayMat = new THREE.PointsMaterial({
    map: softTex,
    color: 0xc6d6df,
    size: 1.55,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    sizeAttenuation: true
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  scene.add(sprayPoints);

  // 3) Guardrail scrape sparks!
  const sparkCount = 80;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkLife = new Float32Array(sparkCount);
  const sparkVel = [];
  for (let i = 0; i < sparkCount; i++) {
    sparkPositions[i * 3 + 1] = -999;
    sparkLife[i] = 0;
    sparkVel.push(new THREE.Vector3());
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffc84a,
    size: 0.24,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  let sprayIdx = 0;
  let sparkIdx = 0;

  function emitSparks(worldPos, count = 12) {
    for (let i = 0; i < count; i++) {
      const idx = sparkIdx % sparkCount;
      sparkIdx++;
      sparkPositions[idx * 3] = worldPos.x + (Math.random() - 0.5) * 0.2;
      sparkPositions[idx * 3 + 1] = worldPos.y + 0.35 + Math.random() * 0.25;
      sparkPositions[idx * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.2;
      sparkLife[idx] = 0.22 + Math.random() * 0.28;
      sparkVel[idx].set(
        (Math.random() - 0.5) * 6,
        1.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 6
      );
    }
  }

  function update(dt, camPos, rainIntensity, carState) {
    // Update falling rain wrapped seamlessly around camera
    rainMat.opacity = rainIntensity * 0.28;
    rainLines.visible = rainIntensity > 0.02;
    if (rainLines.visible) {
      const arr = rainGeo.attributes.position.array;
      for (let i = 0; i < rainCount; i++) {
        const idx = i * 6;
        const fall = rainVel[i] * dt;
        arr[idx + 1] -= fall;
        arr[idx + 4] -= fall;
        if (arr[idx + 1] < camPos.y - 4) {
          const x = camPos.x + (Math.random() - 0.5) * rainSpread;
          const y = camPos.y + 12 + Math.random() * 18;
          const z = camPos.z + (Math.random() - 0.5) * rainSpread;
          const len = 0.65 + Math.random() * 0.85;
          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
          arr[idx + 3] = x + 0.1;
          arr[idx + 4] = y - len;
          arr[idx + 5] = z;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Spawn wet tire spray behind rear wheels when moving quickly!
    if (carState && Math.abs(carState.speedMs) > 6 && rainIntensity > 0.05) {
      const speedFactor = Math.min(1, (Math.abs(carState.speedMs) - 6) / 36);
      const emitN = Math.ceil((1 + speedFactor * 3.5 + (carState.drifting ? 3 : 0)) * (0.4 + rainIntensity * 0.8));
      for (let k = 0; k < emitN; k++) {
        const idx = sprayIdx % sprayCount;
        sprayIdx++;
        const side = k % 2 === 0 ? 0.92 : -0.92;
        const wx = carState.pos.x - carState.forward.x * 1.65 + carState.right.x * side + (Math.random() - 0.5) * 0.35;
        const wy = carState.pos.y + 0.25 + Math.random() * 0.16;
        const wz = carState.pos.z - carState.forward.z * 1.65 + carState.right.z * side + (Math.random() - 0.5) * 0.35;
        sprayPositions[idx * 3] = wx;
        sprayPositions[idx * 3 + 1] = wy;
        sprayPositions[idx * 3 + 2] = wz;
        sprayLife[idx] = 0.35 + Math.random() * 0.45;
        sprayMaxLife[idx] = sprayLife[idx];
        sprayVel[idx].set(
          -carState.forward.x * (2 + Math.random() * 4) + (Math.random() - 0.5) * 1.8,
          0.9 + Math.random() * 2.2 * speedFactor,
          -carState.forward.z * (2 + Math.random() * 4) + (Math.random() - 0.5) * 1.8
        );
      }
    }

    // Integrate spray particles
    const sArr = sprayGeo.attributes.position.array;
    for (let i = 0; i < sprayCount; i++) {
      if (sprayLife[i] > 0) {
        sprayLife[i] -= dt;
        sArr[i * 3] += sprayVel[i].x * dt;
        sArr[i * 3 + 1] += sprayVel[i].y * dt;
        sArr[i * 3 + 2] += sprayVel[i].z * dt;
        sprayVel[i].y -= 1.2 * dt;
        if (sprayLife[i] <= 0) sArr[i * 3 + 1] = -999;
      }
    }
    sprayGeo.attributes.position.needsUpdate = true;
    sprayMat.opacity = 0.18 + rainIntensity * 0.22;

    // Integrate guardrail sparks
    const spArr = sparkGeo.attributes.position.array;
    for (let i = 0; i < sparkCount; i++) {
      if (sparkLife[i] > 0) {
        sparkLife[i] -= dt;
        spArr[i * 3] += sparkVel[i].x * dt;
        spArr[i * 3 + 1] += sparkVel[i].y * dt;
        spArr[i * 3 + 2] += sparkVel[i].z * dt;
        sparkVel[i].y -= 11.5 * dt;
        if (sparkLife[i] <= 0) spArr[i * 3 + 1] = -999;
      }
    }
    sparkGeo.attributes.position.needsUpdate = true;
  }

  return { update, emitSparks };
}
