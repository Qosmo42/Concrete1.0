/**
 * 表情与动作库（Emotes）
 *
 * 4 页 × 8 个，全部是程序化姿势：pose(t) 返回各关节的目标旋转（弧度），由 StreetAvatar 按权重混合到当前姿势上。
 * 关节键：hips spine chest neck | sL eL hL（左肩/肘/手） sR eR hR | tL kL aL（左髋/膝/踝） tR kR aR
 * 约定：肩 x 负 = 手臂前抬，肩 z（左正右负）= 侧抬；肘 x 负 = 屈肘；髋 x 负 = 大腿前抬；膝 x 正 = 屈膝；脊柱 x 正 = 前弯。
 * hipsY：髋部高度偏移（米）。face：脸部表情。bubble：头顶气泡。props：手持道具。
 */

const TAU = Math.PI * 2;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const env = (t, d, inT = 0.35, outT = 0.35) => sm(0, inT, t) * (1 - sm(d - outT, d, t));

// 预分配姿态槽（零每帧对象与数组 GC，数值与原公式严格一致）
const set3 = (arr, x, y, z) => {
  arr[0] = x;
  arr[1] = y;
  arr[2] = z;
  return arr;
};

const POSE_POINT = Object.freeze({ sR: [-1.5, 0, -0.35], eR: [-0.05, 0, 0], sL: [0.1, 0, 0.18], chest: [0, -0.25, 0], neck: [0, -0.2, 0] });
const POSE_SALUTE = Object.freeze({ sR: [-0.3, 0, -1.5], eR: [-2.35, 0, 0], hR: [0, 0, 0.3], sL: [0.02, 0, 0.06], eL: [-0.05, 0, 0], spine: [-0.04, 0, 0], tL: [0, 0, 0], tR: [0, 0, 0], kL: [0, 0, 0], kR: [0, 0, 0] });
const POSE_THUMBSUP = Object.freeze({ sR: [-1.25, 0, -0.25], eR: [-0.95, 0, 0], hR: [0, 0, 0], neck: [0, 0, 0.1] });
const POSE_PEACE = Object.freeze({ sR: [-0.45, 0, -1.05], eR: [-2.15, 0, 0], neck: [0, 0.1, -0.2], hipsY: 0, tL: [0, 0, 0.12] });
const POSE_SPEECHLESS = Object.freeze({ sL: [0.05, 0, 0.1], sR: [0.05, 0, -0.1], eL: [-0.1, 0, 0], eR: [-0.1, 0, 0], neck: [0.1, 0, -0.1] });
const POSE_HEART = Object.freeze({ sL: [-0.25, 0, 2.55], eL: [-0.35, 0, 1.35], hL: [0, 0, 0.6], sR: [-0.25, 0, -2.55], eR: [-0.35, 0, -1.35], hR: [0, 0, -0.6], neck: [-0.05, 0, 0.12], hipsY: 0.01 });

const ROBOT_FRAMES = Object.freeze([
  Object.freeze({ sL: [0, 0, 1.57], eL: [-1.57, 0, 0], sR: [0.2, 0, -0.1], eR: [-1.57, 0, 0], chest: [0, 0.4, 0], neck: [0, 0.6, 0], kL: [0.15, 0, 0], kR: [0.15, 0, 0] }),
  Object.freeze({ sL: [0.2, 0, 0.1], eL: [-1.57, 0, 0], sR: [0, 0, -1.57], eR: [-1.57, 0, 0], chest: [0, -0.4, 0], neck: [0, -0.6, 0], kL: [0.15, 0, 0], kR: [0.15, 0, 0] }),
  Object.freeze({ sL: [-1.57, 0, 0.1], eL: [0, 0, 0], sR: [-1.57, 0, -0.1], eR: [0, 0, 0], chest: [0, 0, 0], neck: [0.3, 0, 0], hipsY: -0.08, kL: [0.15, 0, 0], kR: [0.15, 0, 0] }),
  Object.freeze({ sL: [0, 0, 1.57], eL: [0, 0, 0], sR: [0, 0, -1.57], eR: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0.3], hipsY: 0, kL: [0.15, 0, 0], kR: [0.15, 0, 0] }),
]);

// 动态表情复用暂存姿态对象（StreetAvatar.applyEmote 同步消费，零 GC 分配）
const S_WAVE = { sR: [0.15, 0, -2.55], eR: [0, 0, 0], hR: [0, 0, 0], neck: [0, -0.15, 0.08], chest: [0, -0.1, 0] };
const S_CLAP = { sL: [-1.2, 0, 0], sR: [-1.2, 0, 0], eL: [-0.75, 0, 0], eR: [-0.75, 0, 0], neck: [0.05, 0, 0] };
const S_SHRUG = { sL: [-0.2, 0, 0.32], sR: [-0.2, 0, -0.32], eL: [-1.45, 0.5, 0], eR: [-1.45, -0.5, 0], hL: [0, 0, 0.6], hR: [0, 0, -0.6], neck: [0, 0, 0.18], hipsY: 0, chest: [0, 0, 0] };
const S_BOW = { spine: [0, 0, 0], neck: [0, 0, 0], sL: [0, 0, 0.05], sR: [0, 0, -0.05], eL: [-0.05, 0, 0], eR: [-0.05, 0, 0], tL: [0, 0, 0], tR: [0, 0, 0], kL: [0, 0, 0], kR: [0, 0, 0] };
const S_SIT = { hipsY: 0, tL: [0, 0, 0.12], tR: [0, 0, -0.12], kL: [0, 0, 0], kR: [0, 0, 0], aL: [-0.25, 0, 0], aR: [-0.25, 0, 0], spine: [0, 0, 0], sL: [0, 0, 0.28], sR: [0, 0, -0.28], eL: [-0.08, 0, 0], eR: [-0.08, 0, 0], neck: [0, 0, 0] };
const S_FALL = { hips: [0, 0, 0], hipsY: 0, sL: [0, 0, 0], sR: [0, 0, 0], eL: [-0.3, 0, 0], eR: [-0.3, 0, 0], tL: [-0.15, 0, 0.15], tR: [0.05, 0, -0.1], kL: [0, 0, 0], kR: [0.15, 0, 0], neck: [0, 0, 0] };
const S_BACKFLIP = { hips: [0, 0, 0], hipsY: 0, tL: [0, 0, 0.08], tR: [0, 0, -0.08], kL: [0, 0, 0], kR: [0, 0, 0], sL: [0, 0, 0.3], sR: [0, 0, -0.3], eL: [0, 0, 0], eR: [0, 0, 0], spine: [0, 0, 0] };
const S_PUSHUP = { hips: [0, 0, 0], hipsY: 0, sL: [0, 0, 0.35], sR: [0, 0, -0.35], eL: [0, 0, 0], eR: [0, 0, 0], tL: [0, 0, 0.05], tR: [0, 0, -0.05], kL: [0, 0, 0], kR: [0, 0, 0], aL: [0, 0, 0], aR: [0, 0, 0], neck: [0, 0, 0], spine: [0, 0, 0] };
const S_STRETCH = { sL: [-0.2, 0, 0], sR: [-0.2, 0, 0], eL: [0, 0, 0], eR: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], aL: [0, 0, 0], aR: [0, 0, 0], hipsY: 0 };
const S_PHONE = { sR: [-0.55, 0, -0.22], eR: [-1.75, 0, 0], hR: [-0.35, 0, 0], sL: [-0.5, 0, 0.18], eL: [0, 0, 0], neck: [0.5, 0, 0], spine: [0.08, 0, 0] };
const S_SLURP = { sL: [-0.95, 0, 0.22], eL: [-1.25, 0, 0], hL: [0.3, 0, 0], sR: [0, 0, -0.3], eR: [0, 0, 0], neck: [0, 0, 0], spine: [0.1, 0, 0] };
const S_CALL = { sR: [-0.2, 0, -0.75], eR: [-2.6, 0, 0], hR: [0, 0, 0.4], sL: [0.15, 0, 0.55], eL: [-1.45, 0, 0], neck: [0.05, 0, 0.15], hips: [0, 0, 0] };
const S_SWAY = { hips: [0, 0, 0], hipsY: 0, kL: [0, 0, 0], kR: [0, 0, 0], tL: [-0.12, 0, 0.05], tR: [-0.12, 0, -0.05], sL: [-0.3, 0, 0], sR: [-0.3, 0, 0], eL: [-1.0, 0, 0], eR: [-1.0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0] };
const S_STEP = { tL: [0, 0, 0.05], kL: [0, 0, 0], tR: [0, 0, -0.05], kR: [0, 0, 0], hipsY: 0, sL: [0, 0, 0.2], sR: [0, 0, -0.2], eL: [-1.4, 0, 0], eR: [-1.4, 0, 0], spine: [0.08, 0, 0], neck: [0, 0, 0] };
const S_HANDS = { sL: [-0.1, 0, 0], sR: [-0.1, 0, 0], eL: [-0.2, 0, 0], eR: [-0.2, 0, 0], hips: [0, 0, 0], chest: [0, 0, 0], kL: [0.2, 0, 0], kR: [0.2, 0, 0], hipsY: 0 };
const S_SLIDE = { tL: [0, 0, 0.04], kL: [0, 0, 0], aL: [0, 0, 0], tR: [0, 0, -0.04], kR: [0, 0, 0], aR: [0, 0, 0], spine: [-0.1, 0, 0], sL: [0, 0, 0.25], sR: [0, 0, -0.25], eL: [-0.6, 0, 0], eR: [-0.6, 0, 0], neck: [0.05, 0, 0] };
const S_GUITAR = { sL: [-1.15, 0, 0.55], eL: [-0.35, 0, 0], sR: [-0.55, 0, -0.15], eR: [0, 0, 0], neck: [0, 0, 0], spine: [0.15, 0, 0], kL: [0.35, 0, 0], kR: [0.35, 0, 0], tL: [-0.25, 0, 0.15], tR: [-0.2, 0, -0.15], hipsY: -0.06 };
const S_SPIN = { hips: [0, 0, 0], sL: [0, 0, 1.4], sR: [0, 0, -1.4], eL: [-0.1, 0, 0], eR: [-0.1, 0, 0], tL: [-0.55, 0, 0.1], kL: [1.0, 0, 0], neck: [-0.1, 0, 0] };
const S_SQUAT = { hipsY: 0, tL: [0, 0, 0.38], tR: [0, 0, -0.38], kL: [0, 0, 0], kR: [0, 0, 0], aL: [0, 0, 0], aR: [0, 0, 0], spine: [0, 0, 0], sL: [0, 0, 0.18], sR: [0, 0, -0.18], eL: [-0.45, 0, 0], eR: [-0.45, 0, 0], neck: [0, 0, 0] };
const S_HAPPY = { hipsY: 0, neck: [0, 0, 0.12] };
const S_LAUGH = { spine: [0, 0, 0], neck: [-0.25, 0, 0], sL: [-0.75, 0, 0.12], eL: [-1.35, 0, 0], sR: [-0.4, 0, -0.2], eR: [-0.9, 0, 0] };
const S_ANGRY = { sL: [0.15, 0, 0.38], sR: [0.15, 0, -0.38], eL: [-1.25, 0, 0], eR: [-1.25, 0, 0], tL: [0, 0, 0], kL: [0, 0, 0], spine: [0.12, 0, 0], neck: [0.12, 0, 0] };
const S_CRY = { sL: [-0.95, 0, 0.5], eL: [-2.25, 0, 0], sR: [-0.95, 0, -0.5], eR: [-2.25, 0, 0], neck: [0.3, 0, 0], spine: [0, 0, 0] };
const S_SURPRISE = { spine: [0, 0, 0], sL: [0, 0, 0], eL: [0, 0, 0], sR: [0, 0, 0], eR: [0, 0, 0], hipsY: 0 };
const S_SHY = { sR: [-0.55, 0, -2.25], eR: [-2.05, 0, 0], neck: [0.28, 0, 0.18], aL: [0, 0.2, 0], tL: [-0.1, 0, 0.05], kL: [0.25, 0, 0] };

// Phase 2 付费进阶动作与双人互动姿态槽（零 GC 分配）
const S_DUAL_HEART = {
  sL: [-0.28, 0, 2.45], eL: [-0.42, 0, 1.38], hL: [0, 0, 0.55],
  sR: [-0.45, 0, -1.35], eR: [-1.15, 0, -0.45], hR: [0, 0, -0.3],
  spine: [0, 0, 0.14], chest: [0, 0.08, 0.08], neck: [-0.04, 0, -0.14],
  tL: [0, 0, 0.1], tR: [-0.12, 0, -0.06], kR: [0.18, 0, 0], hipsY: 0,
};
const S_FISTBUMP = {
  sR: [0, 0, 0], eR: [0, 0, 0], hR: [0, 0, 0],
  sL: [0.12, 0, 0.22], eL: [-0.4, 0, 0],
  chest: [0, 0, 0], spine: [0, 0, 0], neck: [0, 0, 0],
  tL: [0, 0, 0.08], tR: [0, 0, -0.08], kL: [0, 0, 0], kR: [0, 0, 0], hipsY: 0,
};
const S_PARTNER_DANCE = {
  hips: [0, 0, 0], hipsY: 0, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0],
  sL: [0, 0, 0], eL: [0, 0, 0], sR: [0, 0, 0], eR: [0, 0, 0],
  tL: [0, 0, 0], kL: [0, 0, 0], tR: [0, 0, 0], kR: [0, 0, 0],
};
const S_SKATE_TRICK = {
  hips: [0, 0, 0], hipsY: 0, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0],
  sL: [0, 0, 0], eL: [-0.25, 0, 0], sR: [0, 0, 0], eR: [-0.25, 0, 0],
  tL: [0, 0, 0.18], kL: [0, 0, 0], aL: [0, 0, 0],
  tR: [0, 0, -0.18], kR: [0, 0, 0], aR: [0, 0, 0],
};
const S_GUITAR_RIFF = {
  hips: [0, 0, 0], hipsY: -0.08, spine: [0.18, 0, 0], chest: [0, 0.22, 0], neck: [0, 0, 0],
  sL: [-1.18, 0.15, 0.62], eL: [-0.48, 0, 0], hL: [0.2, 0, 0],
  sR: [-0.62, -0.1, -0.18], eR: [0, 0, 0], hR: [0, 0, 0],
  tL: [-0.32, 0, 0.24], kL: [0.46, 0, 0], tR: [-0.24, 0, -0.24], kR: [0.42, 0, 0],
};
const S_BASKETBALL_SPIN = {
  hips: [0, 0, 0], hipsY: -0.06, spine: [0.06, 0, 0], chest: [0, -0.22, 0], neck: [-0.14, 0.18, 0],
  sR: [-2.45, 0, -0.35], eR: [-0.22, 0, 0], hR: [0, 0, 0],
  sL: [-0.42, 0, 0.72], eL: [-0.75, 0, 0], hL: [0, 0, 0],
  tL: [-0.24, 0, 0.2], kL: [0.36, 0, 0], tR: [-0.28, 0, -0.2], kR: [0.42, 0, 0],
};

export const EMOTE_PAGES = [
  { id: 'action', label: '动作', en: 'ACTION' },
  { id: 'action2', label: '动作2', en: 'ACTION 2' },
  { id: 'dance', label: '舞蹈', en: 'DANCE' },
  { id: 'face', label: '表情', en: 'FACE' },
  { id: 'pro', label: '潮玩', en: 'PRO' },
];

export const EMOTES = [
  // ---------------- 动作 ----------------
  {
    id: 'wave', page: 'action', name: '挥手', icon: '👋', duration: 2.4, face: 'happy', bubble: '👋',
    pose: (t) => {
      S_WAVE.eR[0] = -0.45 + Math.sin(t * 11) * 0.4;
      return S_WAVE;
    },
  },
  {
    id: 'clap', page: 'action', name: '鼓掌', icon: '👏', duration: 2.4, face: 'happy', bubble: '👏',
    pose: (t) => {
      const s = 0.5 + 0.5 * Math.sin(t * 15);
      const z = 0.18 + 0.32 * s;
      S_CLAP.sL[2] = z;
      S_CLAP.sR[2] = -z;
      return S_CLAP;
    },
  },
  {
    id: 'point', page: 'action', name: '指路', icon: '👉', duration: 2.4, face: 'neutral', bubble: '👉',
    pose: () => POSE_POINT,
  },
  {
    id: 'salute', page: 'action', name: '敬礼', icon: '🫡', duration: 2.2, face: 'neutral', bubble: '🫡',
    pose: () => POSE_SALUTE,
  },
  {
    id: 'shrug', page: 'action', name: '摊手', icon: '🤷', duration: 2.2, face: 'speechless', bubble: '🤷',
    pose: (t) => {
      S_SHRUG.hipsY = 0.06 * env(t, 2.2, 0.3, 0.5) * 0.2;
      return S_SHRUG;
    },
  },
  {
    id: 'bow', page: 'action', name: '鞠躬', icon: '🙇', duration: 2.4, face: 'happy', bubble: null,
    pose: (t) => {
      const k = env(t, 2.4, 0.5, 0.6);
      S_BOW.spine[0] = 0.95 * k;
      S_BOW.neck[0] = 0.25 * k;
      S_BOW.sL[0] = 0.1 * k;
      S_BOW.sR[0] = 0.1 * k;
      return S_BOW;
    },
  },
  {
    id: 'sit', page: 'action', name: '坐下', icon: '🪑', loop: true, face: 'neutral',
    pose: (t) => {
      const k = sm(0, 0.6, t);
      S_SIT.hipsY = -0.64 * k;
      S_SIT.tL[0] = -1.5 * k;
      S_SIT.tR[0] = -1.5 * k;
      S_SIT.kL[0] = 0.3 * k;
      S_SIT.kR[0] = 0.45 * k;
      S_SIT.spine[0] = -0.18 * k;
      S_SIT.sL[0] = 0.75 * k;
      S_SIT.sR[0] = 0.75 * k;
      S_SIT.neck[0] = 0.1 + Math.sin(t * 0.7) * 0.05;
      S_SIT.neck[1] = Math.sin(t * 0.4) * 0.25;
      return S_SIT;
    },
  },
  {
    id: 'fall', page: 'action', name: '摔倒', icon: '😵', loop: true, face: 'cry', bubble: '💫',
    pose: (t) => {
      const k = sm(0, 0.55, t);
      const flail = (1 - sm(0.2, 0.7, t)) * Math.sin(t * 22) * 0.6;
      S_FALL.hips[0] = -1.5 * k;
      S_FALL.hipsY = -0.79 * k;
      set3(S_FALL.sL, -0.4 + flail, 0, 1.25 * k);
      set3(S_FALL.sR, -0.4 - flail, 0, -1.25 * k);
      S_FALL.kL[0] = 0.5 * k;
      S_FALL.neck[0] = -0.15 * k;
      S_FALL.neck[1] = 0.3 * Math.sin(t * 0.8);
      return S_FALL;
    },
  },

  // ---------------- 动作2（原创） ----------------
  {
    id: 'backflip', page: 'action2', name: '后空翻', icon: '🤸', duration: 1.35, face: 'laugh', bubble: null,
    pose: (t) => {
      const u = t / 1.35;
      const crouch = sm(0, 0.18, u) * (1 - sm(0.18, 0.26, u)) + sm(0.85, 0.95, u) * (1 - sm(0.95, 1, u));
      const air = sm(0.18, 0.26, u) * (1 - sm(0.82, 0.9, u));
      const tuck = sm(0.3, 0.45, u) * (1 - sm(0.7, 0.85, u));
      S_BACKFLIP.hips[0] = -TAU * sm(0.24, 0.86, u);
      S_BACKFLIP.hipsY = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.2) / 0.66))) * 1.05 * air - crouch * 0.22;
      const tx = -0.6 * crouch - 1.7 * tuck;
      const kx = 1.1 * crouch + 2.1 * tuck;
      const sx = -2.6 * air + 0.6 * crouch;
      const ex = -0.3 - 1.2 * tuck;
      S_BACKFLIP.tL[0] = tx;
      S_BACKFLIP.tR[0] = tx;
      S_BACKFLIP.kL[0] = kx;
      S_BACKFLIP.kR[0] = kx;
      S_BACKFLIP.sL[0] = sx;
      S_BACKFLIP.sR[0] = sx;
      S_BACKFLIP.eL[0] = ex;
      S_BACKFLIP.eR[0] = ex;
      S_BACKFLIP.spine[0] = 0.3 * crouch + 0.4 * tuck;
      return S_BACKFLIP;
    },
  },
  {
    id: 'pushup', page: 'action2', name: '俯卧撑', icon: '💪', loop: true, face: 'angry',
    pose: (t) => {
      const k = sm(0, 0.6, t);
      const pump = 0.5 + 0.5 * Math.cos(t * 4);
      S_PUSHUP.hips[0] = 1.42 * k;
      S_PUSHUP.hipsY = (-0.6 + 0.13 * pump) * k;
      S_PUSHUP.sL[0] = -1.42 * k;
      S_PUSHUP.sR[0] = -1.42 * k;
      const ex = -(1.1 * (1 - pump)) * k;
      S_PUSHUP.eL[0] = ex;
      S_PUSHUP.eR[0] = ex;
      S_PUSHUP.aL[0] = 0.9 * k;
      S_PUSHUP.aR[0] = 0.9 * k;
      S_PUSHUP.neck[0] = -0.5 * k;
      return S_PUSHUP;
    },
  },
  {
    id: 'stretch', page: 'action2', name: '伸懒腰', icon: '🥱', duration: 2.8, face: 'laugh', bubble: '🥱',
    pose: (t) => {
      const k = env(t, 2.8, 0.6, 0.6);
      const sz = 2.85 * k + 0.16;
      S_STRETCH.sL[2] = sz;
      S_STRETCH.sR[2] = -sz;
      S_STRETCH.eL[0] = -0.25 * k;
      S_STRETCH.eR[0] = -0.25 * k;
      S_STRETCH.chest[0] = -0.25 * k;
      S_STRETCH.neck[0] = -0.35 * k;
      S_STRETCH.aL[0] = 0.45 * k;
      S_STRETCH.aR[0] = 0.45 * k;
      S_STRETCH.hipsY = 0.05 * k;
      return S_STRETCH;
    },
  },
  {
    id: 'phone', page: 'action2', name: '看手机', icon: '📱', loop: true, face: 'neutral', props: ['phone'],
    pose: (t) => {
      S_PHONE.eL[0] = -1.6 + Math.max(0, Math.sin(t * 6)) * 0.08;
      return S_PHONE;
    },
  },
  {
    id: 'thumbsup', page: 'action2', name: '点赞', icon: '👍', duration: 1.9, face: 'happy', bubble: '👍',
    pose: () => POSE_THUMBSUP,
  },
  {
    id: 'peace', page: 'action2', name: '比耶', icon: '✌️', duration: 1.9, face: 'happy', bubble: '✌️',
    pose: () => POSE_PEACE,
  },
  {
    id: 'slurp', page: 'action2', name: '嗦粉', icon: '🍜', loop: true, face: 'happy', bubble: '🍜', props: ['bowl', 'chopsticks'],
    pose: (t) => {
      const s = 0.5 + 0.5 * Math.sin(t * 5);
      S_SLURP.sR[0] = -0.65 + 0.2 * s;
      S_SLURP.eR[0] = -1.9 - 0.25 * s;
      S_SLURP.neck[0] = 0.22 + 0.06 * s;
      return S_SLURP;
    },
  },
  {
    id: 'call', page: 'action2', name: '打电话', icon: '📞', loop: true, face: 'talk', props: ['phone'],
    pose: (t) => {
      S_CALL.neck[1] = Math.sin(t * 0.6) * 0.3;
      S_CALL.hips[1] = Math.sin(t * 0.5) * 0.2;
      return S_CALL;
    },
  },

  // ---------------- 舞蹈（循环，约 120 BPM） ----------------
  {
    id: 'sway', page: 'dance', name: '摇摆', icon: '🕺', loop: true, face: 'happy',
    pose: (t) => {
      const b = t * TAU * 2;
      const s2 = Math.sin(b / 2);
      const absSinB = Math.abs(Math.sin(b));
      S_SWAY.hips[2] = 0.14 * s2;
      S_SWAY.hipsY = -0.04 * absSinB;
      S_SWAY.kL[0] = 0.25 + 0.2 * Math.max(0, s2);
      S_SWAY.kR[0] = 0.25 + 0.2 * Math.max(0, -s2);
      S_SWAY.sL[2] = 0.45 + 0.3 * s2;
      S_SWAY.sR[2] = -(0.45 - 0.3 * s2);
      S_SWAY.chest[2] = -0.18 * s2;
      S_SWAY.neck[0] = 0.12 * absSinB;
      S_SWAY.neck[2] = 0.1 * s2;
      return S_SWAY;
    },
  },
  {
    id: 'robot', page: 'dance', name: '机械舞', icon: '🤖', loop: true, face: 'speechless',
    pose: (t) => ROBOT_FRAMES[Math.floor(t * 4) % 4],
  },
  {
    id: 'step', page: 'dance', name: '踏步舞', icon: '🦵', loop: true, face: 'laugh',
    pose: (t) => {
      const b = t * TAU * 2;
      const sinB = Math.sin(b);
      const l = Math.max(0, sinB);
      const r = Math.max(0, -sinB);
      const absSinB = Math.abs(sinB);
      S_STEP.tL[0] = -1.25 * l;
      S_STEP.kL[0] = 1.7 * l;
      S_STEP.tR[0] = -1.25 * r;
      S_STEP.kR[0] = 1.7 * r;
      S_STEP.hipsY = 0.04 * absSinB;
      S_STEP.sL[0] = 0.8 * sinB;
      S_STEP.sR[0] = -0.8 * sinB;
      S_STEP.neck[0] = 0.1 * absSinB;
      return S_STEP;
    },
  },
  {
    id: 'hands', page: 'dance', name: '举手摆', icon: '🙌', loop: true, face: 'laugh',
    pose: (t) => {
      const s = Math.sin(t * TAU);
      S_HANDS.sL[2] = 2.65 + 0.25 * s;
      S_HANDS.sR[2] = -(2.65 - 0.25 * s);
      S_HANDS.hips[2] = 0.1 * s;
      S_HANDS.chest[2] = -0.12 * s;
      S_HANDS.hipsY = -0.03 * Math.abs(Math.sin(t * TAU * 2));
      return S_HANDS;
    },
  },
  {
    id: 'slide', page: 'dance', name: '滑步', icon: '🌙', loop: true, face: 'neutral',
    pose: (t) => {
      const b = t * TAU * 1.2;
      const s = Math.sin(b);
      const negS = Math.max(0, -s);
      const posS = Math.max(0, s);
      S_SLIDE.tL[0] = 0.35 * s;
      S_SLIDE.kL[0] = 0.7 * negS;
      S_SLIDE.aL[0] = 0.6 * negS;
      S_SLIDE.tR[0] = -0.35 * s;
      S_SLIDE.kR[0] = 0.7 * posS;
      S_SLIDE.aR[0] = 0.6 * posS;
      S_SLIDE.sL[0] = 0.3 * s;
      S_SLIDE.sR[0] = -0.3 * s;
      S_SLIDE.neck[2] = 0.1 * s;
      return S_SLIDE;
    },
  },
  {
    id: 'guitar', page: 'dance', name: '空气吉他', icon: '🎸', loop: true, face: 'laugh',
    pose: (t) => {
      const b = t * TAU * 2;
      S_GUITAR.eR[0] = -1.5 + 0.45 * Math.sin(b * 2);
      S_GUITAR.neck[0] = 0.3 * Math.max(0, Math.sin(b));
      return S_GUITAR;
    },
  },
  {
    id: 'spin', page: 'dance', name: '转圈', icon: '🌀', loop: true, face: 'happy',
    pose: (t) => {
      S_SPIN.hips[1] = t * TAU * 0.9;
      return S_SPIN;
    },
  },
  {
    id: 'squat', page: 'dance', name: '蹲街', icon: '🧢', loop: true, face: 'neutral',
    pose: (t) => {
      const k = sm(0, 0.6, t);
      S_SQUAT.hipsY = -0.52 * k;
      S_SQUAT.tL[0] = -2.0 * k;
      S_SQUAT.tR[0] = -2.0 * k;
      S_SQUAT.kL[0] = 2.3 * k;
      S_SQUAT.kR[0] = 2.3 * k;
      S_SQUAT.aL[0] = -0.35 * k;
      S_SQUAT.aR[0] = -0.35 * k;
      S_SQUAT.spine[0] = 0.38 * k;
      S_SQUAT.sL[0] = -0.95 * k;
      S_SQUAT.sR[0] = -0.95 * k;
      S_SQUAT.neck[0] = -0.35 * k;
      S_SQUAT.neck[1] = Math.sin(t * 0.5) * 0.3;
      return S_SQUAT;
    },
  },

  // ---------------- 表情 ----------------
  {
    id: 'happy', page: 'face', name: '开心', icon: '😊', duration: 2.6, face: 'happy', bubble: '😊',
    pose: (t) => {
      S_HAPPY.hipsY = 0.025 * Math.abs(Math.sin(t * 7));
      return S_HAPPY;
    },
  },
  {
    id: 'laugh', page: 'face', name: '大笑', icon: '😆', duration: 2.6, face: 'laugh', bubble: '😆',
    pose: (t) => {
      S_LAUGH.spine[0] = 0.18 + 0.12 * Math.abs(Math.sin(t * 11));
      return S_LAUGH;
    },
  },
  {
    id: 'angry', page: 'face', name: '生气', icon: '😠', duration: 2.6, face: 'angry', bubble: '💢',
    pose: (t) => {
      const stomp = Math.max(0, Math.sin(t * 9));
      S_ANGRY.tL[0] = -0.4 * stomp;
      S_ANGRY.kL[0] = 0.5 * stomp;
      return S_ANGRY;
    },
  },
  {
    id: 'cry', page: 'face', name: '大哭', icon: '😭', duration: 2.8, face: 'cry', bubble: '😭',
    pose: (t) => {
      S_CRY.spine[0] = 0.15 + 0.03 * Math.sin(t * 16);
      return S_CRY;
    },
  },
  {
    id: 'surprise', page: 'face', name: '惊讶', icon: '😮', duration: 2.4, face: 'surprise', bubble: '❗',
    pose: (t) => {
      const k = sm(0, 0.15, t);
      S_SURPRISE.spine[0] = -0.15 * k;
      set3(S_SURPRISE.sL, -0.7 * k, 0, 0.9 * k);
      S_SURPRISE.eL[0] = -1.8 * k;
      set3(S_SURPRISE.sR, -0.7 * k, 0, -0.9 * k);
      S_SURPRISE.eR[0] = -1.8 * k;
      S_SURPRISE.hipsY = 0.04 * k * (1 - sm(0.2, 0.5, t));
      return S_SURPRISE;
    },
  },
  {
    id: 'shy', page: 'face', name: '害羞', icon: '😳', duration: 2.8, face: 'shy', bubble: '😳',
    pose: (t) => {
      S_SHY.aL[0] = 0.25 + 0.15 * Math.sin(t * 6);
      return S_SHY;
    },
  },
  { id: 'speechless', page: 'face', name: '无语', icon: '😑', duration: 2.6, face: 'speechless', bubble: '💧', pose: () => POSE_SPEECHLESS },
  {
    id: 'heart', page: 'face', name: '比心', icon: '🫶', duration: 2.6, face: 'love', bubble: '❤️',
    pose: () => POSE_HEART,
  },

  // ---------------- 潮玩进阶与双人互动（Phase 2 高定商店解锁，与 EconomyCatalog 1:1 对齐） ----------------
  {
    id: 'emote_dual_heart',
    page: 'pro',
    name: '双人比心',
    icon: '',
    loop: true,
    face: 'love',
    bubble: null,
    premium: true,
    dualInteract: true,
    price: 680,
    desc: '单侧拱臂合拍大爱心，与身边好友镜像合体比心',
    pose: (t) => {
      const sway = Math.sin(t * 3.2);
      S_DUAL_HEART.hipsY = 0.015 * Math.abs(sway);
      S_DUAL_HEART.spine[2] = 0.14 + 0.04 * sway;
      S_DUAL_HEART.sL[2] = 2.45 + 0.06 * sway;
      S_DUAL_HEART.neck[2] = -0.14 - 0.04 * sway;
      return S_DUAL_HEART;
    },
  },
  {
    id: 'emote_street_highfive',
    page: 'pro',
    name: '街头碰拳',
    icon: '',
    duration: 2.6,
    face: 'laugh',
    bubble: null,
    premium: true,
    dualInteract: true,
    price: 580,
    desc: '街头兄弟双段碰拳接高位击掌，联机打招呼排面拉满',
    pose: (t) => {
      // Phase 1 (0..1.1s): 蓄力前伸碰拳; Phase 2 (1.1..2.1s): 高举拍掌; Phase 3 (2.1..2.6s): 帅气收手点头
      const bump = sm(0.15, 0.45, t) * (1 - sm(0.85, 1.08, t));
      const slap = sm(1.08, 1.38, t) * (1 - sm(1.95, 2.35, t));
      const recoil = Math.sin(Math.min(1, Math.max(0, (t - 0.45) / 0.25)) * Math.PI) * 0.22 * bump;
      set3(S_FISTBUMP.sR, -1.55 * bump - 2.35 * slap + recoil, -0.18 * bump, -0.22 * bump - 0.45 * slap);
      set3(S_FISTBUMP.eR, -0.35 * bump - 0.25 * slap - 0.55 * recoil, 0, 0);
      set3(S_FISTBUMP.hR, 0.2 * slap, 0, -0.2 * slap);
      S_FISTBUMP.chest[1] = -0.26 * bump - 0.22 * slap;
      S_FISTBUMP.spine[0] = 0.14 * bump - 0.06 * slap;
      S_FISTBUMP.neck[0] = -0.06 * bump + 0.18 * sm(2.05, 2.35, t) * (1 - sm(2.35, 2.6, t));
      S_FISTBUMP.kL[0] = 0.18 * bump + 0.1 * slap;
      S_FISTBUMP.kR[0] = 0.18 * bump + 0.1 * slap;
      S_FISTBUMP.hipsY = -0.04 * bump + 0.04 * slap;
      return S_FISTBUMP;
    },
  },
  {
    id: 'emote_partner_dance',
    page: 'pro',
    name: '双人合舞',
    icon: '',
    loop: true,
    face: 'happy',
    bubble: null,
    premium: true,
    dualInteract: true,
    price: 1280,
    desc: '120 BPM 街头同步双人律动合舞，广场斗舞必备',
    pose: (t) => {
      const b = t * TAU * 2.0;
      const half = Math.sin(b * 0.5);
      const beat = Math.abs(Math.sin(b));
      const wave = Math.sin(b);
      S_PARTNER_DANCE.hips[1] = 0.34 * half;
      S_PARTNER_DANCE.hips[2] = 0.12 * half;
      S_PARTNER_DANCE.hipsY = -0.06 * beat;
      S_PARTNER_DANCE.spine[0] = 0.08 + 0.06 * beat;
      S_PARTNER_DANCE.chest[1] = -0.24 * half;
      S_PARTNER_DANCE.chest[2] = -0.15 * half;
      S_PARTNER_DANCE.neck[0] = 0.14 * beat;
      set3(S_PARTNER_DANCE.sL, -0.75 + 0.45 * wave, 0, 0.95 + 0.55 * half);
      set3(S_PARTNER_DANCE.eL, -0.85 - 0.35 * Math.cos(b), 0, 0);
      set3(S_PARTNER_DANCE.sR, -0.75 - 0.45 * wave, 0, -0.95 + 0.55 * half);
      set3(S_PARTNER_DANCE.eR, -0.85 + 0.35 * Math.cos(b), 0, 0);
      set3(S_PARTNER_DANCE.tL, -0.45 * Math.max(0, half), 0, 0.14);
      set3(S_PARTNER_DANCE.kL, 0.2 + 0.65 * Math.max(0, half), 0, 0);
      set3(S_PARTNER_DANCE.tR, -0.45 * Math.max(0, -half), 0, -0.14);
      set3(S_PARTNER_DANCE.kR, 0.2 + 0.65 * Math.max(0, -half), 0, 0);
      return S_PARTNER_DANCE;
    },
  },
  {
    id: 'emote_skate_trick',
    page: 'pro',
    name: '滑板翻板',
    icon: '',
    duration: 2.4,
    face: 'laugh',
    bubble: null,
    props: ['skateboard'],
    premium: true,
    dualInteract: false,
    price: 980,
    desc: '下蹲点尾起跳接空中 360° Ollie 翻板稳落',
    pose: (t) => {
      const u = t / 2.4;
      const crouch = sm(0.0, 0.22, u) * (1 - sm(0.24, 0.34, u)) + sm(0.76, 0.86, u) * (1 - sm(0.88, 1.0, u));
      const air = sm(0.24, 0.36, u) * (1 - sm(0.70, 0.82, u));
      const arc = Math.sin(Math.min(1, Math.max(0, (u - 0.24) / 0.56)) * Math.PI);
      const spinYaw = TAU * sm(0.32, 0.72, u);
      S_SKATE_TRICK.hips[1] = 0.65 + spinYaw;
      S_SKATE_TRICK.hips[2] = 0.16 * air * Math.sin(u * TAU * 2);
      S_SKATE_TRICK.hipsY = 0.56 * arc * air - 0.24 * crouch;
      S_SKATE_TRICK.spine[0] = 0.32 * crouch + 0.16 * air;
      S_SKATE_TRICK.chest[1] = -0.35 * (1 - air * 0.5);
      S_SKATE_TRICK.neck[1] = -0.25;
      set3(S_SKATE_TRICK.sL, -0.35 * crouch - 0.65 * air, 0, 0.55 + 0.95 * air);
      set3(S_SKATE_TRICK.sR, -0.35 * crouch - 0.65 * air, 0, -0.55 - 0.95 * air);
      S_SKATE_TRICK.tL[0] = -0.65 * crouch - 1.15 * air;
      S_SKATE_TRICK.kL[0] = 1.1 * crouch + 1.55 * air;
      S_SKATE_TRICK.tR[0] = -0.55 * crouch - 0.95 * air;
      S_SKATE_TRICK.kR[0] = 0.95 * crouch + 1.45 * air;
      return S_SKATE_TRICK;
    },
  },
  {
    id: 'emote_guitar_riff',
    page: 'pro',
    name: '电吉他独奏',
    icon: '',
    loop: true,
    face: 'laugh',
    bubble: null,
    props: ['guitar'],
    premium: true,
    dualInteract: false,
    price: 1480,
    desc: '手抱霓虹电吉他狂飙摇滚 Solo，点燃五星街夜色',
    pose: (t) => {
      const b = t * TAU * 2.4;
      const shred = Math.sin(b * 2.0);
      const headbang = Math.max(0, Math.sin(b));
      S_GUITAR_RIFF.hips[2] = 0.08 * Math.sin(b * 0.5);
      S_GUITAR_RIFF.hipsY = -0.09 - 0.03 * headbang;
      S_GUITAR_RIFF.eR[0] = -1.42 + 0.52 * shred;
      S_GUITAR_RIFF.sL[0] = -1.18 + 0.12 * Math.sin(b * 0.75);
      S_GUITAR_RIFF.neck[0] = 0.34 * headbang - 0.08;
      S_GUITAR_RIFF.spine[0] = 0.18 + 0.08 * headbang;
      return S_GUITAR_RIFF;
    },
  },
  {
    id: 'emote_bball_spin',
    page: 'pro',
    name: '单指转球',
    icon: '',
    loop: true,
    face: 'happy',
    bubble: null,
    props: ['basketball'],
    premium: true,
    dualInteract: false,
    price: 880,
    desc: '街头球场招牌单指炫技转球，稳控全场节奏',
    pose: (t) => {
      const groove = Math.sin(t * 4.2);
      const bob = Math.abs(Math.sin(t * 4.2));
      S_BASKETBALL_SPIN.hips[2] = 0.07 * groove;
      S_BASKETBALL_SPIN.hipsY = -0.06 - 0.03 * bob;
      S_BASKETBALL_SPIN.sR[0] = -2.42 + 0.06 * groove;
      S_BASKETBALL_SPIN.sR[2] = -0.34 + 0.06 * Math.cos(t * 4.2);
      S_BASKETBALL_SPIN.hR[1] = t * TAU * 2.5;
      S_BASKETBALL_SPIN.sL[2] = 0.72 + 0.12 * groove;
      S_BASKETBALL_SPIN.neck[0] = -0.14 + 0.06 * bob;
      return S_BASKETBALL_SPIN;
    },
  },
];

export const EMOTE_BY_ID = new Map(EMOTES.map((e) => [e.id, e]));
// 柳侯公园晨练跟学。玩家随时能停，邻居共享节拍，保留轮盘上原有八个动作的位置。
const CLOUD_HANDS = {
  hipsY:0,tL:[0,0,.226],tR:[0,0,-.226],kL:[0,0,0],kR:[0,0,0],
  aL:[0,0,-.226],aR:[0,0,.226],spine:[.061,0,0],neck:[.043,0,0],
  sL:[0,0,0],sR:[0,0,0],eL:[0,0,0],eR:[0,0,0],hL:[0,0,0],hR:[0,0,0],
};
EMOTE_BY_ID.set('cloud_hands', {
  id:'cloud_hands',name:'云手',icon:'云',face:'neutral',duration:8.4,
  pose(t) {
    const p=CLOUD_HANDS, angle=t*TAU/8.4;
    const swing=Math.cos(angle), open=Math.sin(angle);
    p.hipsY=-.088-.031*open*open;
    p.spine[1]=swing*.677;
    p.neck[1]=swing*.172;
    p.tL[0]=-.377-.119*swing;
    p.tR[0]=-.377+.119*swing;
    p.kL[0]=-2*p.tL[0]; p.kR[0]=-2*p.tR[0];
    p.aL[0]=p.tL[0]; p.aR[0]=p.tR[0];
    set3(p.sL,-.842-.405*open,.238,.529+.32*swing);
    set3(p.sR,-.842+.405*open,-.238,-.529+.32*swing);
    set3(p.eL,-.963-.184*open,0,-.623);
    set3(p.eR,-.963+.184*open,0,.623);
    set3(p.hL,.33-.42*open,.17,.24*open);
    set3(p.hR,.33+.42*open,-.17,.24*open);
    return p;
  },
});
// 兼容短 ID 别名查询
EMOTE_BY_ID.set('dual_heart', EMOTE_BY_ID.get('emote_dual_heart'));
EMOTE_BY_ID.set('street_fistbump', EMOTE_BY_ID.get('emote_street_highfive'));
EMOTE_BY_ID.set('partner_dance', EMOTE_BY_ID.get('emote_partner_dance'));
EMOTE_BY_ID.set('skateboard_trick', EMOTE_BY_ID.get('emote_skate_trick'));
EMOTE_BY_ID.set('electric_guitar_riff', EMOTE_BY_ID.get('emote_guitar_riff'));
EMOTE_BY_ID.set('basketball_spin', EMOTE_BY_ID.get('emote_bball_spin'));

export const PRO_EMOTE_IDS = Object.freeze(EMOTES.filter((e) => e.premium).map((e) => e.id));
export const DUAL_INTERACT_EMOTE_IDS = Object.freeze(EMOTES.filter((e) => e.dualInteract).map((e) => e.id));
export function isPremiumEmote(id) {
  return Boolean(EMOTE_BY_ID.get(id)?.premium);
}
export function isDualInteractEmote(id) {
  return Boolean(EMOTE_BY_ID.get(id)?.dualInteract);
}
