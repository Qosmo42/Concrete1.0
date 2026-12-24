import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { safeDisposeInstance } from './ProceduralAssetUtils.js';

/**
 * 第一人称手臂（FirstPersonArms）
 *
 * 一对挂在镜头前的「视角手臂」：卫衣袖子 + 袖口 + 手（含拇指），与角色同一套配色与卡通材质。
 * 步行时左右轻晃、跑步时前后摆臂、跳起时手抬高、蹲下时整体下沉；
 * 部分表情动作（挥手 / 鼓掌 / 点赞 / 比耶 / 指路 / 敬礼 / 看手机 / 嗦粉）在第一人称下直接用这双手做。
 * 坐标在镜头空间：+x 右，+y 上，-z 前方。每帧把整组对齐到镜头。
 */

export const FP_GESTURES = new Set(['wave', 'clap', 'thumbsup', 'peace', 'point', 'salute', 'phone', 'slurp']);

function rbox(w, h, d, bevel = 0.3) {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * bevel);
}

export function createFirstPersonArms(materials, look) {
  const toon = (hex) => (materials && materials.createAnimeToonMaterial ? materials.createAnimeToonMaterial(hex) : new THREE.MeshToonMaterial({ color: hex }));
  const sleeveHex = look?.gender === 'female' ? (look.vest ?? look.hoodie) : look.hoodie;
  const M = {
    sleeve: toon(sleeveHex),
    cuff: toon(look.hoodieTrim),
    skin: toon(look.skin),
    dark: toon(0x1b1d22),
    screen: new THREE.MeshBasicMaterial({ color: 0x8fd6ff }),
    bowl: toon(0xf7f3ea),
    soup: toon(0xd9572b),
    noodle: toon(0xf2d49a),
    wood: toon(0xd8b07a),
  };
  const mk = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    return m;
  };

  const group = new THREE.Group();
  group.name = 'FirstPersonArms';

  // 一只手臂：root 放在肘部、指向手腕；hand 组在手腕处
  const makeArm = (side) => {
    const root = new THREE.Group();
    const LEN = 0.3;
    const sleeve = mk(rbox(0.105, 0.1, LEN + 0.05, 0.35), M.sleeve);
    sleeve.position.z = -LEN / 2 + 0.02;
    const cuff = mk(rbox(0.095, 0.09, 0.05, 0.4), M.cuff);
    cuff.position.z = -LEN + 0.01;
    root.add(sleeve, cuff);
    const hand = new THREE.Group();
    hand.position.z = -LEN - 0.02;
    root.add(hand);
    const palm = mk(rbox(0.085, 0.035, 0.1, 0.45), M.skin);
    palm.position.set(0, 0, -0.045);
    const fingers = mk(rbox(0.08, 0.03, 0.06, 0.45), M.skin);
    fingers.position.set(0, -0.006, -0.11);
    fingers.rotation.x = 0.35;
    const thumb = mk(rbox(0.026, 0.026, 0.06, 0.45), M.skin);
    thumb.position.set(-side * 0.045, 0.01, -0.03);
    thumb.rotation.y = side * 0.5;
    hand.add(palm, fingers, thumb);
    group.add(root);
    return { root, hand, fingers, thumb, LEN };
  };
  const R = makeArm(1);
  const L = makeArm(-1);

  // 道具
  const phone = new THREE.Group();
  phone.add(mk(rbox(0.075, 0.145, 0.012, 0.3), M.dark));
  const scr = mk(new THREE.PlaneGeometry(0.064, 0.125), M.screen);
  scr.position.z = 0.0065;
  phone.add(scr);
  phone.position.set(0, 0.03, -0.08);
  phone.rotation.set(-1.25, 0, 0);
  R.hand.add(phone);
  const bowl = new THREE.Group();
  const bw = mk(new THREE.CylinderGeometry(0.1, 0.065, 0.08, 18), M.bowl);
  const soup = mk(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 18), M.soup);
  soup.position.y = 0.034;
  const nd = mk(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 14), M.noodle);
  nd.position.y = 0.04;
  bowl.add(bw, soup, nd);
  bowl.position.set(0.02, 0.06, -0.08);
  L.hand.add(bowl);
  const chop = new THREE.Group();
  for (const dx of [-0.008, 0.008]) {
    const c = mk(new THREE.BoxGeometry(0.007, 0.007, 0.26), M.wood);
    c.position.set(dx, 0, -0.12);
    chop.add(c);
  }
  chop.position.set(0, 0.02, -0.06);
  chop.rotation.x = 0.25;
  R.hand.add(chop);

  // 把手臂从「肘」指向「手腕」
  const _q = new THREE.Quaternion();
  const _f = new THREE.Vector3(0, 0, -1);
  const _d = new THREE.Vector3();
  // 视野（FOV）越宽，同样位置在画面里越小越靠中：按 tan(fov/2) 把手腕的屏幕位置等比放大，手臂长度不变
  let fovK = 1;
  const _w = new THREE.Vector3();
  const _e = new THREE.Vector3();
  const place = (arm, elbow, wrist, handRot) => {
    _w.set(wrist.x * fovK, wrist.y * fovK, wrist.z);
    _e.copy(elbow).sub(wrist).add(_w);
    elbow = _e;
    wrist = _w;
    arm.root.position.copy(elbow);
    _d.subVectors(wrist, elbow).normalize();
    _q.setFromUnitVectors(_f, _d);
    arm.root.quaternion.copy(_q);
    arm.hand.rotation.set(handRot[0], handRot[1], handRot[2]);
  };

  const st = { phase: 0, bob: 0, t: 0, air: 0, crouch: 0, rest: 0 };
  const eR = new THREE.Vector3();
  const wR = new THREE.Vector3();
  const eL = new THREE.Vector3();
  const wL = new THREE.Vector3();
  const pkR = new THREE.Vector3();
  const pkRe = new THREE.Vector3();
  const pkL = new THREE.Vector3();
  const pkLe = new THREE.Vector3();
  // 复用的表情临时向量，避免每帧分配新 Vector3
  const tR = new THREE.Vector3();
  const tRe = new THREE.Vector3();
  const tL = new THREE.Vector3();
  const tLe = new THREE.Vector3();
  const hR = [0.2, 0, -0.35];
  const hL = [0.2, 0, 0.35];

  /**
   * @param {number} dt
   * @param {{speed:number, relaxed?:boolean, grounded:boolean, crouch:number, gesture:string|null, gestureT:number, gestureW:number, parkour?:{state:string,t:number,dur:number,side?:number}|null}} s
   * @param {THREE.Camera} camera
   */
  function update(dt, s, camera) {
    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);
    fovK = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(21)) * 0.82;
    st.t += dt;
    const sp = Math.max(0, s.speed || 0);
    const move = Math.min(1, sp / 1.2);
    const run = THREE.MathUtils.smoothstep(sp, 2.6, 5.5);
    st.phase += dt * (1.6 + run * 1.1) * Math.PI * 2 * Math.max(move, 0.0001);
    st.air += ((s.grounded ? 0 : 1) - st.air) * Math.min(1, dt * 10);
    const ph = st.phase;
    const sway = Math.sin(ph) * 0.018 * move * (1 + run);
    const bob = Math.abs(Math.cos(ph)) * 0.014 * move * (1 + run) + Math.sin(st.t * 1.6) * 0.003;
    const pump = Math.sin(ph) * (0.03 + 0.07 * run) * move;
    const lift = st.air * 0.06 - (s.crouch || 0) * 0.02;

    // 基础姿势：双手在画面下方两侧，前臂斜向前方
    eR.set(0.21 + sway, -0.29 - bob + lift, -0.24 + pump);
    wR.set(0.13 + sway, -0.135 - bob + lift - run * 0.03, -0.47 + pump);
    eL.set(-0.21 + sway, -0.29 - bob + lift, -0.24 - pump);
    wL.set(-0.13 + sway, -0.135 - bob + lift - run * 0.03, -0.47 - pump);
    // 逛岛时自然垂手，给地面指示、台阶和水面留出视线。奔跑、起跳时随步幅抬腕。
    // 随后的手势与翻越仍然插值到原有的世界交互姿势。
    const rest = s.relaxed ? (1 - 0.45 * run) * (1 - 0.8 * st.air) : 0;
    st.rest += (rest - st.rest) * (1 - Math.exp(-13 * dt));
    if (st.rest > 0.001) {
      const drop = st.rest * 0.136;
      const spread = st.rest * 0.057;
      eR.x += spread; wR.x += spread;
      eL.x -= spread; wL.x -= spread;
      eR.y -= drop; wR.y -= drop + pump * st.rest * 0.49;
      eL.y -= drop; wL.y -= drop - pump * st.rest * 0.49;
    }
    hR[0] = 0.2; hR[1] = 0; hR[2] = -0.35;
    hL[0] = 0.2; hL[1] = 0; hL[2] = 0.35;
    phone.visible = false;
    bowl.visible = false;
    chop.visible = false;
    R.thumb.rotation.set(0, 0.5, 0);
    R.fingers.rotation.x = 0.35;
    L.fingers.rotation.x = 0.35;

    const g = s.gesture;
    const w = Math.max(0, Math.min(1, s.gestureW || 0));
    const gt = s.gestureT || 0;
    const pk = s.parkour;
    if (pk && pk.state) {
      const kind = pk.state;
      const p = THREE.MathUtils.clamp((pk.t || 0) / Math.max(0.05, pk.dur || 0.4), 0, 1);
      const side = pk.side && pk.side < 0 ? -1 : 1;
      let pw = 0;
      let pr = hR;
      let pl = hL;
      pkR.copy(wR);
      pkRe.copy(eR);
      pkL.copy(wL);
      pkLe.copy(eL);

      if (kind === 'hang') {
        const hs = Math.sin(st.t * 2.2) * 0.008;
        pw = 1;
        pkRe.set(0.24, -0.14 + hs, -0.22);
        pkR.set(0.15, 0.11 + hs, -0.44);
        pkLe.set(-0.24, -0.14 - hs, -0.22);
        pkL.set(-0.15, 0.11 - hs, -0.44);
        pr = [0.65, 0, -0.14];
        pl = [0.65, 0, 0.14];
        R.fingers.rotation.x = 0.95;
        L.fingers.rotation.x = 0.95;
      } else if (kind === 'mantle') {
        const push = THREE.MathUtils.smoothstep(p, 0, 0.58);
        const rec = THREE.MathUtils.smoothstep(p, 0.68, 1.0);
        pw = 1 - rec;
        const wy = THREE.MathUtils.lerp(0.11, -0.24, push);
        const ey = THREE.MathUtils.lerp(-0.14, -0.34, push);
        const wz = THREE.MathUtils.lerp(-0.44, -0.34, push);
        pkRe.set(0.24 + 0.04 * push, ey, -0.2);
        pkR.set(0.15 + 0.03 * push, wy, wz);
        pkLe.set(-0.24 - 0.04 * push, ey, -0.2);
        pkL.set(-0.15 - 0.03 * push, wy, wz);
        pr = [0.55, 0, -0.18];
        pl = [0.55, 0, 0.18];
        R.fingers.rotation.x = 0.2;
        L.fingers.rotation.x = 0.2;
      } else if (kind === 'vault') {
        const arc = Math.sin(p * Math.PI);
        pw = Math.min(1, arc * 1.35);
        const pressY = THREE.MathUtils.lerp(-0.02, -0.21, p);
        if (side >= 0) {
          pkRe.set(0.22, pressY - 0.14, -0.24);
          pkR.set(0.11, pressY, -0.48);
          pkLe.set(-0.28, -0.26, -0.2);
          pkL.set(-0.22, -0.18, -0.38);
          pr = [0.5, 0, -0.18];
          pl = [0.1, 0, 0.45];
          R.fingers.rotation.x = 0.18;
        } else {
          pkLe.set(-0.22, pressY - 0.14, -0.24);
          pkL.set(-0.11, pressY, -0.48);
          pkRe.set(0.28, -0.26, -0.2);
          pkR.set(0.22, -0.18, -0.38);
          pl = [0.5, 0, 0.18];
          pr = [0.1, 0, -0.45];
          L.fingers.rotation.x = 0.18;
        }
      } else if (kind === 'slide') {
        const enter = THREE.MathUtils.smoothstep(p, 0, 0.14);
        const exit = THREE.MathUtils.smoothstep(p, 0.78, 1.0);
        pw = enter * (1 - exit);
        const shift = 0.04 * side;
        pkRe.set(0.28 + shift, -0.38, -0.2);
        pkR.set(0.23 + shift, -0.26, -0.38);
        pkLe.set(-0.24 + shift, -0.35, -0.22);
        pkL.set(-0.1 + shift, -0.22, -0.42);
        pr = [0.35, 0, -0.55 - 0.1 * side];
        pl = [0.25, 0, 0.5 - 0.1 * side];
      } else if (kind === 'roll') {
        pw = Math.sin(p * Math.PI);
        pkRe.set(0.22, -0.34, -0.18);
        pkR.set(0.08, -0.19, -0.34);
        pkLe.set(-0.22, -0.34, -0.18);
        pkL.set(-0.08, -0.19, -0.34);
        pr = [0.15, 0, -0.85];
        pl = [0.15, 0, 0.85];
        R.fingers.rotation.x = 0.9;
        L.fingers.rotation.x = 0.9;
      } else if (kind === 'wallkick') {
        pw = Math.sin(p * Math.PI);
        pkRe.set(0.28, -0.16, -0.22);
        pkR.set(0.22, 0.04, -0.45);
        pkLe.set(-0.28, -0.16, -0.22);
        pkL.set(-0.22, 0.04, -0.45);
        pr = [0.1, 0, -0.45];
        pl = [0.1, 0, 0.45];
      }

      if (pw > 0.001) {
        wR.lerp(pkR, pw);
        eR.lerp(pkRe, pw);
        wL.lerp(pkL, pw);
        eL.lerp(pkLe, pw);
        hR[0] += (pr[0] - hR[0]) * pw;
        hR[1] += (pr[1] - hR[1]) * pw;
        hR[2] += (pr[2] - hR[2]) * pw;
        hL[0] += (pl[0] - hL[0]) * pw;
        hL[1] += (pl[1] - hL[1]) * pw;
        hL[2] += (pl[2] - hL[2]) * pw;
      }
    } else if (g && w > 0.01) {
      let hr = hR;
      let hl = hL;
      // 默认：不参与的那只手放低到画面外
      tL.set(-0.22, -0.5, -0.3);
      tLe.set(-0.28, -0.6, -0.1);
      tR.copy(wR);
      tRe.copy(eR);
      if (g === 'wave') {
        tRe.set(0.32, -0.12, -0.42);
        tR.set(0.24, 0.1, -0.58);
        hr = [0.0, 0, -0.2 + Math.sin(gt * 11) * 0.55];
        R.fingers.rotation.x = 0;
      } else if (g === 'clap') {
        const c = 0.5 + 0.5 * Math.sin(gt * 15);
        tR.set(0.015 + 0.08 * c, -0.1, -0.46);
        tRe.set(0.22, -0.3, -0.26);
        tL.set(-0.015 - 0.08 * c, -0.1, -0.46);
        tLe.set(-0.22, -0.3, -0.26);
        hr = [0.1, 0, -1.45];
        hl = [0.1, 0, 1.45];
        R.fingers.rotation.x = 0;
        L.fingers.rotation.x = 0;
      } else if (g === 'thumbsup') {
        tR.set(0.07, -0.08, -0.46);
        tRe.set(0.24, -0.3, -0.3);
        hr = [0.2, 0, -1.4];
        R.fingers.rotation.x = 1.4;
        R.thumb.rotation.set(0, Math.PI / 2, 0); // 手掌侧立后拇指朝上
      } else if (g === 'peace') {
        tR.set(0.08, 0.0, -0.46);
        tRe.set(0.25, -0.28, -0.32);
        hr = [-0.9, 0, -0.2];
        R.fingers.rotation.x = 0;
      } else if (g === 'point') {
        tR.set(0.1, -0.06, -0.66);
        tRe.set(0.22, -0.2, -0.36);
        hr = [0, 0, -0.3];
        R.fingers.rotation.x = 0.1;
      } else if (g === 'salute') {
        tR.set(0.16, 0.14, -0.3);
        tRe.set(0.34, -0.06, -0.3);
        hr = [-0.4, 0, -1.2];
        R.fingers.rotation.x = 0;
      } else if (g === 'phone') {
        tR.set(0.04, -0.13, -0.38);
        tRe.set(0.2, -0.32, -0.2);
        hr = [0.25, 0, -0.1];
        phone.visible = true;
        tL.set(-0.03, -0.15, -0.38);
        tLe.set(-0.2, -0.33, -0.2);
        hl = [0.25, 0, 0.1];
      } else if (g === 'slurp') {
        const k = 0.5 + 0.5 * Math.sin(gt * 5);
        tL.set(-0.06, -0.2, -0.42);
        tLe.set(-0.24, -0.36, -0.22);
        hl = [0.0, 0, 0.1];
        bowl.visible = true;
        tR.set(0.08, -0.14 + 0.08 * k, -0.4 + 0.08 * k);
        tRe.set(0.25, -0.32, -0.24);
        hr = [0.3 - 0.4 * k, 0, -0.2];
        chop.visible = true;
      }
      wR.lerp(tR, w);
      eR.lerp(tRe, w);
      wL.lerp(tL, w);
      eL.lerp(tLe, w);
      hR[0] += (hr[0] - hR[0]) * w;
      hR[1] += (hr[1] - hR[1]) * w;
      hR[2] += (hr[2] - hR[2]) * w;
      hL[0] += (hl[0] - hL[0]) * w;
      hL[1] += (hl[1] - hL[1]) * w;
      hL[2] += (hl[2] - hL[2]) * w;
    }
    place(R, eR, wR, hR);
    place(L, eL, wL, hL);
    group.updateMatrixWorld(true);
  }

  function dispose() {
    safeDisposeInstance(group);
  }

  return { group, update, dispose };
}
