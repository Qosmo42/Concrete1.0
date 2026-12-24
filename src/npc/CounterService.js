import * as THREE from 'three';

// 汤锅水汽。一个批次，十二团柔边气流在顶点着色器里展开，不逐帧构建贴图或更新顶点。
export function steamPlume(lib) {
  const count = 12,
    pos = [],
    seeds = [];
  for (let i = 0; i < count; i++) {
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(x, y, 0);
      seeds.push(i / count);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNight: lib.pbrUniforms.uNightFactor,
      uPaint: lib.pbrUniforms.uPbrMix,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float phase;
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float t = fract(uTime * .57 + phase);
        float angle = 33. * phase + t * 2.;
        vec3 center = vec3(.125*cos(angle) + .16*t*t, .74*t, .092*sin(angle));
        vec4 p = modelViewMatrix * vec4(center, 1.);
        p.xy += position.xy * (.073 + .146*t);
        gl_Position = projectionMatrix * p;
        vUv = position.xy;
        vAlpha = (.19 + .047*cos(angle)) * smoothstep(.0,.14,t) * (1.-smoothstep(.32,1.,t));
      }`,
    fragmentShader: `
      uniform float uNight;
      uniform float uPaint;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float alpha = (1. - smoothstep(.0, 1., dot(vUv,vUv))) * vAlpha * uPaint;
        gl_FragColor = vec4(mix(vec3(.94,.95,1.),vec3(1.,.74,.42),uNight),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'NoodlePotSteam';
  mesh.userData = { walkable: false, obstacle: false, skipAnimeOutline: true };
  mesh.renderOrder = 5;
  return mesh;
}

// 手臂沿原角色骨架运动。熬汤时低头拌粉，抬头看街；糖水摊主收手、转头、招呼来人。
export function counterMotion(sweet) {
  const joints = {
    spine: [0.07, 0, 0],
    neck: [0, 0, 0],
    sL: [-0.48, 0, 0.15],
    eL: [-1.01, 0, 0],
    sR: [-0.56, 0, -0.15],
    eR: [-1.11, 0, 0],
  };
  const def = {
    face: 'happy',
    props: sweet ? [] : ['bowl', 'chopsticks'],
    pose(t) {
      const cycle = t * (sweet ? 0.86 : 0.68);
      const up = THREE.MathUtils.smoothstep(Math.sin(cycle), 0.03, 0.71);
      const stir = Math.sin(t * 3.15);
      joints.spine[0] = 0.12 * (1 - up);
      joints.spine[1] = 0.103 * Math.cos(cycle);
      joints.neck[0] = 0.24 * (1 - up) + up * 0.065 * Math.sin(4 * t);
      joints.neck[1] = 0.39 * Math.sin(cycle * 1.46);
      if (sweet) {
        joints.sR[0] = -0.47 - 0.13 * stir - 1.04 * up;
        joints.sR[2] = -0.21 - up * (0.75 + 0.26 * stir);
        joints.eR[0] = -0.98 - 0.21 * Math.cos(t * 3.15) - 0.3 * up;
        joints.sL[0] = -0.56 + 0.13 * Math.sin(cycle * 2);
        joints.eL[0] = -0.67;
      } else {
        joints.sL[0] = -0.44 - 0.065 * up;
        joints.sL[1] = -0.46;
        joints.sL[2] = 0;
        joints.eL[0] = -1.29;
        joints.sR[0] = -0.59 - 0.054 * stir - 0.125 * up;
        joints.sR[1] = 0.4 + 0.065 * Math.cos(t * 3.15);
        joints.sR[2] = 0;
        joints.eR[0] = -1.72 + 0.068 * stir;
      }
      return joints;
    },
  };
  return { grounded: true, speed: 0, emote: { def, t: 0, w: 1 } };
}

// 道具留在原手骨上。保持左手碗口水平，右手筷尖沿碗内壁打圈，避免跟着肘关节翻碗。
export function servingGrip(actor) {
  const bowl = actor.getObjectByName('PropBowl');
  const sticks = actor.getObjectByName('PropChopsticks');
  if (!bowl || !sticks) return null;
  const up = new THREE.Vector3(0, 1, 0),
    forward = new THREE.Vector3(0, 0, 1);
  const q = new THREE.Quaternion(),
    v = new THREE.Vector3();
  return (time) => {
    bowl.parent.getWorldQuaternion(q);
    bowl.quaternion.setFromUnitVectors(up, v.copy(up).applyQuaternion(q.invert()));
    bowl.localToWorld(v.set(0.033 * Math.cos(time * 3.15), 0.026, 0.033 * Math.sin(time * 3.15)));
    sticks.parent.worldToLocal(v).sub(sticks.position);
    sticks.quaternion.setFromUnitVectors(forward, v.normalize());
  };
}
