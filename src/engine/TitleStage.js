import * as THREE from 'three';

/**
 * 《网上柳州 / LIUZHOU ONLINE》3D 实景航拍标题背景与电影级入场控制器（TitleStage）
 *
 * - 摒弃近景低模角色摆拍，改用实时 3D 百里柳江高空航拍巡礼：
 *   缓慢丝滑巡航飞越文惠桥、风情港音乐喷泉、马鞍山城中半岛、窑埠古镇龙城阁、
 *   303 米地王 CBD 与白沙大桥，配合鼠标轻视差与柔光转场，让主界面一眼震撼；
 * - 标题期间自动隐藏地面玩家/载具，离开标题后按 deployed 状态完整还原；
 * - 对外提供 focusTarget（当前航拍注视点）供 perfManager / detailCuller / 阴影聚焦使用；
 * - 丝滑入场过渡：支持室内公寓柔光切入与室外街景高空俯冲落地，零穿墙零闪跳。
 */

export const TITLE_FOV = 46;
const DEFAULT_PLAY_FOV = 62;
const DEFAULT_PLAY_PITCH = 0.22;
const DEFAULT_PLAY_DIST_FOOT = 4.4;
const DEFAULT_PLAY_DIST_RIDE = 5.9;
const DEFAULT_TRANSITION_DURATION = 0.95;
const SHOT_FADE_HALF_SEC = 0.52;

/**
 * 精选百里柳江 3D 实时航拍巡航镜头列表
 * 画面左侧适当留白给主菜单，中右侧聚焦地标主体与江面天际线
 */
export const AERIAL_SHOTS = Object.freeze([
  Object.freeze({
    id: 'maanshan-peninsula-aerial',
    name: '马鞍山俯瞰 · 壶城九桥全景',
    en: 'MAANSHAN PANORAMA & PENINSULA',
    duration: 15,
    fov: 46,
    startPos: Object.freeze([-540, 232, 1340]),
    endPos: Object.freeze([-290, 214, 1240]),
    startLook: Object.freeze([-210, 24, -40]),
    endLook: Object.freeze([-130, 24, -180]),
  }),
  Object.freeze({
    id: 'yaobu-longcheng-aerial',
    name: '窑埠古镇 · 龙城阁与蟠龙山',
    en: 'YAOBU ANCIENT TOWN & LONGCHENG PAVILION',
    duration: 14,
    fov: 44,
    startPos: Object.freeze([620, 158, -50]),
    endPos: Object.freeze([765, 138, -245]),
    startLook: Object.freeze([1065, 24, -385]),
    endLook: Object.freeze([1095, 28, -315]),
  }),
  Object.freeze({
    id: 'fengqing-wenhui-aerial',
    name: '百里柳江 · 文惠桥与风情港',
    en: 'LIUJIANG WATERFRONT & WENHUI BRIDGE',
    duration: 15,
    fov: 45,
    startPos: Object.freeze([520, 136, 760]),
    endPos: Object.freeze([240, 152, 860]),
    startLook: Object.freeze([-60, 22, 360]),
    endLook: Object.freeze([-220, 28, 280]),
  }),
  Object.freeze({
    id: 'cbd-diwang-aerial',
    name: '城中天际线 · 303 米地王中心',
    en: 'CENTRAL CBD & DIWANG TOWER',
    duration: 14,
    fov: 46,
    startPos: Object.freeze([-170, 238, -45]),
    endPos: Object.freeze([-330, 260, -255]),
    startLook: Object.freeze([-540, 72, -685]),
    endLook: Object.freeze([-515, 98, -795]),
  }),
  Object.freeze({
    id: 'baisha-gate-aerial',
    name: '白沙大桥 · 柳江北湾白帆',
    en: 'BAISHA BRIDGE & NORTHERN BEND',
    duration: 14,
    fov: 46,
    startPos: Object.freeze([375, 118, -3270]),
    endPos: Object.freeze([565, 128, -3425]),
    startLook: Object.freeze([565, 32, -3820]),
    endLook: Object.freeze([508, 38, -3852]),
  }),
]);

/**
 * 兼容旧引用保留的地标列表（默认不再用于主界面出生点选择，仅作调试/导演兼容）
 */
export const SPOTS = Object.freeze([
  Object.freeze({
    id: 'fengqing-port',
    name: '风情港观景台',
    en: 'FENGQINGGANG WATERFRONT',
    district: '城中区 · 滨江上层广场',
    desc: '风情港上层滨江平台，纵览柳江倒影、音乐喷泉、文惠桥与马鞍山天际线',
    spawn: Object.freeze([-466, 448]),
    preferredY: 7.6,
    facingYaw: 1.24,
    backdropTag: '百里柳江 · 音乐喷泉',
  }),
  Object.freeze({
    id: 'yaobu-longcheng',
    name: '窑埠古镇 · 龙城阁',
    en: 'YAOBU LONGCHENG PAVILION',
    district: '鱼峰区 · 窑埠古镇礼仪广场',
    desc: '46 米五重飞檐龙城阁与汉白玉盘龙丹陛，灯火映照东岸古渡',
    spawn: Object.freeze([1095, -336]),
    preferredY: null,
    facingYaw: 1.65,
    backdropTag: '窑埠古渡 · 五重飞檐',
  }),
  Object.freeze({
    id: 'dongmen-gate',
    name: '东门城楼广场',
    en: 'DONGMEN ANCIENT GATE',
    district: '城中区 · 曙光东路古城墙',
    desc: '明代青砖城台与重檐凤翼飞檐城楼，千年古榕掩映老城烟火',
    spawn: Object.freeze([48, 222]),
    preferredY: -1.9,
    facingYaw: -3.05,
    backdropTag: '明代城楼 · 千年古榕',
  }),
  Object.freeze({
    id: 'wuxing-street',
    name: '五星商业步行街',
    en: 'WUXING PEDESTRIAN STREET',
    district: '城中区 · 解放南路商圈',
    desc: '红五角星城雕与五星美食街钢桁架牌坊，大王棕榈林荫大道',
    spawn: Object.freeze([-296.2, 126.8]),
    preferredY: null,
    facingYaw: -2.9124,
    backdropTag: '城中商圈 · 美食牌坊',
  }),
  Object.freeze({
    id: 'maanshan-glass',
    name: '马鞍山玻璃观景台',
    en: 'MAANSHAN SKY GLASS DECK',
    district: '鱼峰区 · 178m 悬挑玻璃栈台',
    desc: '登临 178 米喀斯特主峰玻璃挑台，俯瞰柳江 U 湾与 303 米地王城中天际线',
    spawn: Object.freeze([-292.3, 1420.0]),
    preferredY: 178.6,
    facingYaw: -2.88,
    backdropTag: '峰顶挑台 · 城中全景',
  }),
]);

function smoothstep(x, edge0 = 0, edge1 = 1) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function cubicOut(t) {
  const k = 1 - THREE.MathUtils.clamp(t, 0, 1);
  return 1 - k * k * k;
}

export function createTitleStage({
  engine,
  player,
  collision = null,
  mapCtx = null,
  onSpotChange = null,
  onShotCut = null,
} = {}) {
  if (!engine || !player) {
    throw new Error('[TitleStage] engine and player are required');
  }

  let active = false;
  let transitioning = false;
  let focusMode = 'home'; // 'home' | 'settings'
  let currentSpotIndex = 0;

  // 当前航拍巡航镜头状态
  let shotIndex = 0;
  let shotElapsed = 0;
  let veilAlpha = 0;
  let veilPhase = 'idle'; // 'idle' | 'out' | 'in' | 'enter-out' | 'enter-in'
  let veilTimer = 0;
  let pendingShotIndex = null;
  let enterDoneCb = null;

  // 鼠标微视差（归一化 [-1, 1]）
  let mouseTargetX = 0;
  let mouseTargetY = 0;
  let mouseSmoothX = 0;
  let mouseSmoothY = 0;

  // 室外入场俯冲插值状态
  let transition = null;

  // 相机状态与复用向量
  const curLookAt = new THREE.Vector3();
  const focusTarget = new THREE.Vector3();
  const _startPos = new THREE.Vector3();
  const _endPos = new THREE.Vector3();
  const _startLook = new THREE.Vector3();
  const _endLook = new THREE.Vector3();
  const _tmpPos = new THREE.Vector3();
  const _tmpLook = new THREE.Vector3();
  const _viewDir = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  const spotListeners = new Set();
  if (typeof onSpotChange === 'function') spotListeners.add(onSpotChange);
  const shotCutListeners = new Set();
  if (typeof onShotCut === 'function') shotCutListeners.add(onShotCut);

  // 轻量级柔光转场幕（用于航拍切镜 & 室内公寓无缝切入，保持云白浅色调绝不使用生硬黑屏）
  let veilEl = null;
  function ensureVeilEl() {
    if (veilEl || typeof document === 'undefined') return veilEl;
    veilEl = document.createElement('div');
    veilEl.id = 'lz-title-veil';
    veilEl.style.cssText =
      'position:fixed;inset:0;z-index:27;pointer-events:none;background:radial-gradient(circle at 50% 42%,#ffffff 0%,#e7f3fb 100%);opacity:0;will-change:opacity;';
    document.body.appendChild(veilEl);
    return veilEl;
  }

  function setVeilOpacity(alpha) {
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    if (Math.abs(clamped - veilAlpha) < 0.002 && veilEl) return;
    veilAlpha = clamped;
    const el = ensureVeilEl();
    if (el) {
      el.style.opacity = clamped <= 0.003 ? '0' : clamped.toFixed(3);
    }
  }

  // ---------- 鼠标微视差监听 ----------
  const onPointerMove = (e) => {
    if (!active || transitioning) return;
    const w = Math.max(1, window.innerWidth || 1280);
    const h = Math.max(1, window.innerHeight || 720);
    mouseTargetX = THREE.MathUtils.clamp((e.clientX / w) * 2 - 1, -1, 1);
    mouseTargetY = THREE.MathUtils.clamp((e.clientY / h) * 2 - 1, -1, 1);
  };
  const onPointerLeave = () => {
    mouseTargetX = 0;
    mouseTargetY = 0;
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    if (typeof document !== 'undefined') {
      document.addEventListener('mouseleave', onPointerLeave);
    }
  }

  // ---------- 地形 / 可行走表面辅助 ----------
  function sampleBaseGroundY(x, z) {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return 0;
  }

  function sampleSurfaceY(x, z, refY) {
    let h = sampleBaseGroundY(x, z);
    if (collision && typeof collision.sampleWalkableY === 'function') {
      const surf = collision.sampleWalkableY(x, z, refY, { stepUp: 1.8 });
      if (surf && !surf.inWaterBlocked && Number.isFinite(surf.y)) {
        if (!Number.isFinite(refY) || Math.abs(surf.y - refY) <= 4.0 || surf.y > h) {
          h = surf.y;
        }
      }
    }
    return h;
  }

  function isCameraPosBlocked(x, y, z, refY) {
    const baseGround = sampleBaseGroundY(x, z);
    if (
      collision &&
      typeof collision.isPointInsideAnyBuilding === 'function' &&
      collision.isPointInsideAnyBuilding(x, z, 0.25)
    ) {
      if (!(Number.isFinite(refY) && refY > baseGround + 2.6)) return true;
    }
    return y < sampleSurfaceY(x, z, refY) + 0.35;
  }

  // ---------- 航拍期间隐藏地面主体，避免多余抢镜 ----------
  function setActorsHiddenForAerial(hide) {
    if (hide) {
      if (player.group) player.group.visible = false;
      if (player.bike?.group) player.bike.group.visible = false;
      if (player.car?.group) player.car.group.visible = false;
      if (engine.viewmodelPass) engine.viewmodelPass.enabled = false;
    } else {
      if (player.group) player.group.visible = true;
      if (player.bike?.group) {
        player.bike.group.visible = Boolean(player.bikeState?.deployed);
      }
      if (player.car?.group) {
        const carDeployed = Boolean(player.carState?.deployed);
        player.car.group.visible = carDeployed;
        if (carDeployed) {
          player.placeCarNearPlayer?.({ onlyIfFar: true });
        }
      }
    }
  }

  // ---------- 计算航拍相机位姿 ----------
  function evaluateAerialShot(shot, tNorm, elapsed, outPos, outLook) {
    const u = THREE.MathUtils.clamp(tNorm, 0, 1);
    // 轻柔首尾缓动，让航拍巡航匀速顺滑又不失电影呼吸感
    const glide = 0.72 * u + 0.28 * smoothstep(u, 0, 1);

    _startPos.set(shot.startPos[0], shot.startPos[1], shot.startPos[2]);
    _endPos.set(shot.endPos[0], shot.endPos[1], shot.endPos[2]);
    _startLook.set(shot.startLook[0], shot.startLook[1], shot.startLook[2]);
    _endLook.set(shot.endLook[0], shot.endLook[1], shot.endLook[2]);

    outPos.lerpVectors(_startPos, _endPos, glide);
    outLook.lerpVectors(_startLook, _endLook, glide);

    // 计算相机局部右向用于鼠标轻视差与温和漂移
    _viewDir.subVectors(outLook, outPos).normalize();
    _right.crossVectors(_viewDir, _up).normalize();

    const tSec = Number.isFinite(elapsed) ? elapsed : 0;
    const hoverY = Math.sin(tSec * 0.42) * 2.2;
    const hoverR = Math.cos(tSec * 0.28) * 3.4;

    // 鼠标微视差（克制而有空间纵深）
    const parallaxR = mouseSmoothX * 14.0;
    const parallaxY = -mouseSmoothY * 6.5;

    // 打开设置抽屉时轻微拉远并略偏右，给左侧抽屉腾出更通透的视野
    const settingsShift = focusMode === 'settings' ? 18 : 0;

    outPos.addScaledVector(_right, hoverR + parallaxR - settingsShift);
    outPos.y += hoverY + parallaxY;

    outLook.addScaledVector(_right, parallaxR * 0.35 - settingsShift * 0.4);
    outLook.y += parallaxY * 0.28;
  }

  function applyShotImmediate(index, elapsed = 0) {
    shotIndex = ((index % AERIAL_SHOTS.length) + AERIAL_SHOTS.length) % AERIAL_SHOTS.length;
    shotElapsed = 0;
    const shot = AERIAL_SHOTS[shotIndex];
    const cam = engine.camera;

    evaluateAerialShot(shot, 0, elapsed, _tmpPos, _tmpLook);
    curLookAt.copy(_tmpLook);
    focusTarget.copy(_tmpLook);

    const targetFov = shot.fov || TITLE_FOV;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = targetFov;
      cam.updateProjectionMatrix();
    }
    cam.position.copy(_tmpPos);
    cam.lookAt(curLookAt);
    cam.updateMatrixWorld();

    if (engine.controls && engine.controls.target) {
      engine.controls.target.copy(focusTarget);
    }
    if ('_flight' in engine) engine._flight = null;
    if ('_reflForceUpdate' in engine) engine._reflForceUpdate = true;
    engine.invalidateShadows?.();

    for (const fn of shotCutListeners) {
      try {
        fn(shot, focusTarget);
      } catch (err) {
        console.error('[TitleStage] onShotCut error:', err);
      }
    }
  }

  /**
   * 精确计算 PlayerController 第三人称跟随机位（室外俯冲无缝交接用）
   */
  function computeGameplayFollowPose(outPos, outLook) {
    const isRiding = player.mode === 'ride';
    const baseX = isRiding && player.bikeState ? player.bikeState.x : player.position.x;
    const baseY = isRiding && player.bikeState ? player.bikeState.y : player.position.y;
    const baseZ = isRiding && player.bikeState ? player.bikeState.z : player.position.z;

    const pivotH = isRiding ? 1.7 : 1.55;
    const pivotY = baseY + pivotH;
    const dist = isRiding ? DEFAULT_PLAY_DIST_RIDE : DEFAULT_PLAY_DIST_FOOT;
    const yaw = Number.isFinite(player.facingYaw) ? player.facingYaw : SPOTS[currentSpotIndex].facingYaw;
    const pitch = DEFAULT_PLAY_PITCH;

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const cp = Math.cos(pitch);
    const dirX = -fx * cp;
    const dirY = Math.sin(pitch);
    const dirZ = -fz * cp;

    const sx = baseX - fz * 0.35;
    const sz = baseZ + fx * 0.35;

    let allowed = dist;
    for (let d = 0.6; d <= dist; d += 0.35) {
      if (isCameraPosBlocked(sx + dirX * d, pivotY + dirY * d, sz + dirZ * d, baseY)) {
        allowed = Math.max(0.9, d - 0.4);
        break;
      }
    }

    const camX = sx + dirX * allowed;
    const camZ = sz + dirZ * allowed;
    const minCamY = sampleSurfaceY(camX, camZ, baseY) + 0.35;
    const camY = Math.max(pivotY + dirY * allowed, minCamY);

    outPos.set(camX, camY, camZ);
    outLook.set(sx, pivotY - 0.1, sz);

    let endFov = Number.isFinite(player.fovBase) ? player.fovBase : DEFAULT_PLAY_FOV;
    if (player.view === 'first') endFov += 14;
    return endFov;
  }

  // ---------- 公共接口 ----------
  function setSpot(spotId) {
    const idx = SPOTS.findIndex((s) => s.id === spotId);
    if (idx < 0) return null;
    currentSpotIndex = idx;
    const spot = SPOTS[idx];
    for (const fn of spotListeners) {
      try {
        fn(spot, idx);
      } catch (err) {
        console.error('[TitleStage] onSpotChange error:', err);
      }
    }
    return spot;
  }

  function enterTitle(spotId = null) {
    if (player.mode === 'drive' && typeof player.dismount === 'function') {
      player.dismount({ silent: true });
    }
    transition = null;
    transitioning = false;
    enterDoneCb = null;
    veilPhase = 'idle';
    veilTimer = 0;
    pendingShotIndex = null;
    setVeilOpacity(0);

    active = true;
    focusMode = 'home';
    mouseTargetX = 0;
    mouseTargetY = 0;
    mouseSmoothX = 0;
    mouseSmoothY = 0;

    if (engine.controls) {
      engine.controls.enabled = false;
    }
    if ('_flight' in engine) engine._flight = null;

    if (spotId) setSpot(spotId);
    setActorsHiddenForAerial(true);
    // 每次回到主界面默认从最具代表性的百里柳江·文惠桥与风情港航拍起飞
    applyShotImmediate(0, 0);
  }

  function exitTitle() {
    transition = null;
    transitioning = false;
    enterDoneCb = null;
    active = false;
    if (veilPhase !== 'enter-in') {
      veilPhase = 'idle';
      veilTimer = 0;
      setVeilOpacity(0);
    }
    setActorsHiddenForAerial(false);
  }

  function setFocus(mode) {
    const next = mode === 'settings' ? 'settings' : 'home';
    if (next === focusMode) return;
    focusMode = next;
  }

  function transitionToPlay(
    onComplete,
    { duration = DEFAULT_TRANSITION_DURATION, immediate = false, isIndoorTarget = false } = {}
  ) {
    if (!active && !transitioning) {
      onComplete?.();
      return;
    }

    const cam = engine.camera;
    if (immediate || duration <= 0.01) {
      exitTitle();
      onComplete?.();
      return;
    }

    // 室内公寓入场或超远跨城入场：使用轻盈推进 + 柔光淡入切场，杜绝穿楼穿墙
    const endFov = computeGameplayFollowPose(_endPos, _endLook);
    const camDistToTarget = cam.position.distanceTo(_endPos);
    if (isIndoorTarget || camDistToTarget > 950) {
      transitioning = true;
      mouseTargetX = 0;
      mouseTargetY = 0;
      veilPhase = 'enter-out';
      veilTimer = 0;
      enterDoneCb = typeof onComplete === 'function' ? onComplete : null;
      return;
    }

    // 室外近/中距：电影级高空平滑俯冲落位到第三人称视角
    setActorsHiddenForAerial(false);
    transitioning = true;
    mouseTargetX = 0;
    mouseTargetY = 0;

    transition = {
      elapsed: 0,
      duration: Math.max(0.35, Number(duration) || DEFAULT_TRANSITION_DURATION),
      startPos: cam.position.clone(),
      startLook: curLookAt.clone(),
      startFov: cam.fov,
      endPos: _endPos.clone(),
      endLook: _endLook.clone(),
      endFov,
      onComplete: typeof onComplete === 'function' ? onComplete : null,
    };
  }

  function updateVeilRelease(dt) {
    if (veilPhase !== 'enter-in') return;
    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
    veilTimer += step;
    const t = THREE.MathUtils.clamp(veilTimer / 0.38, 0, 1);
    setVeilOpacity(1 - smoothstep(t, 0, 1));
    if (t >= 1) {
      veilPhase = 'idle';
      veilTimer = 0;
      setVeilOpacity(0);
    }
  }

  function update(dt, elapsed = 0) {
    if (veilPhase === 'enter-in' && !active && !transitioning) {
      updateVeilRelease(dt);
      return;
    }
    if (!active && !transitioning) return;

    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
    const cam = engine.camera;

    // 1) 室内公寓 / 超远入场柔光切场
    if (transitioning && veilPhase === 'enter-out') {
      veilTimer += step;
      const t = THREE.MathUtils.clamp(veilTimer / 0.36, 0, 1);
      // 切场同时相机轻微向前推进，形成入城沉浸感
      _viewDir.subVectors(curLookAt, cam.position).normalize();
      cam.position.addScaledVector(_viewDir, step * 58);
      cam.lookAt(curLookAt);
      cam.updateMatrixWorld();
      setVeilOpacity(smoothstep(t, 0, 1));

      if (t >= 1) {
        const doneCb = enterDoneCb;
        enterDoneCb = null;
        veilPhase = 'enter-in';
        veilTimer = 0;
        exitTitle();
        doneCb?.();
      }
      return;
    }

    // 2) 室外高空俯冲平滑飞镜过渡
    if (transitioning && transition) {
      transition.elapsed += step;
      const rawT = THREE.MathUtils.clamp(transition.elapsed / transition.duration, 0, 1);
      const ease = 0.55 * smoothstep(rawT, 0, 1) + 0.45 * cubicOut(rawT);

      _tmpPos.lerpVectors(transition.startPos, transition.endPos, ease);
      _tmpLook.lerpVectors(transition.startLook, transition.endLook, ease);

      const minY = sampleSurfaceY(_tmpPos.x, _tmpPos.z, player.position.y) + 0.45;
      if (_tmpPos.y < minY) _tmpPos.y = minY;

      cam.position.copy(_tmpPos);
      curLookAt.copy(_tmpLook);
      focusTarget.copy(_tmpLook);
      cam.lookAt(curLookAt);

      const nextFov = THREE.MathUtils.lerp(transition.startFov, transition.endFov, ease);
      if (Math.abs(cam.fov - nextFov) > 0.005) {
        cam.fov = nextFov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();

      if (engine.controls && engine.controls.target) {
        engine.controls.target.copy(focusTarget);
      }

      if (rawT >= 1) {
        const doneCb = transition.onComplete;
        cam.position.copy(transition.endPos);
        cam.fov = transition.endFov;
        cam.updateProjectionMatrix();
        cam.lookAt(transition.endLook);
        cam.updateMatrixWorld();
        exitTitle();
        doneCb?.();
      }
      return;
    }

    // 3) 常态 3D 实时百里柳江航拍巡礼
    setActorsHiddenForAerial(true);
    const shot = AERIAL_SHOTS[shotIndex] || AERIAL_SHOTS[0];
    shotElapsed += step;

    // 接近当前航拍段落尾声时，启动柔和云白淡出切镜到下一地标航拍
    if (veilPhase === 'idle' && shotElapsed >= shot.duration - SHOT_FADE_HALF_SEC) {
      veilPhase = 'out';
      veilTimer = 0;
      pendingShotIndex = (shotIndex + 1) % AERIAL_SHOTS.length;
    }

    if (veilPhase === 'out') {
      veilTimer += step;
      const t = THREE.MathUtils.clamp(veilTimer / SHOT_FADE_HALF_SEC, 0, 1);
      setVeilOpacity(smoothstep(t, 0, 1) * 0.62);
      if (t >= 1) {
        const nextIdx = pendingShotIndex ?? (shotIndex + 1) % AERIAL_SHOTS.length;
        pendingShotIndex = null;
        applyShotImmediate(nextIdx, elapsed);
        veilPhase = 'in';
        veilTimer = 0;
      }
    } else if (veilPhase === 'in') {
      veilTimer += step;
      const t = THREE.MathUtils.clamp(veilTimer / (SHOT_FADE_HALF_SEC * 1.15), 0, 1);
      setVeilOpacity((1 - smoothstep(t, 0, 1)) * 0.62);
      if (t >= 1) {
        veilPhase = 'idle';
        veilTimer = 0;
        setVeilOpacity(0);
      }
    }

    const mouseK = 1 - Math.exp(-step * 3.5);
    mouseSmoothX += (mouseTargetX - mouseSmoothX) * mouseK;
    mouseSmoothY += (mouseTargetY - mouseSmoothY) * mouseK;

    const activeShot = AERIAL_SHOTS[shotIndex] || AERIAL_SHOTS[0];
    const tNorm = THREE.MathUtils.clamp(shotElapsed / Math.max(1, activeShot.duration), 0, 1);
    evaluateAerialShot(activeShot, tNorm, elapsed, _tmpPos, _tmpLook);

    const targetFov = activeShot.fov || TITLE_FOV;
    if (Math.abs(cam.fov - targetFov) > 0.02) {
      cam.fov = THREE.MathUtils.lerp(cam.fov, targetFov, 1 - Math.exp(-step * 5));
      cam.updateProjectionMatrix();
    }

    cam.position.copy(_tmpPos);
    curLookAt.copy(_tmpLook);
    focusTarget.copy(_tmpLook);
    cam.lookAt(curLookAt);
    cam.updateMatrixWorld();

    if (engine.controls && engine.controls.target) {
      engine.controls.target.copy(focusTarget);
    }
  }

  function nextSpot() {
    const nextIdx = (currentSpotIndex + 1) % SPOTS.length;
    return setSpot(SPOTS[nextIdx].id);
  }

  function prevSpot() {
    const prevIdx = (currentSpotIndex - 1 + SPOTS.length) % SPOTS.length;
    return setSpot(SPOTS[prevIdx].id);
  }

  function subscribeSpotChange(fn) {
    if (typeof fn === 'function') spotListeners.add(fn);
    return () => spotListeners.delete(fn);
  }

  function subscribeShotCut(fn) {
    if (typeof fn === 'function') shotCutListeners.add(fn);
    return () => shotCutListeners.delete(fn);
  }

  function dispose() {
    exitTitle();
    veilEl?.remove();
    veilEl = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', onPointerLeave);
      if (typeof document !== 'undefined') {
        document.removeEventListener('mouseleave', onPointerLeave);
      }
    }
    spotListeners.clear();
    shotCutListeners.clear();
  }

  function goToShot(index) {
    if (!active) return null;
    applyShotImmediate(index, 0);
    veilPhase = 'idle';
    veilTimer = 0;
    setVeilOpacity(0);
    return AERIAL_SHOTS[shotIndex];
  }

  return {
    SPOTS,
    AERIAL_SHOTS,
    enterTitle,
    exitTitle,
    setSpot,
    nextSpot,
    prevSpot,
    goToShot,
    setFocus,
    transitionToPlay,
    update,
    updateVeilRelease,
    onSpotChange: subscribeSpotChange,
    onShotCut: subscribeShotCut,
    dispose,
    get isActive() {
      return active;
    },
    get isTransitioning() {
      return transitioning;
    },
    get isVeilActive() {
      return veilPhase !== 'idle' || veilAlpha > 0.003;
    },
    get currentSpot() {
      return SPOTS[currentSpotIndex];
    },
    get currentSpotId() {
      return SPOTS[currentSpotIndex].id;
    },
    get currentShot() {
      return AERIAL_SHOTS[shotIndex];
    },
    get focusTarget() {
      return focusTarget;
    },
    get focusMode() {
      return focusMode;
    },
  };
}
