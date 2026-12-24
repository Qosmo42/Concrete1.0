import * as THREE from 'three';
import { songs } from '../game/BuskerScores.js';
import { makeGuitar, onStrings } from './AcousticGuitar.js';

const DOWN = new THREE.Vector3(0, -1, 0);
const delta = new THREE.Vector3(),
  hinge = new THREE.Vector3(),
  tangent = new THREE.Vector3();
const rot = new THREE.Quaternion(),
  palm = new THREE.Quaternion(),
  angle = new THREE.Euler();
const point = new THREE.Vector3();

// 在胸骨局部空间解肩、肘、腕，肘的外展方向由动作指定。只写当前居民骨骼，不改变通用角色原型。
function reach({ shoulder, elbow, hand }, target, px, py, pz, rx, ry, rz) {
  const a = elbow.position.length(),
    b = hand.position.length();
  delta.subVectors(target, shoulder.position);
  const span = THREE.MathUtils.clamp(delta.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
  delta.normalize();
  const along = (a * a - b * b + span * span) / (2 * span);
  tangent.set(px, py, pz);
  tangent.addScaledVector(delta, -tangent.dot(delta)).normalize();
  hinge
    .copy(delta)
    .multiplyScalar(along)
    .addScaledVector(tangent, Math.sqrt(Math.max(0, a * a - along * along)));
  const fore = delta.multiplyScalar(span).sub(hinge).normalize();
  shoulder.quaternion.setFromUnitVectors(DOWN, hinge.normalize());
  rot.setFromUnitVectors(DOWN, fore);
  elbow.quaternion.copy(shoulder.quaternion).invert().multiply(rot);
  palm.setFromEuler(angle.set(rx, ry, rz));
  hand.quaternion.copy(rot).invert().multiply(palm);
}

const chord = [0.497, 0.385, 0.44, 0.348, 0.498, 0.398, 0.466, 0.414];
export function streetMusicians() {
  let geometry;
  function equip(actor, id, material) {
    const score = songs[id];
    if (!score) return null;
    const { chest, armL, armR } = actor.userData.rig;
    geometry ??= makeGuitar();
    const guitar = new THREE.Mesh(geometry, material);
    guitar.name = 'ResidentAcoustic';
    guitar.userData.obstacle = false; // collision-allow-passthrough: 随身乐器包含在居民动态圆内
    guitar.receiveShadow = true;
    chest.add(guitar);
    const body = { hips: [0, 0, 0], spine: [0, 0, 0], neck: [0, 0, 0], tL: [0, 0, 0.085], tR: [0, 0, -0.085] };
    const def = {
      face: 'happy',
      pose(t) {
        const beat = (t / score.step) * Math.PI;
        body.spine[0] = 0.047 + 0.022 * Math.sin(beat);
        body.spine[1] = 0.092 * Math.sin(beat * 0.25);
        body.spine[2] = 0.055 * Math.cos(beat * 0.5);
        body.neck[0] = 0.057 + 0.08 * Math.sin(beat + 0.57);
        body.neck[1] = 0.17 + 0.31 * Math.sin(beat * 0.125);
        body.neck[2] = -0.042 * Math.sin(beat * 0.5);
        return body;
      },
    };
    return {
      def,
      dispose: () => guitar.removeFromParent(),
      play(t, close) {
        guitar.visible = close;
        if (!close) return;
        const n = t / score.step;
        // 每拍分为有摇摆感的两次拨弦，手腕穿过琴弦的时刻与乐谱共用同一时基。
        const pair = n % 2,
          split = 1 + score.swing;
        const phase = pair < split ? pair / split : 1 + (pair - split) / (2 - split);
        const index = Math.floor(n / 8) % score.bars.length;
        const bar = score.bars[index];
        const note = bar[Math.floor((n % 8) + 0.5) % 8];
        const swing = Math.sin(phase * Math.PI);
        const stroke = swing * (note ? 0.063 : 0.033);
        onStrings(point, -0.064, 0.019 - stroke, 0.126 + 0.009 * Math.abs(swing));
        reach(armR, point, -1, 0.51, 0.52, 0, 0.08, 1.05 - 0.33 * swing);
        const change = THREE.MathUtils.smoothstep(n % 8, 7.28, 7.98);
        const fret = THREE.MathUtils.lerp(chord[index], chord[(index + 1) % chord.length], change);
        onStrings(point, fret, -0.05, 0.075);
        reach(armL, point, 0.21, -1, 0.07, -0.51, 0, 3.19 + 0.083 * Math.sin(phase * Math.PI));
      },
    };
  }
  return { equip, dispose: () => geometry?.dispose() };
}

export function cameraGrip(actor) {
  const { armL, armR } = actor.userData.rig;
  const camera = actor.getObjectByName('AvatarHandheld');
  if (!camera) return null;
  const body = { neck: [0, 0, 0.052], spine: [0.04, 0, 0] };
  let lift = 0;
  const def = {
    face: 'happy',
    pose(t) {
      lift = THREE.MathUtils.smoothstep(Math.cos((t - 1.36) * 1.9), -0.86, 0.36);
      body.neck[0] = 0.51 - 0.49 * lift;
      return body;
    },
  };
  const localOffset = new THREE.Vector3();
  const restore = () => {
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
  };
  return {
    def,
    dispose: restore,
    aim(active) {
      if (!active) {
        restore();
        return;
      }
      const y = 0.123 + 0.323 * lift,
        z = 0.43 - 0.166 * lift;
      const pitch = 0.68 * (1 - lift);
      reach(armR, point.set(-0.124, y - 0.028, z - 0.023), -0.44, -1, 0.51, -2.66 + 0.36 * (1 - lift), -0.06, 0.27);
      // 保留原来的相机道具和手骨父子关系，抵消手腕转动，让镜头朝外、取景窗对眼睛。
      const inverse = palm.invert();
      rot.setFromEuler(angle.set(pitch, 0, 0));
      camera.quaternion.copy(inverse).multiply(rot);
      localOffset.set(0, -0.06, 0.058).applyQuaternion(rot);
      camera.position.set(0.075, 0.028, 0.023).sub(localOffset).applyQuaternion(inverse);
      reach(armL, point.set(0.027, y - 0.063, z + 0.006), 0.51, -1, 0.34, -2.74 + 0.4 * (1 - lift), 0.23, -0.44);
    },
  };
}
