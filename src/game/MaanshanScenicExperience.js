import * as THREE from 'three';
import { REST_SEAT } from '../net/NetSyncFlags.js';
import { VIEWMODEL_LAYER } from '../engine/ViewmodelPass.js';

/**
 * 马鞍山云端风景圣地 · 全场景交互与 19:30 全城亮灯仪式控制器（MaanshanScenicExperience）
 *
 * 核心体验（「光看风景就值回票价」）：
 * 1. 百里柳江双线缆车实景乘览：
 *    - 跨江全景玻璃缆车（风情港 — 马鞍山顶 178.6m）
 *    - 鱼峰山空中索道（马鞍山顶 — 立鱼峰）
 *    - 实车进站方可登厢（getBoardingStatus + getCabinPose），全程随真实移动轿厢平稳渡江（移除快速跳过），默认第三人称全景俯瞰整台轿厢与百里柳江风光，360° 自由环顾 + [V] 切换第三人称全景/轿厢第一人称视角 + 乘厢专属暖光
 * 2. 3.5s 绝壁全透明玻璃观光电梯平滑升降（沿西北悬崖井道赏江升空/降落）
 * 3. 山顶云端精选互动时刻：
 *    - 云顶茶寮（[F] 现点「紫荆手打柠檬茶」或「热柳州油茶」，清脆碰杯音效 + 暖心氛围）
 *    - 云端观景长椅与茶座（[F] 落座面朝百里柳江，[W/Space/F] 起身）
 *    - 「爱在柳州」发光双心打卡框明信片模式（[F] 进入无杂项影院框景，[Q/E] 切换 3 套精选构图，[Enter/Space] 留影）
 *    - 绝壁黄铜观景望远镜（[F] 远眺地王 303m / 文惠桥 / 风情港喷泉 / 窑埠龙城阁，[Q/E] 切换目标、鼠标/WASD 平移、滚轮变焦）
 * 4. 19:30 百里柳江三波段全城亮灯仪式：
 *    - 站立马鞍山顶且时钟跨过 19:30 自动触发，或按 [G] / 交互观灯台 / 点击界面按钮平滑跳转至 19:29 蓝调暮色并开启 3-2-1 诗意倒计时
 *    - 约 7.2s 三波段依次点亮：九桥与沿江金链 → 滨江星海与水岸泛光 → 地王 303m、媒体高楼、屋顶金线与山顶亭阁
 * 5. 注册 'maanshan-scenic' 步行阶梯与三层山顶平台自定义地表，并暴露 getFireworkStageMeta() 供未来烟花大秀对接。
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const DEFAULT_TELESCOPE_TARGETS = Object.freeze([
  Object.freeze({
    id: 'diwang',
    name: '地王国际财富中心 · 303m 柳州之巅',
    pos: { x: -501.0, y: 155.0, z: -814.5 },
    fov: 18,
  }),
  Object.freeze({
    id: 'wenhui',
    name: '文惠桥 · 百里柳江红金双拱',
    pos: { x: 166.0, y: 18.0, z: 517.0 },
    fov: 21,
  }),
  Object.freeze({
    id: 'fountain',
    name: '风情港大型音乐喷泉',
    pos: { x: -280.0, y: 12.0, z: 535.0 },
    fov: 20,
  }),
  Object.freeze({
    id: 'yaobu',
    name: '窑埠古镇 · 龙城阁飞檐',
    pos: { x: 1131.0, y: 24.0, z: -337.0 },
    fov: 17,
  }),
]);

const DEFAULT_PHOTO_PRESETS = Object.freeze([
  Object.freeze({
    id: 'heart_portrait',
    name: '爱在柳州 · 双心定格',
    subtitle: '透过双心框揽尽风情港喷泉、文惠桥与地王 303m 天际线',
    camPos: { x: -272.1, y: 180.25, z: 1430.8 },
    target: { x: -274.2, y: 179.95, z: 1418.0 },
    fov: 44,
    avatarPos: { x: -273.5, y: 178.6, z: 1424.5 },
    avatarYaw: 0.22,
  }),
  Object.freeze({
    id: 'river_panorama',
    name: '178.6m 云端百里柳江全景',
    subtitle: '270 度无遮挡俯瞰柳江回环、九桥飞虹与城中半岛',
    camPos: { x: -290.0, y: 181.8, z: 1425.2 },
    target: { x: -292.0, y: 112.0, z: 680.0 },
    fov: 54,
    avatarPos: { x: -290.0, y: 178.6, z: 1418.2 },
    avatarYaw: Math.PI,
  }),
  Object.freeze({
    id: 'tea_twilight',
    name: '云顶茶寮 · 暮色微醺',
    subtitle: '暖黄灯串、手打紫荆柠檬茶与江城灯火交织的治愈瞬间',
    camPos: { x: -264.855, y: 180.47, z: 1431.16 },
    target: { x: -260.32, y: 179.985, z: 1428.18 },
    fov: 48,
    avatarPos: { x: -261.25, y: 178.8, z: 1428.58 },
    avatarYaw: -.935,
  }),
]);

const DEFAULT_FIREWORK_ANCHORS = Object.freeze([
  Object.freeze({ id: 'fengqing_river', name: '风情港江心主阵地', x: -440, y: -4.5, z: 560 }),
  Object.freeze({ id: 'wenhui_bay', name: '文惠桥柳江湾阵地', x: -90, y: -4.5, z: 590 }),
  Object.freeze({ id: 'yaobu_bend', name: '窑埠江湾远景阵地', x: 780, y: -4.5, z: 120 }),
]);

const TEA_MENU = Object.freeze([
  Object.freeze({
    id: 'lemon_tea',
    name: '紫荆手打柠檬茶',
    toast: '云顶茶寮 · 端起一杯清香「紫荆手打柠檬茶」，倚栏听江风赏百里柳江！',
    moodLabel: '手捧 · 紫荆手打柠檬茶',
  }),
  Object.freeze({
    id: 'oil_tea',
    name: '热柳州油茶',
    toast: '云顶茶寮 · 捧起一碗现打「热柳州油茶」，茶香袅袅，暖手又暖心！',
    moodLabel: '手捧 · 热柳州油茶',
  }),
]);

export function createMaanshanScenicExperience({
  engine = null,
  player = null,
  collision = null,
  mapCtx = null,
  sound = null,
  worldClock = null,
  nightLightsLayer = null,
  maanshanYufeng = null,
  hud = null,
  progressStore = null,
  onLightingTimeJump = null,
  onTeaBuff = null,
  onPostcardSaved = null,
} = {}) {
  const listeners = new Set();
  function awardTelescopeLandmark(tgt) {
    const award = tgt?.id && progressStore?.earnScenicStamp?.('sight',tgt.id);
    if (!award) return false;
    const n = DEFAULT_TELESCOPE_TARGETS.length;
    if (award.count === n) {
      sound?.playQuestStepDone?.();
      hud?.toast?.(`集齐全城瞭望印章（${n}/${n}）· 含集齐奖励共 +¥${award.coins}`,4200);
    } else {
      hud?.toast?.(`望远镜新地标印章「${tgt.name}」（${award.count}/${n}）· +¥${award.coins} +${award.xp}XP`,3400);
    }
    return true;
  }

  // 解析模块化山体、山顶观景剧场与双缆车元数据
  const ud = maanshanYufeng?.userData || {};
  const scenicMountainData = ud.scenicMountainData || null;
  const scenicMeta = ud.scenicMeta || {};
  const crossRiverCableway = ud.crossRiverCableway || null;
  const yufengCableway = ud.yufengCableway || null;

  // 注册 'maanshan-scenic' 步行青石阶梯与山顶三层观景剧场自定义地表（彻底取代旧 'maanshan-touge'）
  if (
    scenicMountainData &&
    typeof scenicMountainData.createSurfaceProvider === 'function' &&
    collision &&
    typeof collision.registerCustomSurfaceProvider === 'function'
  ) {
    collision.registerCustomSurfaceProvider('maanshan-scenic', scenicMountainData.createSurfaceProvider());
  }

  function getElevatorStations() {
    const st = scenicMeta.elevatorStations || ud.elevatorStations || {};
    return {
      foot: st.foot || { x: -388.0, y: 2.0, z: 1298.0 },
      northGate: st.northGate || { x: -260.0, y: 2.0, z: 1255.0 },
      summit: st.summit || { x: -286.0, y: 178.6, z: 1428.0 },
      eastSummit: st.eastSummit || { x: -238.5, y: 178.6, z: 1430.6 },
    };
  }

  function getElevatorShaftPath() {
    const sp = scenicMeta.elevatorShaftPath || ud.elevatorShaftPath || {};
    const x = Number.isFinite(Number(sp.x ?? sp.shaftX)) ? Number(sp.x ?? sp.shaftX) : -336.0;
    const z = Number.isFinite(Number(sp.z ?? sp.shaftZ)) ? Number(sp.z ?? sp.shaftZ) : 1384.0;
    const minY = Number.isFinite(Number(sp.minY ?? sp.bottomY)) ? Number(sp.minY ?? sp.bottomY) : 6.0;
    const maxY = Number.isFinite(Number(sp.maxY ?? sp.topY)) ? Number(sp.maxY ?? sp.topY) : 178.6;
    const yaw = Number.isFinite(Number(sp.yaw)) ? Number(sp.yaw) : 0.28;
    return { x, z, minY, maxY, yaw };
  }

  function getTeaBar() {
    const tb = scenicMeta.teaBar || {};
    const cp = tb.counterPos || tb.pos || { x: -258.0, y: 178.8, z: 1432.0 };
    return {
      counterPos: { x: Number(cp.x) || -258.0, y: Number(cp.y) || 178.8, z: Number(cp.z) || 1432.0 },
      label: tb.label || '云顶茶寮',
    };
  }

  function getHeartFrame() {
    const hf = scenicMeta.heartFrame || {};
    const pos = hf.pos || { x: -273.5, y: 178.6, z: 1424.5 };
    const camPos = hf.photoCamPos || { x: pos.x + 1.4, y: pos.y + 1.65, z: pos.z + 6.2 };
    const target = hf.photoTarget || { x: pos.x - 0.8, y: pos.y + 1.35, z: pos.z - 6.5 };
    return {
      pos: { x: Number(pos.x), y: Number(pos.y), z: Number(pos.z) },
      yaw: Number.isFinite(Number(hf.yaw)) ? Number(hf.yaw) : 0.22,
      photoCamPos: { x: Number(camPos.x), y: Number(camPos.y), z: Number(camPos.z) },
      photoTarget: { x: Number(target.x), y: Number(target.y), z: Number(target.z) },
    };
  }

  function getTelescopes() {
    if (Array.isArray(scenicMeta.telescopes) && scenicMeta.telescopes.length > 0) {
      return scenicMeta.telescopes.map((t, idx) => ({
        id: t.id || `telescope_${idx}`,
        pos: {
          x: Number(t.pos?.x ?? t.x) || -290.0,
          y: Number(t.pos?.y ?? t.y) || 178.6,
          z: Number(t.pos?.z ?? t.z) || 1415.5,
        },
        yaw: Number.isFinite(Number(t.yaw)) ? Number(t.yaw) : Math.PI,
      }));
    }
    return [
      { id: 'telescope_west', pos: { x: -295.0, y: 178.6, z: 1415.5 }, yaw: Math.PI },
      { id: 'telescope_east', pos: { x: -284.0, y: 178.6, z: 1415.5 }, yaw: Math.PI },
    ];
  }

  function getLightingPedestal() {
    const lp = scenicMeta.lightingPedestal || {};
    const p = lp.pos || lp;
    return {
      pos: {
        x: Number.isFinite(Number(p.x)) ? Number(p.x) : -280.0,
        y: Number.isFinite(Number(p.y)) ? Number(p.y) : 178.6,
        z: Number.isFinite(Number(p.z)) ? Number(p.z) : 1426.5,
      },
    };
  }

  function getSitSpots() {
    if (Array.isArray(scenicMeta.sitSpots) && scenicMeta.sitSpots.length > 0) {
      return scenicMeta.sitSpots.map((s, idx) => ({
        id: s.id || `sit_${idx}`,
        label: s.label || '云端观景长椅',
        pos: {
          x: Number(s.pos?.x ?? s.x) || -278.0,
          y: Number(s.pos?.y ?? s.y) || 178.6,
          z: Number(s.pos?.z ?? s.z) || 1426.0,
        },
        yaw: Number.isFinite(Number(s.yaw)) ? Number(s.yaw) : Math.PI,
      }));
    }
    return [
      { id: 'bench_west', label: '云端观景长椅', pos: { x: -281.0, y: 178.6, z: 1424.8 }, yaw: Math.PI },
      { id: 'bench_east', label: '云端观景长椅', pos: { x: -266.0, y: 178.6, z: 1425.2 }, yaw: Math.PI + 0.12 },
      { id: 'tea_chair_1', label: '云顶茶寮观江座', pos: { x: -261.2, y: 178.8, z: 1428.5 }, yaw: Math.PI + 0.22 },
    ];
  }

  function getPhotoPresets() {
    const hf = getHeartFrame();
    if (Array.isArray(scenicMeta.photoPresets) && scenicMeta.photoPresets.length > 0) {
      return scenicMeta.photoPresets.map((p, idx) => {
        const pid = String(p.id || '');
        const isHeart = pid.includes('heart');
        const isTea = pid.includes('tea');
        const fb = isHeart
          ? DEFAULT_PHOTO_PRESETS[0]
          : isTea
            ? DEFAULT_PHOTO_PRESETS[2]
            : DEFAULT_PHOTO_PRESETS[1];
        const cp = p.camPos || p.cameraPos || p.pos || fb.camPos;
        const tg = p.target || p.lookAt || fb.target;
        const ap = p.avatarPos || (isHeart ? hf.pos : fb.avatarPos);
        return {
          id: pid || fb.id,
          name: p.name || p.label || fb.name,
          subtitle: p.subtitle || p.desc || fb.subtitle,
          camPos: { x: Number(cp.x), y: Number(cp.y), z: Number(cp.z) },
          target: { x: Number(tg.x), y: Number(tg.y), z: Number(tg.z) },
          fov: Number.isFinite(Number(p.fov)) ? Number(p.fov) : fb.fov,
          avatarPos: { x: Number(ap.x), y: Number(ap.y), z: Number(ap.z) },
          avatarYaw: Number.isFinite(Number(p.avatarYaw)) ? Number(p.avatarYaw) : isHeart ? hf.yaw : fb.avatarYaw,
        };
      });
    }
    return [
      {
        ...DEFAULT_PHOTO_PRESETS[0],
        camPos: hf.photoCamPos,
        target: hf.photoTarget,
        avatarPos: hf.pos,
        avatarYaw: hf.yaw,
      },
      DEFAULT_PHOTO_PRESETS[1],
      DEFAULT_PHOTO_PRESETS[2],
    ];
  }

  function isOnMaanshanSummit(pos = player?.position) {
    if (!pos) return false;
    const x = Number(pos.x);
    const y = Number(pos.y);
    const z = Number(pos.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    return y > 165.0 && x >= -356 && x <= -208 && z >= 1392 && z <= 1490;
  }

  // ============================================================================
  // 状态机变量
  // ============================================================================
  let activeMode = 'none'; // 'none' | 'cableway' | 'elevator' | 'sit' | 'photo' | 'telescope'
  let cablewayRide = null; // { lineId, line, stationKey, cabinIndex, direction, dir, progress, u, elapsed, durationSec, viewMode: 'interior' | 'drone', lastCamYaw, userLookIdleSec, hasDeparted }
  let elevatorRide = null; // { dir, t, dur, startPos, targetPos, targetYaw, shaft }
  let sitState = null; // { spot, returnPos, returnYaw }
  let photoState = null; // { presetIdx, presets, returnPos, returnYaw }
  let telescopeState = null; // { telescope, targetIdx, yaw, pitch, fov, returnPos, returnYaw }

  // 移除常驻 0 光强 PointLight，彻底消除全城受光材质 NUM_POINT_LIGHTS 着色器开销（轿厢暖光改由车厢自发光材质表现）
  function syncCabinLight(_active, _eyeX = 0, _eyeY = 0, _eyeZ = 0) {
    /* 0 PointLight */
  }

  // 云顶茶寮暖心状态
  let teaIndex = 0;
  let teaMoodSec = 0;
  let teaDrinkName = '';
  let teaMoodLabel = '';

  // 19:30 亮灯仪式状态机（与观景模式正交，可在站立、长椅、心形机位或缆车内同步观赏）
  const lighting = {
    phase: 'idle', // 'idle' | 'twilight_shift' | 'countdown' | 'waves' | 'finale'
    t: 0,
    shiftStartH: 15.6,
    shiftTargetH: 19.483, // 19:29 蓝调时刻
    expectedClockH: null,
    countdownNum: 3,
    lastCountdownTick: 0,
    waveProgress: 0,
    lastWavePlayed: 0,
    caption: '',
    autoTriggeredDayKey: -1,
    completedCount: 0,
  };
  let prevClockHours = typeof worldClock?.getTimeHours === 'function' ? worldClock.getTimeHours() : 15.6;
  let dayRolloverCounter = 0;
  let lastStateNotifyAt = 0;
  let lastExitAtMs = 0;

  // 预分配临时向量，零每帧 GC
  const _eyeVec = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _lookPos = new THREE.Vector3();
  const _prevCablePos = new THREE.Vector3();
  const _nearbyCandidatesScratch = [];

  function emitChange(force = false) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - lastStateNotifyAt < 50) return;
    lastStateNotifyAt = now;
    const snap = getState();
    for (const cb of listeners) {
      try {
        cb(snap);
      } catch {
        /* ignore */
      }
    }
  }

  function onStateChange(cb) {
    if (typeof cb === 'function') listeners.add(cb);
    return () => listeners.delete(cb);
  }

  // ============================================================================
  // 19:30 三波段全城亮灯仪式
  // ============================================================================
  function setCeremonyClock(h) {
    const wrapped = ((Number(h) || 0) % 24 + 24) % 24;
    worldClock?.setTimeHours?.(wrapped);
    lighting.expectedClockH = wrapped;
    prevClockHours = wrapped;
  }

  function cancelLightingCeremony({ releaseWave = true } = {}) {
    const wasActive = lighting.phase !== 'idle';
    lighting.phase = 'idle';
    lighting.t = 0;
    lighting.caption = '';
    lighting.expectedClockH = null;
    if (typeof worldClock?.getTimeHours === 'function') {
      prevClockHours = worldClock.getTimeHours();
    }
    if (releaseWave) {
      nightLightsLayer?.userData?.setLightingWave?.(null);
    }
    if (wasActive) emitChange(true);
    return wasActive;
  }

  function startLightingCeremony({ skipTimeJump = false, instantWave = null } = {}) {
    if (lighting.phase === 'countdown' || lighting.phase === 'waves') {
      return false;
    }
    onLightingTimeJump?.();
    if (engine?.materials?.mode === 'clay') {
      engine.materials.setMode('toon');
    }

    const curH = typeof worldClock?.getTimeHours === 'function' ? worldClock.getTimeHours() : 19.48;
    lighting.shiftStartH = curH;
    lighting.shiftTargetH = 19.483; // 19:29 蓝调暮色
    lighting.t = 0;
    lighting.countdownNum = 3;
    lighting.lastCountdownTick = 0;
    lighting.waveProgress = 0;
    lighting.lastWavePlayed = 0;

    if (instantWave !== null && instantWave !== undefined && Number.isFinite(Number(instantWave))) {
      const p = clamp(Number(instantWave), 0, 1);
      setCeremonyClock(19.56);
      nightLightsLayer?.userData?.setLightingWave?.(p);
      maanshanYufeng?.userData?.setTimeOfDay?.('night');
      lighting.phase = p >= 1 ? 'finale' : 'waves';
      lighting.waveProgress = p;
      lighting.caption =
        p < 0.36
          ? '第一波 · 百里柳江九桥霓虹与两岸金链次第点亮'
          : p < 0.68
            ? '第二波 · 风情港星海泛光与滨江水岸流光溢彩'
            : '第三波 · 地王 303m 天际线、媒体高楼与山顶亭阁璀璨齐亮！';
      emitChange(true);
      return true;
    }

    nightLightsLayer?.userData?.setLightingWave?.(0.0);
    if (skipTimeJump || Math.abs(curH - 19.5) < 0.12) {
      setCeremonyClock(19.483);
      lighting.phase = 'countdown';
      lighting.caption = '19:30 百里柳江全城亮灯仪式 · 即将点亮';
      lighting.lastCountdownTick = 3;
      sound?.playLightingCountdownTick?.(3);
    } else {
      lighting.expectedClockH = curH;
      lighting.phase = 'twilight_shift';
      lighting.caption = '夜幕垂落 · 正在切入 19:29 柳州蓝调时刻…';
      sound?.playScenicChime?.('sit');
    }
    hud?.toast?.('19:30 百里柳江全城亮灯仪式即将开始，请面向北侧百里柳江天际线！', 3000);
    emitChange(true);
    return true;
  }

  function updateLightingCeremony(dt) {
    // 监听时钟变化：若仪式进行期间外部手动改写时段/时钟，立刻中止仪式且绝不覆盖时钟
    if (typeof worldClock?.getTimeHours === 'function') {
      const curH = worldClock.getTimeHours();
      if (lighting.phase !== 'idle' && lighting.expectedClockH !== null) {
        let diffH = Math.abs(curH - lighting.expectedClockH);
        if (diffH > 12) diffH = 24 - diffH;
        if (diffH > 0.35) {
          cancelLightingCeremony({ releaseWave: true });
          return;
        }
      }
      if (curH < prevClockHours - 12) {
        dayRolloverCounter++;
      }
      const crossed1930 = prevClockHours < 19.5 && curH >= 19.5 && curH - prevClockHours < 1.5;
      prevClockHours = curH;
      if (
        crossed1930 &&
        lighting.phase === 'idle' &&
        lighting.autoTriggeredDayKey !== dayRolloverCounter &&
        isOnMaanshanSummit(player?.position)
      ) {
        lighting.autoTriggeredDayKey = dayRolloverCounter;
        startLightingCeremony({ skipTimeJump: true });
      }
    }

    if (lighting.phase === 'idle') return;
    lighting.t += dt;

    if (lighting.phase === 'twilight_shift') {
      const dur = 1.05;
      const u = smoothstep01(lighting.t / dur);
      let delta = lighting.shiftTargetH - lighting.shiftStartH;
      if (delta < -12) delta += 24;
      else if (delta > 12) delta -= 24;
      const h = (lighting.shiftStartH + delta * u + 24) % 24;
      setCeremonyClock(h);
      nightLightsLayer?.userData?.setLightingWave?.(0.0);
      if (lighting.t >= dur) {
        setCeremonyClock(19.483);
        lighting.phase = 'countdown';
        lighting.t = 0;
        lighting.countdownNum = 3;
        lighting.lastCountdownTick = 3;
        lighting.caption = '19:30 百里柳江全城亮灯仪式 · 倒计时';
        sound?.playLightingCountdownTick?.(3);
        emitChange(true);
      }
      return;
    }

    if (lighting.phase === 'countdown') {
      const dur = 2.7;
      const remain = Math.max(0, dur - lighting.t);
      const n = Math.max(1, Math.min(3, Math.ceil(remain / 0.9)));
      lighting.countdownNum = n;
      // 缓慢从 19:29 步入 19:30
      setCeremonyClock(THREE.MathUtils.lerp(19.483, 19.5, clamp(lighting.t / dur, 0, 1)));
      nightLightsLayer?.userData?.setLightingWave?.(0.0);
      if (n !== lighting.lastCountdownTick) {
        lighting.lastCountdownTick = n;
        sound?.playLightingCountdownTick?.(n);
        emitChange(true);
      }
      if (lighting.t >= dur) {
        lighting.phase = 'waves';
        lighting.t = 0;
        lighting.waveProgress = 0.001;
        lighting.lastWavePlayed = 1;
        lighting.caption = '第一波 · 百里柳江九桥霓虹与两岸金链次第点亮';
        setCeremonyClock(19.5);
        maanshanYufeng?.userData?.setTimeOfDay?.('night');
        nightLightsLayer?.userData?.setLightingWave?.(0.001);
        sound?.playLightingWaveSwell?.(1);
        emitChange(true);
      }
      return;
    }

    if (lighting.phase === 'waves') {
      const dur = 7.2;
      const p = clamp(lighting.t / dur, 0, 1);
      lighting.waveProgress = p;
      setCeremonyClock(THREE.MathUtils.lerp(19.5, 19.62, p));
      nightLightsLayer?.userData?.setLightingWave?.(p);

      if (p >= 0.36 && lighting.lastWavePlayed < 2) {
        lighting.lastWavePlayed = 2;
        lighting.caption = '第二波 · 风情港星海泛光与滨江水岸流光溢彩';
        sound?.playLightingWaveSwell?.(2);
        emitChange(true);
      } else if (p >= 0.68 && lighting.lastWavePlayed < 3) {
        lighting.lastWavePlayed = 3;
        lighting.caption = '第三波 · 地王 303m 天际线、媒体高楼与山顶亭阁璀璨齐亮！';
        sound?.playLightingWaveSwell?.(3);
        emitChange(true);
      }

      if (p >= 1.0) {
        lighting.phase = 'finale';
        lighting.t = 0;
        lighting.completedCount++;
        lighting.caption = '百里柳江夜色已至 · 欢迎留步马鞍山云端观景';
        nightLightsLayer?.userData?.setLightingWave?.(1.0);
        emitChange(true);
      } else {
        emitChange(false);
      }
      return;
    }

    if (lighting.phase === 'finale') {
      if (lighting.t >= 3.4) {
        // 渐入常规全夜色模式，无缝归还控制权（零亮度跳变）
        setCeremonyClock(20.1);
        nightLightsLayer?.userData?.setLightingWave?.(null);
        lighting.phase = 'idle';
        lighting.t = 0;
        lighting.caption = '';
        lighting.expectedClockH = null;
        emitChange(true);
      }
    }
  }

  // ============================================================================
  // 退出 / 清理当前交互模式
  // ============================================================================
  function exitMode({ silent = false, teleporting = false, arriveAtTarget = false } = {}) {
    if (activeMode === 'none') return false;
    const prevMode = activeMode;
    const prevCable = cablewayRide;
    const prevElev = elevatorRide;
    const prevSit = sitState;
    const prevPhoto = photoState;
    const prevTele = telescopeState;

    activeMode = 'none';
    setWheelBound(false);
    if (!teleporting) {
      lastExitAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    } else {
      lastExitAtMs = 0;
    }
    cablewayRide = null;
    elevatorRide = null;
    sitState = null;
    photoState = null;
    telescopeState = null;

    syncCabinLight(false);
    sound?.updateCablewayAmbience?.(false, 0, 0);
    player?.setExternalRide?.(null);

    if (!teleporting && player) {
      if (prevMode === 'cableway' && prevCable) {
        const destStation = getCablewayTargetStation(prevCable.line, prevCable.direction || prevCable.dir);
        const targetSt = arriveAtTarget ? destStation.target : destStation.origin;
        if (targetSt) {
          player.teleport?.(targetSt.x, targetSt.z, (Number(targetSt.y) || 0) + 0.08, {
            exact: true,
            yaw: Number.isFinite(Number(targetSt.yaw)) ? Number(targetSt.yaw) : Math.PI,
            pitch: 0.06,
            silent: true,
          });
          if (!silent) {
            sound?.playCablewayChime?.('arrive');
            hud?.toast?.(`已平稳抵达 · ${targetSt.label || prevCable.line.name}`, 2800);
          }
        }
      } else if (prevMode === 'elevator' && prevElev) {
        const dest = arriveAtTarget ? prevElev.targetPos : prevElev.startPos;
        const yaw = arriveAtTarget ? prevElev.targetYaw : 0.25;
        player.teleport?.(dest.x, dest.z, dest.y + 0.08, {
          exact: true,
          yaw,
          pitch: 0.08,
          silent: true,
        });
        if (!silent) {
          sound?.playCablewayChime?.('arrive');
          // 山顶已有海拔状态条，触屏只保留右侧电梯操作。
          if (arriveAtTarget && prevElev.dir === 'down') hud?.toast?.('已回到马鞍山北门广场', 1800);
        }
      } else if (prevMode === 'sit' && prevSit) {
        const rp = prevSit.returnPos;
        player.teleport?.(rp.x, rp.z, rp.y, {
          exact: true,
          yaw: prevSit.returnYaw,
          pitch: 0.08,
          silent: true,
        });
        if (!silent) sound?.playUiClick?.();
      } else if (prevMode === 'photo' && prevPhoto) {
        const rp = prevPhoto.returnPos;
        player.teleport?.(rp.x, rp.z, rp.y, {
          exact: true,
          yaw: prevPhoto.returnYaw,
          pitch: 0.06,
          silent: true,
        });
        if (!silent) sound?.playUiClick?.();
      } else if (prevMode === 'telescope' && prevTele) {
        const rp = prevTele.returnPos;
        player.teleport?.(rp.x, rp.z, rp.y, {
          exact: true,
          yaw: prevTele.returnYaw,
          pitch: 0.06,
          silent: true,
        });
        if (!silent) sound?.playUiClick?.();
      }
    }

    emitChange(true);
    return true;
  }

  // ============================================================================
  // 双缆车站点解析与真实轿厢绑定乘车逻辑
  // ============================================================================
  function getCablewayTargetStation(line, dir) {
    if (!line || !line.stations) return { origin: null, target: null };
    if (line.id === 'cross-river') {
      const fq = line.stations.fengqing || line.stations.lower;
      const ms = line.stations.maanshan || line.stations.upper;
      return dir === 'to_summit' ? { origin: fq, target: ms } : { origin: ms, target: fq };
    }
    const yf = line.stations.yufeng || line.stations.lower;
    const ms = line.stations.maanshan || line.stations.upper;
    return dir === 'to_yufeng' ? { origin: ms, target: yf } : { origin: yf, target: ms };
  }

  function resolveCablewayStationKey(line, dir) {
    if (!line) return 'fengqing';
    if (line.id === 'yufeng-park') {
      return dir === 'to_maanshan' ? 'yufeng' : 'maanshan';
    }
    return dir === 'to_summit' ? 'fengqing' : 'maanshan';
  }

  function queryCablewayBoardingStatus(line, stationKey, fallbackDir) {
    if (line && typeof line.getBoardingStatus === 'function') {
      const st = line.getBoardingStatus(stationKey);
      if (st && typeof st === 'object') {
        const cabinIndex = Number.isInteger(st.cabinIndex) ? st.cabinIndex : -1;
        const ready = Boolean(st.ready) && cabinIndex >= 0;
        const waitSec = Math.max(0, Number(st.waitSec) || 0);
        const direction = st.direction || fallbackDir;
        return { ready, cabinIndex, waitSec, direction };
      }
    }
    return { ready: true, cabinIndex: 0, waitSec: 0, direction: fallbackDir };
  }

  function findNearbyCablewayBoarding(pos) {
    if (!pos) return null;
    const px = Number(pos.x) || 0;
    const py = Number(pos.y) || 0;
    const pz = Number(pos.z) || 0;

    const candidates = [];
    if (crossRiverCableway && crossRiverCableway.stations) {
      const fq = crossRiverCableway.stations.fengqing || crossRiverCableway.stations.lower;
      const ms = crossRiverCableway.stations.maanshan || crossRiverCableway.stations.upper;
      if (fq) {
        const d = Math.hypot(px - fq.x, pz - fq.z);
        const dy = Math.abs(py - (Number(fq.y) || 0));
        if (d <= 12.0 && dy <= 10.0) {
          candidates.push({
            dist: d,
            lineId: 'cross-river',
            line: crossRiverCableway,
            stationKey: 'fengqing',
            dir: 'to_summit',
          });
        }
      }
      if (ms) {
        const d = Math.hypot(px - ms.x, pz - ms.z);
        const dy = Math.abs(py - (Number(ms.y) || 178.6));
        if (d <= 10.5 && dy <= 10.0) {
          candidates.push({
            dist: d,
            lineId: 'cross-river',
            line: crossRiverCableway,
            stationKey: 'maanshan',
            dir: 'to_fengqing',
          });
        }
      }
    }

    if (yufengCableway && yufengCableway.stations) {
      const yf = yufengCableway.stations.yufeng || yufengCableway.stations.lower;
      const ms = yufengCableway.stations.maanshan || yufengCableway.stations.upper;
      if (ms) {
        const d = Math.hypot(px - ms.x, pz - ms.z);
        const dy = Math.abs(py - (Number(ms.y) || 178.6));
        if (d <= 10.5 && dy <= 10.0) {
          candidates.push({
            dist: d,
            lineId: 'yufeng-park',
            line: yufengCableway,
            stationKey: 'maanshan',
            dir: 'to_yufeng',
          });
        }
      }
      if (yf) {
        const d = Math.hypot(px - yf.x, pz - yf.z);
        const dy = Math.abs(py - (Number(yf.y) || 75.0));
        if (d <= 13.0 && dy <= 14.0) {
          candidates.push({
            dist: d,
            lineId: 'yufeng-park',
            line: yufengCableway,
            stationKey: 'yufeng',
            dir: 'to_maanshan',
          });
        }
      }
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    const best = candidates[0];
    const status = queryCablewayBoardingStatus(best.line, best.stationKey, best.dir);
    const cwName = best.line.name || (best.lineId === 'yufeng-park' ? '鱼峰山空中索道' : '百里柳江跨江全景缆车');
    const prompt = status.ready
      ? `登厢乘坐 · ${cwName}（缆车已进站）`
      : `${cwName} · 缆车进站中（约 ${Math.max(1, Math.ceil(status.waitSec))}s）`;
    return {
      ...best,
      dir: status.direction,
      direction: status.direction,
      ready: status.ready,
      cabinIndex: status.cabinIndex,
      waitSec: status.waitSec,
      prompt,
    };
  }

  function sampleActiveCablewayPose(ride) {
    if (!ride || !ride.line) return null;
    if (typeof ride.line.getCabinPose === 'function') {
      return ride.line.getCabinPose(ride.cabinIndex, ride.direction);
    }
    if (typeof ride.line.sampleRidePose === 'function') {
      const p = ride.line.sampleRidePose(ride.u, ride.direction);
      if (!p) return null;
      return {
        ...p,
        seatX: p.x,
        seatY: p.y - 1.02,
        seatZ: p.z,
        eyeX: p.x,
        eyeY: p.y + 0.12,
        eyeZ: p.z,
        progress: ride.u,
        arrived: ride.u >= 1.0,
      };
    }
    return null;
  }

  function boardCableway(lineId = 'cross-river', dir = null, opts = null) {
    if (!player) return false;
    const line = lineId === 'yufeng-park' ? yufengCableway : crossRiverCableway;
    if (!line) return false;
    const hasCabinApi = typeof line.getCabinPose === 'function';
    if (!hasCabinApi && typeof line.sampleRidePose !== 'function') return false;

    let resolvedDir = dir || (line.id === 'yufeng-park' ? 'to_yufeng' : 'to_summit');
    const stationKey = opts?.stationKey || resolveCablewayStationKey(line, resolvedDir);

    let cabinIndex = Number.isInteger(opts?.cabinIndex) && opts.cabinIndex >= 0 ? opts.cabinIndex : -1;
    if (typeof line.getBoardingStatus === 'function') {
      const status = queryCablewayBoardingStatus(line, stationKey, resolvedDir);
      if (cabinIndex < 0) {
        if (!status.ready) {
          const waitS = Math.max(1, Math.ceil(Number(status.waitSec) || 1));
          sound?.playUiClick?.();
          hud?.toast?.(`缆车即将进站，请稍候约 ${waitS} 秒登厢！`, 2600);
          return false;
        }
        cabinIndex = status.cabinIndex;
        resolvedDir = status.direction || resolvedDir;
      }
    } else if (cabinIndex < 0) {
      cabinIndex = 0;
    }

    if (activeMode !== 'none') exitMode({ silent: true, teleporting: true });

    const pose0 = hasCabinApi
      ? line.getCabinPose(cabinIndex, resolvedDir)
      : line.sampleRidePose(0.01, resolvedDir);
    if (!pose0) return false;

    const seatX = Number.isFinite(pose0.seatX) ? pose0.seatX : Number(pose0.x);
    const seatY = Number.isFinite(pose0.seatY) ? pose0.seatY : Number(pose0.y) - 1.02;
    const seatZ = Number.isFinite(pose0.seatZ) ? pose0.seatZ : Number(pose0.z);
    const eyeX = Number.isFinite(pose0.eyeX) ? pose0.eyeX : seatX;
    const eyeY = Number.isFinite(pose0.eyeY) ? pose0.eyeY : seatY + 1.08;
    const eyeZ = Number.isFinite(pose0.eyeZ) ? pose0.eyeZ : seatZ;
    if (!Number.isFinite(seatX) || !Number.isFinite(seatY) || !Number.isFinite(seatZ)) {
      return false;
    }

    const durationSec = Math.max(8, Number(line.durationSec) || (line.id === 'cross-river' ? 38 : 30));
    const initialYaw = Number.isFinite(Number(pose0.yaw)) ? Number(pose0.yaw) : Math.PI;
    const initProgress = clamp(Number(pose0.progress) || 0, 0, 1);

    // 默认第三人称全景构图：一登厢即呈斜侧高位大广角，把整节玻璃轿厢、百里柳江、大桥与群山天际线一次性收入眼底
    let scenicCamYaw = initialYaw;
    let scenicCamPitch = 0.2;
    if (line.id === 'cross-river') {
      scenicCamYaw = resolvedDir === 'to_summit' ? initialYaw + 0.52 : initialYaw - 0.34;
      scenicCamPitch = resolvedDir === 'to_summit' ? 0.22 : 0.2;
    } else if (line.id === 'yufeng-park') {
      scenicCamYaw = resolvedDir === 'to_yufeng' ? initialYaw - 0.36 : initialYaw + 0.34;
      scenicCamPitch = 0.19;
    }

    // 登厢瞬间即刻同步角色坐标至真实轿厢座椅，确保零悬浮、零首帧闪现
    player.teleport?.(seatX, seatZ, seatY, {
      exact: true,
      yaw: scenicCamYaw,
      pitch: scenicCamPitch,
      silent: true,
    });

    activeMode = 'cableway';
    cablewayRide = {
      lineId: line.id || lineId,
      line,
      stationKey,
      cabinIndex,
      direction: resolvedDir,
      dir: resolvedDir,
      progress: initProgress,
      u: initProgress,
      elapsed: 0,
      durationSec,
      viewMode: 'drone',
      initLookPending: { yaw: scenicCamYaw, pitch: scenicCamPitch },
      lastCamYaw: scenicCamYaw,
      userLookIdleSec: 0,
      hasDeparted: false,
    };
    _prevCablePos.set(seatX, seatY, seatZ);

    player.setExternalRide?.(scenicRideController);
    syncCabinLight(true, eyeX, eyeY, eyeZ);
    sound?.playCablewayChime?.('board');
    const routeLabel =
      line.id === 'cross-river'
        ? resolvedDir === 'to_summit'
          ? '风情港 → 马鞍山云端'
          : '马鞍山云端 → 风情港'
        : resolvedDir === 'to_yufeng'
          ? '马鞍山顶 → 立鱼峰'
          : '立鱼峰 → 马鞍山顶';
    hud?.toast?.(`已登厢乘坐${line.name}（${routeLabel}）· 拖动鼠标 360° 赏江，[V] 切换轿厢第一人称`, 3600);
    emitChange(true);
    return true;
  }

  // ============================================================================
  // 3.5s 透明绝壁观光电梯平滑升降
  // ============================================================================
  // 落脚点移到导览牌侧前方，仍在原站点 4.2 米的下山交互范围内。
  function summitExit(station) {
    return { x: station.x + 3, y: station.y, z: station.z - 0.6 };
  }

  function getElevatorAction(pos) {
    if (!pos) return null;
    const st = getElevatorStations();
    const px = Number(pos.x) || 0;
    const py = Number(pos.y) || 0;
    const pz = Number(pos.z) || 0;
    const dFoot = Math.hypot(px - st.foot.x, pz - st.foot.z);
    const dNorth = Math.hypot(px - st.northGate.x, pz - st.northGate.z);
    if (py < 135 && (dFoot <= 11.0 || dNorth <= 15.0)) {
      return {
        dir: 'up',
        dist: Math.min(dFoot, dNorth),
        label: '乘电梯上山 · 云端观景台',
        target: summitExit(st.summit),
        yaw: Math.PI + 0.18,
      };
    }
    const dSummit = Math.hypot(px - st.summit.x, pz - st.summit.z);
    const dEast = Math.hypot(px - st.eastSummit.x, pz - st.eastSummit.z);
    if (py > 140 && (dSummit <= 4.2 || dEast <= 4.2)) {
      return {
        dir: 'down',
        dist: Math.min(dSummit, dEast),
        label: '乘电梯下山 · 返回北门广场',
        target: { x: st.northGate.x, y: st.northGate.y, z: st.northGate.z - 2.5 },
        yaw: Math.PI,
      };
    }
    return null;
  }

  function rideElevator(forceDir = null) {
    if (!player) return false;
    const st = getElevatorStations();
    const act = forceDir
      ? forceDir === 'up'
        ? { dir: 'up', target: summitExit(st.summit), yaw: Math.PI + 0.18 }
        : { dir: 'down', target: { x: st.northGate.x, y: st.northGate.y, z: st.northGate.z - 2.5 }, yaw: Math.PI }
      : getElevatorAction(player.position);
    if (!act) return false;

    if (activeMode !== 'none') exitMode({ silent: true, teleporting: true });

    const shaft = getElevatorShaftPath();
    activeMode = 'elevator';
    elevatorRide = {
      dir: act.dir,
      t: 0,
      dur: 3.5,
      startPos: player.position ? player.position.clone() : new THREE.Vector3(st.northGate.x, st.northGate.y, st.northGate.z),
      targetPos: new THREE.Vector3(act.target.x, act.target.y, act.target.z),
      targetYaw: act.yaw,
      shaft,
    };

    player.setExternalRide?.(scenicRideController);
    sound?.playCablewayChime?.('elevator');
    hud?.toast?.(
      act.dir === 'up'
        ? '透明绝壁观光电梯平稳上行 · 俯瞰百里柳江缓缓展开…'
        : '透明绝壁观光电梯平稳下行 · 正在返回北门广场…',
      2800
    );
    emitChange(true);
    return true;
  }

  // ============================================================================
  // 云顶茶寮 / 观景长椅 / 发光双心明信片拍照 / 观景望远镜
  // ============================================================================
  function orderCloudTea(choiceId = null) {
    let drink = null;
    if (choiceId) {
      drink = TEA_MENU.find((d) => d.id === choiceId || d.name === choiceId) || null;
    }
    if (!drink) {
      drink = TEA_MENU[teaIndex % TEA_MENU.length];
      teaIndex++;
    }
    teaDrinkName = drink.name;
    teaMoodLabel = drink.moodLabel;
    teaMoodSec = 180;
    sound?.playTeaClink?.();
    const buffPayload = {
      active: true,
      drinkId: drink.id,
      drinkName: drink.name,
      remainingSec: 180,
      speedMult: 1.12,
      luckMult: 1.15,
    };
    onTeaBuff?.(buffPayload);
    hud?.toast?.(`${drink.name} · 3 分钟内移速 +12%　好运 +15%`, 3100);
    emitChange(true);
    return drink;
  }

  function findNearbySitSpot(pos) {
    if (!pos) return null;
    const spots = getSitSpots();
    let best = null;
    let bestD = Infinity;
    for (const s of spots) {
      const d = Math.hypot(pos.x - s.pos.x, pos.z - s.pos.z);
      const dy = Math.abs(pos.y - s.pos.y);
      if (d <= 2.6 && dy <= 2.8 && d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function sitAtSpot(spotOrIndex = null) {
    if (!player) return false;
    const spots = getSitSpots();
    let spot = null;
    if (typeof spotOrIndex === 'number') {
      spot = spots[clamp(Math.floor(spotOrIndex), 0, spots.length - 1)] || null;
    } else if (typeof spotOrIndex === 'string') {
      spot = spots.find((s) => s.id === spotOrIndex) || null;
    } else if (spotOrIndex && spotOrIndex.pos) {
      spot = spotOrIndex;
    } else {
      spot = findNearbySitSpot(player.position) || spots[0] || null;
    }
    if (!spot) return false;

    if (activeMode !== 'none') exitMode({ silent: true, teleporting: true });
    const retPos = player.position ? player.position.clone() : new THREE.Vector3(spot.pos.x, spot.pos.y, spot.pos.z + 1.0);
    const retYaw = Number.isFinite(player.lookYaw) ? player.lookYaw : spot.yaw;
    const sitYaw = Number.isFinite(Number(spot.yaw)) ? Number(spot.yaw) : Math.PI;

    // 同步落座朝向与视角：人物面朝 spot.yaw（北向百里柳江/文惠桥/风情港喷泉），镜头落于身后微偏侧面向江景
    player.teleport?.(spot.pos.x, spot.pos.z, spot.pos.y, {
      exact: true,
      yaw: sitYaw,
      pitch: 0.08,
      silent: true,
    });

    activeMode = 'sit';
    sitState = {
      spot: { ...spot, yaw: sitYaw },
      returnPos: retPos,
      returnYaw: retYaw,
      initLookPending: { yaw: sitYaw, pitch: 0.08 },
    };
    player.setExternalRide?.(scenicRideController);
    sound?.playScenicChime?.('sit');
    const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
    hud?.toast?.(
      isTouchUi
        ? `已入座「${spot.label}」· 静赏百里柳江，点击底部「起身」退出`
        : `已入座「${spot.label}」· 静赏百里柳江，[W/Space/F] 起身`,
      3200
    );
    emitChange(true);
    return true;
  }

  function enterHeartPhotoMode(presetIndex = null) {
    if (!player) return false;
    const presets = getPhotoPresets();
    if (!presets.length) return false;
    if (activeMode !== 'none') exitMode({ silent: true, teleporting: true });

    let idx;
    if (presetIndex === null || presetIndex === undefined) {
      const heartIdx = presets.findIndex((p) => String(p.id || '').includes('heart'));
      idx = heartIdx >= 0 ? heartIdx : 0;
    } else {
      idx = ((Math.floor(Number(presetIndex) || 0) % presets.length) + presets.length) % presets.length;
    }
    const retPos = player.position ? player.position.clone() : new THREE.Vector3(-275.0, 178.6, 1427.0);
    const retYaw = Number.isFinite(player.lookYaw) ? player.lookYaw : Math.PI;

    activeMode = 'photo';
    photoState = {
      presetIdx: idx,
      presets,
      returnPos: retPos,
      returnYaw: retYaw,
    };
    player.setExternalRide?.(scenicRideController);
    sound?.playScenicChime?.('photo');
    const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
    hud?.toast?.(
      isTouchUi
        ? `明信片机位：${presets[idx].name} · 点击底栏切换构图或定格留影`
        : `明信片机位：${presets[idx].name} · [Q/E] 切换构图 · [Enter] 留影 · [F/Esc] 退出`,
      3200
    );
    emitChange(true);
    return true;
  }

  function cyclePhotoPreset(delta = 1) {
    if (activeMode !== 'photo' || !photoState || !photoState.presets.length) return false;
    const n = photoState.presets.length;
    photoState.presetIdx = ((photoState.presetIdx + (delta >= 0 ? 1 : -1)) % n + n) % n;
    const cur = photoState.presets[photoState.presetIdx];
    sound?.playUiClick?.();
    hud?.toast?.(`切换构图 (${photoState.presetIdx + 1}/${n})：${cur.name}`, 2200);
    emitChange(true);
    return true;
  }

  function capturePostcard() {
    if (activeMode !== 'photo') return false;
    sound?.playCameraShutter?.();
    const cur = photoState?.presets?.[photoState.presetIdx];
    const presetId = cur?.id || 'heart_portrait';
    const title = `马鞍山 · ${cur?.name || '爱在柳州'}`;
    let savedToWall = false;
    let dataUrl = '';
    try {
      if (typeof engine?.capturePostcard === 'function') {
        dataUrl = engine.capturePostcard();
      } else if (typeof engine?.captureCanvasDataUrl === 'function') {
        dataUrl = engine.captureCanvasDataUrl('image/jpeg', 0.88) || engine.captureCanvasDataUrl('image/png') || '';
      }
    } catch {
      dataUrl = '';
    }
    if (dataUrl) {
      const entry = {
        id: `maanshan_${presetId}_${Date.now()}`,
        title,
        district: '马鞍山云端',
        dataUrl,
        createdAt: Date.now(),
      };
      if (typeof progressStore?.saveScenicPhoto === 'function') {
        savedToWall = Boolean(progressStore.saveScenicPhoto(entry)?.ok);
      }
      if (savedToWall) onPostcardSaved?.(entry);
    }
    if (!savedToWall) {
      hud?.toast?.('明信片保存失败，请稍后再试',2500);
      return false;
    }
    const award = progressStore?.earnScenicStamp?.('photo',presetId);
    hud?.toast?.(`已装裱至客厅照片墙「${title}」${award ? `（+¥${award.coins}）` : ''}`,3200);
    return true;
  }

  function computeLookAnglesFromTo(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const hDist = Math.max(0.001, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);
    const pitch = clamp(-Math.atan2(dy, hDist), -0.65, 0.72);
    return { yaw, pitch };
  }

  // 一层悬挑玻璃观景台半圆中心与安全净空半径（甲板半径 11.8m + 外缘轮廓灯管 11.99m + 净空余量）
  const TIER1_DECK_CX = -290.0;
  const TIER1_DECK_CZ = 1424.0;
  const TIER1_RAIL_CLEAR_R = 12.75;

  /**
   * 计算云端观景望远镜的真实物镜前端视点（越过黄铜镜筒与外缘金属/玻璃护栏及轮廓灯带，确保任意方位与变焦 0 遮挡）
   */
  function computeTelescopeOpticalEye(tele, lookYaw = null) {
    const tp = tele?.pos || { x: -290.0, y: 178.6, z: 1415.5 };
    const baseY = tp.y + 1.72;
    let rx = tp.x - TIER1_DECK_CX;
    let rz = tp.z - TIER1_DECK_CZ;
    let rDist = Math.hypot(rx, rz);
    if (rDist < 0.001) {
      rx = 0;
      rz = -1;
      rDist = 1;
    }
    const nx = rx / rDist;
    const nz = rz / rDist;
    // 先沿望远镜所在外弧法线推出至悬崖护栏外侧 0.75m（完全脱离镜筒自身与正前方金属栏杆/金灯管）
    let ex = TIER1_DECK_CX + nx * TIER1_RAIL_CLEAR_R;
    let ez = TIER1_DECK_CZ + nz * TIER1_RAIL_CLEAR_R;

    // 若横向大角度平摇（例如西望远镜极东望向窑埠方向）视线可能擦过半圆另一侧栏杆，沿水平视线进一步推离半圆净空外
    if (Number.isFinite(lookYaw)) {
      const dx = Math.sin(lookYaw);
      const dz = Math.cos(lookYaw);
      // 仅对朝北/朝崖外方向做半圆弧切线净空推进（避免向南转头时穿入茶寮）
      if (dz < 0.35) {
        const ox = ex - TIER1_DECK_CX;
        const oz = ez - TIER1_DECK_CZ;
        const b = ox * dx + oz * dz;
        const c = ox * ox + oz * oz - TIER1_RAIL_CLEAR_R * TIER1_RAIL_CLEAR_R;
        const disc = b * b - c;
        if (disc > 0 && b < 0) {
          const tExit = -b + Math.sqrt(disc);
          if (tExit > 0 && tExit < 16.0) {
            const push = tExit + 0.45;
            ex += dx * push;
            ez += dz * push;
          }
        }
      }
    }
    return { x: ex, y: baseY, z: ez };
  }

  function enterTelescope(teleIndex = 0) {
    if (!player) return false;
    const list = getTelescopes();
    const tele =
      typeof teleIndex === 'object' && teleIndex?.pos
        ? teleIndex
        : list[clamp(Math.floor(Number(teleIndex) || 0), 0, list.length - 1)] || list[0];
    if (!tele) return false;

    if (activeMode !== 'none') exitMode({ silent: true, teleporting: true });
    const retPos = player.position ? player.position.clone() : new THREE.Vector3(tele.pos.x, tele.pos.y, tele.pos.z + 1.2);
    const retYaw = Number.isFinite(player.lookYaw) ? player.lookYaw : Math.PI;
    const tgt = DEFAULT_TELESCOPE_TARGETS[0];
    const roughAng = computeLookAnglesFromTo(computeTelescopeOpticalEye(tele), tgt.pos);
    const eye = computeTelescopeOpticalEye(tele, roughAng.yaw);
    const ang = computeLookAnglesFromTo(eye, tgt.pos);

    activeMode = 'telescope';
    setWheelBound(true);
    telescopeState = {
      telescope: tele,
      targetIdx: 0,
      yaw: ang.yaw,
      pitch: ang.pitch,
      fov: tgt.fov,
      initLookPending: { yaw: ang.yaw, pitch: ang.pitch },
      returnPos: retPos,
      returnYaw: retYaw,
    };
    player.setExternalRide?.(scenicRideController);
    sound?.playScenicChime?.('telescope');
    if (!awardTelescopeLandmark(tgt)) {
      const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
      hud?.toast?.(
        isTouchUi
          ? `观景望远镜已对焦「${tgt.name}」· 单指拖动平移 · 双指捏合或点击 +/- 变焦`
          : `观景望远镜已对焦「${tgt.name}」· 鼠标/WASD 平移 · [Q/E] 切地标 · [F/Esc] 退出`,
        3200
      );
    }
    emitChange(true);
    return true;
  }

  function focusTelescopeTarget(indexOrDelta, isDelta = false) {
    if (activeMode !== 'telescope' || !telescopeState) return false;
    const n = DEFAULT_TELESCOPE_TARGETS.length;
    const nextIdx = isDelta
      ? (((telescopeState.targetIdx + (indexOrDelta >= 0 ? 1 : -1)) % n) + n) % n
      : clamp(Math.floor(Number(indexOrDelta) || 0), 0, n - 1);
    telescopeState.targetIdx = nextIdx;
    const tgt = DEFAULT_TELESCOPE_TARGETS[nextIdx];
    const roughAng = computeLookAnglesFromTo(computeTelescopeOpticalEye(telescopeState.telescope), tgt.pos);
    const eye = computeTelescopeOpticalEye(telescopeState.telescope, roughAng.yaw);
    const ang = computeLookAnglesFromTo(eye, tgt.pos);
    telescopeState.yaw = ang.yaw;
    telescopeState.pitch = ang.pitch;
    telescopeState.fov = tgt.fov;
    telescopeState.initLookPending = { yaw: ang.yaw, pitch: ang.pitch };
    sound?.playScenicChime?.('telescope');
    if (!awardTelescopeLandmark(tgt)) {
      hud?.toast?.(`望远镜对焦 (${nextIdx + 1}/${n})：${tgt.name}`, 2200);
    }
    emitChange(true);
    return true;
  }

  // 望远镜变焦统一接口（供触控 +/- 按钮、双指捏合与滚轮共用）
  function adjustTelescopeZoom(deltaSteps = 0) {
    if (activeMode !== 'telescope' || !telescopeState) return false;
    const d = Number(deltaSteps);
    if (!Number.isFinite(d) || d === 0) return false;
    telescopeState.fov = clamp(telescopeState.fov - d * 3.2, 11, 36);
    emitChange(false);
    return true;
  }

  // 滚轮缩放望远镜焦距：仅在进入望远镜观景交互态时动态绑定非 passive wheel，退出即解绑，避免常驻阻塞主线程滚动合成
  let wheelBound = false;
  const onWheel = (e) => {
    if (activeMode !== 'telescope' || !telescopeState) return;
    e.preventDefault();
    telescopeState.fov = clamp(telescopeState.fov + (e.deltaY > 0 ? 2.2 : -2.2), 11, 36);
    emitChange(false);
  };
  let savedBodyTouchAction = '';
  function setWheelBound(on) {
    if (typeof window === 'undefined') return;
    const want = Boolean(on);
    if (want === wheelBound) return;
    wheelBound = want;
    if (want) {
      window.addEventListener('wheel', onWheel, { passive: false });
      if (typeof document !== 'undefined' && document.body) {
        savedBodyTouchAction = document.body.style.touchAction || '';
        document.body.style.touchAction = 'none';
      }
    } else {
      window.removeEventListener('wheel', onWheel);
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.touchAction = savedBodyTouchAction;
      }
    }
  }
  let dragLookActive = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let pendingDragDYaw = 0;
  let pendingDragDPitch = 0;
  const scenicTouches = new Map();
  let scenicPinchPrevDist = 0;

  const onScenicPointerDown = (e) => {
    if (activeMode !== 'cableway' && activeMode !== 'sit' && activeMode !== 'telescope') return;
    const target = e.target;
    if (target && typeof target.closest === 'function' && target.closest('#lz-scenic-bar, button, a, input')) return;
    if (e.pointerType === 'touch') {
      if (e.cancelable) e.preventDefault();
      scenicTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (scenicTouches.size === 2) {
        const pts = Array.from(scenicTouches.values());
        scenicPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      } else {
        scenicPinchPrevDist = 0;
      }
      return;
    }
    if (e.button !== 0) return;
    dragLookActive = true;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  };
  const onScenicPointerMove = (e) => {
    if (e.pointerType === 'touch' && scenicTouches.has(e.pointerId)) {
      if (activeMode !== 'cableway' && activeMode !== 'sit' && activeMode !== 'telescope') {
        scenicTouches.clear();
        scenicPinchPrevDist = 0;
        return;
      }
      if (e.cancelable) e.preventDefault();
      const prev = scenicTouches.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (scenicTouches.size === 1) {
        const scale = activeMode === 'telescope' ? 0.0018 : 0.0036;
        pendingDragDYaw -= dx * scale;
        pendingDragDPitch += dy * scale * 0.85;
      } else if (scenicTouches.size >= 2 && activeMode === 'telescope' && telescopeState) {
        const pts = Array.from(scenicTouches.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (scenicPinchPrevDist > 12 && dist > 12) {
          const ratio = clamp(scenicPinchPrevDist / dist, 0.85, 1.18);
          telescopeState.fov = clamp(telescopeState.fov * ratio, 11, 36);
          emitChange(false);
        }
        scenicPinchPrevDist = dist;
      }
      return;
    }
    if (!dragLookActive) return;
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      dragLookActive = false;
      return;
    }
    const dx = e.clientX - dragLastX;
    const dy = e.clientY - dragLastY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    const scale = activeMode === 'telescope' ? 0.0014 : 0.0032;
    pendingDragDYaw -= dx * scale;
    pendingDragDPitch += dy * scale * 0.85;
  };
  const onScenicPointerUp = (e) => {
    if (e && scenicTouches.has(e.pointerId)) {
      scenicTouches.delete(e.pointerId);
      if (scenicTouches.size < 2) {
        scenicPinchPrevDist = 0;
      } else {
        const pts = Array.from(scenicTouches.values());
        scenicPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    }
    dragLookActive = false;
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onScenicPointerDown, { passive: false });
    window.addEventListener('pointermove', onScenicPointerMove, { passive: false });
    window.addEventListener('pointerup', onScenicPointerUp, { passive: true });
    window.addEventListener('pointercancel', onScenicPointerUp, { passive: true });
  }

  function applyCablewayRidePose(dt, api) {
    if (activeMode !== 'cableway' || !cablewayRide || !api) return;
    const ride = cablewayRide;
    const hasCabinApi = typeof ride.line?.getCabinPose === 'function';

    if (ride.initLookPending) {
      api.setLookAngles(ride.initLookPending.yaw, ride.initLookPending.pitch);
      ride.lastCamYaw = ride.initLookPending.yaw;
      ride.initLookPending = null;
    }

    // 键盘辅助平滑环顾（方便未锁指针时左右旋转看风景）
    const yawStep = dt * 1.15;
    if (api.keys?.has('KeyA') || api.keys?.has('ArrowLeft')) api.addLookYawDelta(yawStep);
    if (api.keys?.has('KeyD') || api.keys?.has('ArrowRight')) api.addLookYawDelta(-yawStep);

    ride.elapsed += dt;
    // 0 滞后同帧推进真实轿厢 InstancedMesh 矩阵（advance 内部会跳过主循环末的重复推进，确保玩家与轿厢误差 <0.001m）
    if (typeof ride.line?.advance === 'function') {
      ride.line.advance(dt);
    } else if (!hasCabinApi) {
      ride.u = clamp(ride.elapsed / ride.durationSec, 0, 1);
      ride.progress = ride.u;
    }

    const pose = sampleActiveCablewayPose(ride);
    if (!pose) {
      exitMode({ silent: false, arriveAtTarget: true });
      return;
    }

    const seatX = Number.isFinite(pose.seatX) ? pose.seatX : Number(pose.x);
    const seatY = Number.isFinite(pose.seatY) ? pose.seatY : Number(pose.y) - 1.02;
    const seatZ = Number.isFinite(pose.seatZ) ? pose.seatZ : Number(pose.z);
    const eyeX = Number.isFinite(pose.eyeX) ? pose.eyeX : seatX;
    const eyeY = Number.isFinite(pose.eyeY) ? pose.eyeY : seatY + 1.08;
    const eyeZ = Number.isFinite(pose.eyeZ) ? pose.eyeZ : seatZ;
    const centerX = Number.isFinite(pose.cabinCenterX) ? pose.cabinCenterX : eyeX;
    const centerY = Number.isFinite(pose.cabinCenterY) ? pose.cabinCenterY : eyeY - 0.16;
    const centerZ = Number.isFinite(pose.cabinCenterZ) ? pose.cabinCenterZ : eyeZ;

    if (!Number.isFinite(seatX) || !Number.isFinite(seatY) || !Number.isFinite(seatZ)) {
      exitMode({ silent: false, arriveAtTarget: true });
      return;
    }

    const prog = Number.isFinite(pose.progress) ? clamp(pose.progress, 0, 1) : ride.u;
    ride.progress = prog;
    ride.u = prog;
    if (prog >= 0.08 && prog <= 0.92) {
      ride.hasDeparted = true;
    }

    const speed =
      dt > 0.0001
        ? Math.hypot(seatX - _prevCablePos.x, seatY - _prevCablePos.y, seatZ - _prevCablePos.z) / dt
        : 8;
    _prevCablePos.set(seatX, seatY, seatZ);
    sound?.updateCablewayAmbience?.(true, speed, eyeY);

    const cabinYaw = Number.isFinite(Number(pose.yaw)) ? Number(pose.yaw) : Math.PI;
    // 精准安放角色于真实移动轿厢内座椅 (pose.seatX, pose.seatY, pose.seatZ)，与实时 InstancedMesh 矩阵完全对齐
    api.setPose(seatX, seatY, seatZ, cabinYaw, { carPassenger: true, face: 'smile', speed: 0 }, dt);
    syncCabinLight(true, eyeX, eyeY, eyeZ);

    // 若玩家超过 2.5s 未拖动镜头，轻柔平摇面向江心绝佳视角
    if (Math.abs(api.camYaw - ride.lastCamYaw) > 0.002) {
      ride.userLookIdleSec = 0;
      ride.lastCamYaw = api.camYaw;
    } else {
      ride.userLookIdleSec += dt;
      if (ride.userLookIdleSec > 2.5 && ride.viewMode === 'interior') {
        const scenicTargetYaw = Math.atan2(-360 - eyeX, 420 - eyeZ);
        const nextYaw = lerpAngle(api.camYaw, scenicTargetYaw, Math.min(1, dt * 0.35));
        api.setLookAngles(nextYaw, api.camPitch);
        ride.lastCamYaw = nextYaw;
      }
    }

    if (!api.photo) {
      if (ride.viewMode === 'drone') {
        const dist = ride.lineId === 'yufeng-park' ? 9.0 : 10.4;
        const pitch = clamp(api.camPitch, -0.32, 0.72);
        const yaw = api.camYaw;
        const cp = Math.cos(pitch);
        // 电影级第三人称云端跟拍：把整节玻璃轿厢置于中下部，百里柳江、大桥与喀斯特群山全景铺满画幅
        _lookPos.set(centerX, centerY + 0.35, centerZ);
        _camPos.set(
          centerX - Math.sin(yaw) * cp * dist,
          centerY + Math.sin(pitch) * dist + 1.55,
          centerZ - Math.cos(yaw) * cp * dist
        );
        api.applyChaseCamera(dt, _camPos, _lookPos, 58);
      } else {
        _eyeVec.set(eyeX, eyeY, eyeZ);
        api.applyFirstPersonCamera(dt, _eyeVec, 64, 0.2);
      }
    }

    emitChange(false);

    const arrived = Boolean(pose.arrived) && (ride.hasDeparted || prog >= 0.90 || ride.elapsed >= 2.0);
    if (arrived) {
      exitMode({ silent: false, arriveAtTarget: true });
    }
  }

  // ============================================================================
  // 统一外部接管控制器（供 PlayerController.setExternalRide 驱动）
  // ============================================================================
  const scenicRideController = {
    get restPose() {
      return activeMode === 'sit' ? REST_SEAT : 0;
    },
    get restExit() {
      return sitState?.returnPos;
    },
    onReplaced() {
      if (activeMode === 'sit') exitMode({ silent: true });
    },
    onTeleport() {
      exitMode({ silent: true, teleporting: true });
    },
    onKeyDown(e) {
      if (!e || activeMode === 'none') return false;

      if (activeMode === 'cableway' && cablewayRide) {
        if (e.code === 'KeyV' && !e.repeat) {
          cablewayRide.viewMode = cablewayRide.viewMode === 'interior' ? 'drone' : 'interior';
          sound?.playUiClick?.();
          hud?.toast?.(
            cablewayRide.viewMode === 'drone' ? '已切换至：第三人称全景视角' : '已切换至：轿厢第一人称视角',
            1800
          );
          emitChange(true);
          return true;
        }
        // 严禁快速跳过/瞬移到达，Space 不再跳过缆车全程乘坐
        if (e.code === 'Space') {
          e.preventDefault();
          return true;
        }
        if (e.code === 'KeyE' || e.code === 'KeyC' || e.code === 'KeyR') return true;
        return false;
      }

      if (activeMode === 'elevator' && elevatorRide) {
        if (e.code === 'Space') {
          e.preventDefault();
          return true;
        }
        if (e.code === 'KeyE' || e.code === 'KeyV' || e.code === 'KeyC' || e.code === 'KeyR') return true;
        return false;
      }

      if (activeMode === 'sit' && sitState) {
        if (
          !e.repeat &&
          (e.code === 'KeyW' ||
            e.code === 'KeyS' ||
            e.code === 'KeyA' ||
            e.code === 'KeyD' ||
            e.code === 'Space' ||
            e.code === 'KeyF' ||
            e.code === 'Escape')
        ) {
          if (e.code === 'Space') e.preventDefault();
          exitMode({ silent: false });
          return true;
        }
        return false;
      }

      if (activeMode === 'photo' && photoState) {
        if (!e.repeat && (e.code === 'KeyQ' || e.code === 'ArrowLeft')) {
          cyclePhotoPreset(-1);
          return true;
        }
        if (!e.repeat && (e.code === 'KeyE' || e.code === 'ArrowRight')) {
          cyclePhotoPreset(1);
          return true;
        }
        if (!e.repeat && (e.code === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          capturePostcard();
          return true;
        }
        if (!e.repeat && (e.code === 'KeyF' || e.code === 'Escape')) {
          exitMode({ silent: false });
          return true;
        }
        return true;
      }

      if (activeMode === 'telescope' && telescopeState) {
        if (!e.repeat && (e.code === 'KeyQ' || e.code === 'BracketLeft')) {
          focusTelescopeTarget(-1, true);
          return true;
        }
        if (!e.repeat && (e.code === 'KeyE' || e.code === 'BracketRight')) {
          focusTelescopeTarget(1, true);
          return true;
        }
        if (!e.repeat && /^Digit[1-4]$/.test(e.code)) {
          focusTelescopeTarget(Number(e.code.charAt(5)) - 1, false);
          return true;
        }
        if (!e.repeat && (e.code === 'KeyF' || e.code === 'Escape')) {
          exitMode({ silent: false });
          return true;
        }
        if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' || e.code.startsWith('Arrow')) {
          return true;
        }
        return false;
      }

      return false;
    },
    update(dt, api) {
      if (pendingDragDYaw !== 0 || pendingDragDPitch !== 0) {
        api.setLookAngles(api.camYaw + pendingDragDYaw, clamp(api.camPitch + pendingDragDPitch, -0.72, 0.95));
        pendingDragDYaw = 0;
        pendingDragDPitch = 0;
      }
      if (activeMode === 'cableway' && cablewayRide) {
        applyCablewayRidePose(dt, api);
        return;
      }

      if (activeMode === 'elevator' && elevatorRide) {
        const er = elevatorRide;
        er.t += dt;
        const u = smoothstep01(er.t / er.dur);
        const y0 = er.dir === 'up' ? er.shaft.minY : er.shaft.maxY;
        const y1 = er.dir === 'up' ? er.shaft.maxY : er.shaft.minY;
        const curY = THREE.MathUtils.lerp(y0, y1, u);

        // 沿西北悬崖透明玻璃井道外侧平滑升空/降落，面向百里柳江全景
        const outDist = 5.4;
        const sx = er.shaft.x;
        const sz = er.shaft.z;
        const lookOutX = sx + Math.sin(er.shaft.yaw) * -outDist;
        const lookOutZ = sz - Math.cos(er.shaft.yaw) * outDist;

        api.setPose(sx, curY - 1.1, sz, Math.PI, { speed: 0, grounded: true, velY: 0, turnRate: 0, crouch: 0, emote: null }, dt);
        sound?.updateCablewayAmbience?.(true, 12 * Math.sin(u * Math.PI), curY);

        if (!api.photo) {
          _camPos.set(lookOutX, curY + 1.5, lookOutZ);
          // 随着升高视线自然望向风情港、文惠桥与城中半岛天际线
          const lookY = THREE.MathUtils.lerp(curY * 0.45 + 6, 42, u);
          _lookPos.set(-290, lookY, 640);
          api.applyChaseCamera(dt, _camPos, _lookPos, 58);
        }

        emitChange(false);
        if (er.t >= er.dur) {
          exitMode({ silent: false, arriveAtTarget: true });
        }
        return;
      }

      if (activeMode === 'sit' && sitState) {
        if (api.movingStick && !api.photo && !player.isInputLocked) {
          exitMode({ silent: true });
          return;
        }
        if (sitState.initLookPending) {
          api.setLookAngles(sitState.initLookPending.yaw, sitState.initLookPending.pitch);
          sitState.initLookPending = null;
        }
        const sp = sitState.spot;
        // 将角色优雅安放于长椅/茶座上，面朝 spot.yaw（北向百里柳江天际线）
        api.setPose(sp.pos.x, sp.pos.y, sp.pos.z, sp.yaw, { rest: REST_SEAT, face: 'smile', speed: 0 }, dt);

        if (!api.photo) {
          const isTeaSpot = String(sp.id || '').startsWith('tea_');
          const dist = isTeaSpot ? 2.25 : 2.75;
          const shoulder = isTeaSpot ? 0.38 : 0.32;
          const yaw = api.camYaw;
          const pitch = clamp(api.camPitch, -0.22, 0.65);
          const fx = Math.sin(yaw);
          const fz = Math.cos(yaw);
          const rx = -fz;
          const rz = fx;
          const cp = Math.cos(pitch);
          _lookPos.set(sp.pos.x + fx * 0.75 + rx * 0.18, sp.pos.y + 0.98, sp.pos.z + fz * 0.75 + rz * 0.18);
          _camPos.set(
            sp.pos.x + rx * shoulder - fx * cp * dist,
            sp.pos.y + 1.24 + Math.sin(pitch) * dist,
            sp.pos.z + rz * shoulder - fz * cp * dist
          );
          api.applyChaseCamera(dt, _camPos, _lookPos, 58);
        }
        return;
      }

      if (activeMode === 'photo' && photoState) {
        const cur = photoState.presets[photoState.presetIdx] || DEFAULT_PHOTO_PRESETS[0];
        api.setPose(
          cur.avatarPos.x,
          cur.avatarPos.y,
          cur.avatarPos.z,
          cur.avatarYaw,
          { speed: 0, grounded: true, contactShadow: true, velY: 0, turnRate: 0, crouch: 0, face: 'smile', emote: null },
          dt
        );
        if (!api.photo) {
          _camPos.set(cur.camPos.x, cur.camPos.y, cur.camPos.z);
          _lookPos.set(cur.target.x, cur.target.y, cur.target.z);
          api.applyChaseCamera(dt, _camPos, _lookPos, cur.fov);
        }
        return;
      }

      if (activeMode === 'telescope' && telescopeState) {
        const ts = telescopeState;
        if (ts.initLookPending) {
          api.setLookAngles(ts.initLookPending.yaw, ts.initLookPending.pitch);
          ts.initLookPending = null;
        }

        // WASD / 方向键精细平移望远镜视角
        const panSpeed = dt * (0.28 * (ts.fov / 20));
        let dyaw = 0;
        let dpitch = 0;
        if (api.keys?.has('KeyA') || api.keys?.has('ArrowLeft')) dyaw += panSpeed;
        if (api.keys?.has('KeyD') || api.keys?.has('ArrowRight')) dyaw -= panSpeed;
        if (api.keys?.has('KeyW') || api.keys?.has('ArrowUp')) dpitch -= panSpeed * 0.7;
        if (api.keys?.has('KeyS') || api.keys?.has('ArrowDown')) dpitch += panSpeed * 0.7;
        if (dyaw !== 0 || dpitch !== 0) {
          api.setLookAngles(api.camYaw + dyaw, clamp(api.camPitch + dpitch, -0.58, 0.68));
        }
        ts.yaw = api.camYaw;
        ts.pitch = api.camPitch;

        const tp = ts.telescope.pos;
        api.setPose(tp.x, tp.y, tp.z + 0.55, ts.yaw, { speed: 0, grounded: true, velY: 0, turnRate: 0, crouch: 0, emote: null }, dt);

        if (!api.photo) {
          const optEye = computeTelescopeOpticalEye(ts.telescope, ts.yaw);
          _eyeVec.set(optEye.x, optEye.y, optEye.z);
          api.applyFirstPersonCamera(dt, _eyeVec, ts.fov, 0.2);
        }
        return;
      }

      exitMode({ silent: true, teleporting: true });
    },
  };

  // ============================================================================
  // 统一近身交互查询与触发（对接 main.js 的 [F] / [G] 键）
  // ============================================================================
  function getNearbyInteraction(pos = player?.position) {
    if (!pos || activeMode !== 'none') return null;

    // 汇总所有处于有效交互半径内的候选设施并按实际距离最近优先，复用模块级临时数组零每帧 GC
    const candidates = _nearbyCandidatesScratch;
    candidates.length = 0;

    // 1. 双线缆车站（风情港、马鞍山跨江站、马鞍山鱼峰换乘站、立鱼峰站）
    const cw = findNearbyCablewayBoarding(pos);
    if (cw) {
      candidates.push({
        dist: cw.dist,
        type: 'cableway',
        key: 'F',
        label: cw.prompt,
        ready: cw.ready,
        waitSec: cw.waitSec,
        cabinIndex: cw.cabinIndex,
        direction: cw.direction,
        stationKey: cw.stationKey,
        data: cw,
      });
    }

    // 2. 绝壁透明观光电梯（北门广场 / 山麓入口 / 178.6m 山顶站，山顶严格收紧至 <= 4.2m）
    const elev = getElevatorAction(pos);
    if (elev) {
      candidates.push({ dist: elev.dist, type: 'elevator', key: 'F', label: elev.label, data: elev });
    }

    // 3. 发光「爱在柳州」双心打卡框（已移除玩家主动马鞍山开灯触发，避免普通玩家一键强制天黑）
    const hf = getHeartFrame();
    const dHf = Math.hypot(pos.x - hf.pos.x, pos.z - hf.pos.z);
    if (dHf <= 4.0 && Math.abs(pos.y - hf.pos.y) <= 3.2) {
      candidates.push({
        dist: dHf,
        type: 'photo',
        key: 'F',
        label: '「爱在柳州」双心明信片构图留影（无界面影院模式）',
        data: hf,
      });
    }

    // 5. 云顶茶寮（手打紫荆柠檬茶 / 热柳州油茶）
    const tb = getTeaBar();
    const dTb = Math.hypot(pos.x - tb.counterPos.x, pos.z - tb.counterPos.z);
    if (dTb <= 4.0 && Math.abs(pos.y - tb.counterPos.y) <= 3.2) {
      const nextDrink = TEA_MENU[teaIndex % TEA_MENU.length];
      candidates.push({
        dist: dTb,
        type: 'tea',
        key: 'F',
        label: `云顶茶寮 · 点一杯${nextDrink.name}`,
        data: tb,
      });
    }

    // 6. 绝壁黄铜观景望远镜
    const teles = getTelescopes();
    for (let i = 0; i < teles.length; i++) {
      const t = teles[i];
      const dTele = Math.hypot(pos.x - t.pos.x, pos.z - t.pos.z);
      if (dTele <= 2.8 && Math.abs(pos.y - t.pos.y) <= 3.0) {
        candidates.push({
          dist: dTele,
          type: 'telescope',
          key: 'F',
          label: '使用云端观景望远镜（远眺地王 303m / 文惠桥 / 喷泉 / 窑埠）',
          data: { telescope: t, index: i },
        });
      }
    }

    // 7. 云端观景长椅 / 茶寮观江座
    const spot = findNearbySitSpot(pos);
    if (spot) {
      const dSit = Math.hypot(pos.x - spot.pos.x, pos.z - spot.pos.z);
      candidates.push({
        dist: dSit,
        type: 'sit',
        key: 'F',
        label: `落座「${spot.label}」静赏百里柳江`,
        data: spot,
      });
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0];
  }

  function getInteractPrompt(pos = player?.position) {
    if (activeMode !== 'none') return null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastExitAtMs < 180) return null;
    const hit = getNearbyInteraction(pos);
    if (!hit) return null;
    if (hit.type === 'cableway') {
      return {
        key: hit.key,
        label: hit.label,
        ready: hit.ready,
        waitSec: hit.waitSec,
        cabinIndex: hit.cabinIndex,
        direction: hit.direction,
      };
    }
    return { key: hit.key, label: hit.label, touchButtonOnly: hit.type === 'elevator' };
  }

  function triggerInteract(pos = player?.position) {
    if (activeMode === 'photo' || activeMode === 'telescope' || activeMode === 'sit') {
      exitMode({ silent: false });
      return true;
    }
    if (activeMode !== 'none') return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastExitAtMs < 180) return false;
    const hit = getNearbyInteraction(pos);
    if (!hit) return false;
    if (hit.type === 'cableway') {
      if (hit.ready === false) {
        const waitS = Math.max(1, Math.ceil(Number(hit.waitSec) || 1));
        sound?.playUiClick?.();
        hud?.toast?.(`缆车即将进站，请稍候约 ${waitS} 秒登厢！`, 2600);
        return true;
      }
      return boardCableway(hit.data.lineId, hit.direction, {
        stationKey: hit.stationKey,
        cabinIndex: hit.cabinIndex,
      });
    }
    if (hit.type === 'elevator') {
      return rideElevator(hit.data.dir);
    }
    if (hit.type === 'photo') {
      return enterHeartPhotoMode();
    }
    if (hit.type === 'tea') {
      orderCloudTea();
      return true;
    }
    if (hit.type === 'telescope') {
      return enterTelescope(hit.data.index);
    }
    if (hit.type === 'sit') {
      return sitAtSpot(hit.data);
    }
    return false;
  }

  function handleLightingHotkey() {
    // 已取消玩家手动开灯快捷键（仅保留 19:30 自然昼夜流转自动亮灯与作者专属时间/天气控制）
    return false;
  }

  // ============================================================================
  // 未来烟花大秀舞台元数据接口（getFireworkStageMeta）
  // ============================================================================
  function getFireworkStageMeta() {
    const base = scenicMountainData?.fireworkStageMeta || {};
    const viewOrigin = base.viewOrigin || { x: -290.0, y: 180.4, z: 1420.0 };
    const clearBearingDeg = Array.isArray(base.clearBearingDeg) && base.clearBearingDeg.length === 2
      ? base.clearBearingDeg
      : [-135, 135];
    const launchAnchors =
      Array.isArray(base.launchAnchors) && base.launchAnchors.length > 0
        ? base.launchAnchors
        : DEFAULT_FIREWORK_ANCHORS;
    const photoPresets = getPhotoPresets();
    const cameraPresets =
      Array.isArray(base.cameraPresets) && base.cameraPresets.length > 0
        ? base.cameraPresets
        : photoPresets;

    return {
      viewOrigin,
      clearBearingDeg,
      launchAnchors,
      cameraPresets,
      photoPresets,
      amphitheaterCenter: { x: -274.0, y: 180.4, z: 1448.0 },
      heartFrame: getHeartFrame(),
    };
  }

  // ============================================================================
  // 快捷传送助手（供探索弹窗/指南按钮调用）
  // ============================================================================
  function teleportToFengqingCableway() {
    if (!player) return false;
    exitMode({ silent: true, teleporting: true });
    const fq = crossRiverCableway?.stations?.fengqing || { x: -346.0, y: 0.2, z: 492.0, yaw: 0.1 };
    const gy = collision?.sampleWalkableY?.(fq.x, fq.z - 6.0, fq.y)?.y ?? mapCtx?.sampleHeight?.(fq.x, fq.z - 6.0) ?? fq.y;
    player.teleport?.(fq.x, fq.z - 6.0, Math.max(-1.5, gy) + 0.1, {
      exact: true,
      yaw: 0.05,
      pitch: 0.08,
      silent: true,
    });
    sound?.playTeleport?.();
    const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
    hud?.toast?.(
      isTouchUi
        ? '已抵达风情港跨江缆车站 · 点击「互动」乘玻璃缆车直达马鞍山顶！'
        : '已抵达风情港跨江缆车站 · 按 [F] 乘玻璃缆车飞跃百里柳江直达马鞍山顶！',
      3400
    );
    return true;
  }

  function teleportToNorthGate() {
    if (!player) return false;
    exitMode({ silent: true, teleporting: true });
    const nx = -260.0;
    const nz = 1247.0;
    const gy = collision?.sampleWalkableY?.(nx, nz, 4.0)?.y ?? mapCtx?.sampleHeight?.(nx, nz) ?? 4.0;
    player.teleport?.(nx, nz, gy + 0.1, {
      exact: true,
      yaw: 0.0,
      pitch: 0.12,
      silent: true,
    });
    sound?.playTeleport?.();
    const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
    hud?.toast?.(
      isTouchUi
        ? '已抵达马鞍山公园北门广场 · 可徒步登顶，或点击「互动」乘绝壁透明电梯！'
        : '已抵达马鞍山公园北门广场 · 可拾青石台阶徒步登顶，或按 [F] 乘绝壁透明电梯！',
      3400
    );
    return true;
  }

  function teleportToSummit() {
    if (!player) return false;
    exitMode({ silent: true, teleporting: true });
    const st = getElevatorStations().summit;
    player.teleport?.(st.x, st.z, st.y + 0.12, {
      exact: true,
      yaw: Math.PI + 0.12,
      pitch: 0.08,
      silent: true,
    });
    sound?.playTeleport?.();
    hud?.toast?.('已抵达马鞍山 178.6m 云端观景台 · 360° 俯瞰百里柳江全景！', 3400);
    return true;
  }

  // ============================================================================
  // 每帧更新 & HUD 状态快照
  // ============================================================================
  function update(dt = 0.016) {
    const step = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
    if (teaMoodSec > 0) {
      teaMoodSec = Math.max(0, teaMoodSec - step);
      if (teaMoodSec <= 0) {
        teaDrinkName = '';
        teaMoodLabel = '';
        emitChange(true);
      }
    }
    updateLightingCeremony(step);
  }

  function getState() {
    const onSummit = isOnMaanshanSummit(player?.position);
    const cablePct = cablewayRide ? Math.round(cablewayRide.u * 100) : 0;
    const elevPct = elevatorRide ? Math.round(clamp(elevatorRide.t / elevatorRide.dur, 0, 1) * 100) : 0;
    const curPhoto =
      activeMode === 'photo' && photoState
        ? photoState.presets[photoState.presetIdx] || null
        : null;
    const curTeleTarget =
      activeMode === 'telescope' && telescopeState
        ? DEFAULT_TELESCOPE_TARGETS[telescopeState.targetIdx] || DEFAULT_TELESCOPE_TARGETS[0]
        : null;
    const ceremonyActive =
      lighting.phase === 'twilight_shift' ||
      lighting.phase === 'countdown' ||
      lighting.phase === 'waves' ||
      lighting.phase === 'finale';
    const cinemaMode =
      activeMode === 'photo' ||
      activeMode === 'telescope' ||
      activeMode === 'cableway' ||
      activeMode === 'elevator' ||
      lighting.phase === 'countdown' ||
      lighting.phase === 'waves';

    return {
      mode: activeMode,
      onSummit,
      cinemaMode,
      cableway: cablewayRide
        ? {
            lineId: cablewayRide.lineId,
            name: cablewayRide.line?.name || '百里柳江观光缆车',
            cabinIndex: cablewayRide.cabinIndex,
            direction: cablewayRide.direction,
            dir: cablewayRide.direction,
            progress: cablewayRide.progress,
            pct: cablePct,
            viewMode: cablewayRide.viewMode,
          }
        : null,
      elevator: elevatorRide
        ? {
            dir: elevatorRide.dir,
            pct: elevPct,
          }
        : null,
      sit: sitState ? { id: sitState.spot.id, label: sitState.spot.label } : null,
      photo: photoState
        ? {
            index: photoState.presetIdx,
            total: photoState.presets.length,
            preset: curPhoto,
          }
        : null,
      telescope: telescopeState
        ? {
            targetIdx: telescopeState.targetIdx,
            total: DEFAULT_TELESCOPE_TARGETS.length,
            targetName: curTeleTarget.name,
            fov: Number(telescopeState.fov.toFixed(1)),
          }
        : null,
      tea: teaMoodSec > 0 ? { drinkName: teaDrinkName, label: teaMoodLabel, remainSec: Math.ceil(teaMoodSec) } : null,
      lighting: {
        active: ceremonyActive,
        phase: lighting.phase,
        countdownNum: lighting.countdownNum,
        waveProgress: Number(lighting.waveProgress.toFixed(3)),
        waveStage:
          lighting.phase === 'waves'
            ? lighting.waveProgress < 0.36
              ? 1
              : lighting.waveProgress < 0.68
                ? 2
                : 3
            : lighting.phase === 'finale'
              ? 3
              : 0,
        caption: lighting.caption,
        completedCount: lighting.completedCount,
      },
    };
  }

  function getHudState() {
    const s = getState();
    const visible = Boolean(s.mode !== 'none' || s.lighting.active || s.onSummit);
    return {
      visible,
      ...s,
    };
  }

  function dispose() {
    exitMode({ silent: true, teleporting: true });
    setWheelBound(false);
    nightLightsLayer?.userData?.setLightingWave?.(null);
    collision?.unregisterCustomSurfaceProvider?.('maanshan-scenic');
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onScenicPointerDown);
      window.removeEventListener('pointermove', onScenicPointerMove);
      window.removeEventListener('pointerup', onScenicPointerUp);
      window.removeEventListener('pointercancel', onScenicPointerUp);
    }
    scenicTouches.clear();
    scenicPinchPrevDist = 0;
    listeners.clear();
  }

  return {
    update,
    getState,
    getHudState,
    onStateChange,
    isActive: () => activeMode !== 'none',
    isOnMaanshanSummit,
    getElevatorStations,
    getNearbyInteraction,
    getInteractPrompt,
    triggerInteract,
    handleLightingHotkey,
    startLightingCeremony,
    cancelLightingCeremony,
    boardCableway,
    rideElevator,
    orderCloudTea,
    getActiveTeaBuff: () => ({
      active: teaMoodSec > 0,
      remainingSec: Math.max(0, Math.ceil(teaMoodSec)),
      drinkName: teaDrinkName || '',
      speedMult: teaMoodSec > 0 ? 1.12 : 1.0,
      luckMult: teaMoodSec > 0 ? 1.15 : 1.0,
    }),
    getSpottedLandmarksCount: () => progressStore?.getSpottedLandmarksCount?.() || 0,
    sitAtSpot,
    enterSit: sitAtSpot,
    enterHeartPhotoMode,
    cyclePhotoPreset,
    capturePostcard,
    enterTelescope,
    focusTelescopeTarget,
    adjustTelescopeZoom,
    exitMode,
    getFireworkStageMeta,
    teleportToFengqingCableway,
    teleportToNorthGate,
    teleportToSummit,
    getStationsMeta: () => ({
      crossRiver: crossRiverCableway?.stations || null,
      yufeng: yufengCableway?.stations || null,
      elevator: getElevatorStations(),
      elevatorShaftPath: getElevatorShaftPath(),
      teaBar: getTeaBar(),
      heartFrame: getHeartFrame(),
      telescopes: getTelescopes(),
      lightingPedestal: getLightingPedestal(),
      sitSpots: getSitSpots(),
    }),
    dispose,
  };
}
