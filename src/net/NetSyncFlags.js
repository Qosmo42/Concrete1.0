/**
 * 网上柳州（LIUZHOU ONLINE）· 联机紧凑状态位掩码定义（NetSyncFlags）
 *
 * 所有标志位均向后兼容：未携带 f / pf 的旧版客户端默认按 0 处理，接收端平滑回退至自动推算模式。
 */

// 玩家实时状态位掩码（m.f, 30 bits）。坐卧时 y 为座面或床垫的实际高度。
export const REST_SEAT = 1;
export const REST_BED = 2;
export const REST_TABLE = 3;
export const REST_STOOL = 4;
export const REST_RECLINE = 5;
export const REST_RAIL = 6; // 云轨侧席，座面跟车移动
export const REST_SHIFT = 25;
export const restFromFlags = flags => (flags >>> REST_SHIFT) & 7;
export const NET_FLAG_HEADLIGHTS = 1 << 0;        // 1: 当前载具大灯 / AE86 & RX-7 翻灯开
export const NET_FLAG_HAZARDS = 1 << 1;           // 2: 当前载具双闪开
export const NET_FLAG_BRAKING = 1 << 2;           // 4: 当前载具刹车灯亮
export const NET_FLAG_DRIFTING = 1 << 3;          // 8: 当前汽车漂移甩尾（触发胎烟）
export const NET_FLAG_REVERSING = 1 << 4;         // 16: 当前汽车倒车灯亮
export const NET_FLAG_WHEELIE = 1 << 5;           // 32: 当前两轮车按 Space 翘头
export const NET_FLAG_CROUCH = 1 << 6;            // 64: 步行蹲下（C）
export const NET_FLAG_UMBRELLA_OPEN = 1 << 7;     // 128: 当前手持雨伞处于撑开状态
export const NET_FLAG_UMBRELLA_EXPLICIT = 1 << 8; // 256: 发送端显式上报雨伞状态（支持晴天手撑与雨天手收）
export const NET_FLAG_LIGHTS_EXPLICIT = 1 << 9;   // 512: 发送端显式上报车灯状态（支持白天翻灯与夜晚手动关灯）
export const NET_FLAG_CRASHED = 1 << 10;          // 1024: 两轮车高速撞飞空中/滑行/爬起翻滚态
export const NET_FLAG_FISHING = 1 << 11;          // 2048: 柳江精钓坐姿持杆
export const NET_FLAG_FISHING_CAST = 1 << 12;     // 4096: 精钓抛竿/溜鱼动作中
export const NET_FLAG_SWIMMING = 1 << 16;         // 65536: 萝卜洲巴厘无边泳池游泳态（含远端3D泳姿与水波同步）
export const NET_FLAG_SWIM_SPRINT = 1 << 17;      // 131072: 泳池自由泳加速划水态
export const NET_FLAG_BAR_DJ = 1 << 18;             // 262144: 萝卜洲 Savaya 水晶立方 DJ 台打碟态（佩戴 3D DJ 耳机 + 搓盘动作）
export const NET_FLAG_BAR_BARTENDER = NET_FLAG_BAR_DJ; // 向后兼容旧常量名
export const NET_FLAG_BAR_SITTING = 1 << 19;        // 524288: 萝卜洲 360° 落日吧台高脚椅落座态
export const NET_FLAG_BAR_SIP = 1 << 22;            // 4194304: 手持鸡尾酒啜饮/火焰一口闷动作脉冲
export const NET_FLAG_BAR_TOAST = 1 << 23;          // 8388608: 举杯干杯动作脉冲
export const NET_FLAG_BAR_DANCE = 1 << 24;          // 16777216: 萝卜洲电音舞池节拍放飞热舞态

// 酒吧醉酒阶段占用 bits 20..21（0=清醒 0..24, 1=上头微醺 25..54, 2=彻底喝嗨 55..84, 3=断片边缘 85..100）
export const NET_BAR_TIPSY_SHIFT = 20;
export const NET_BAR_TIPSY_MASK = 0x3;

export function encodeBarTipsyStage(tipsyLevel) {
  const lv = Number(tipsyLevel) || 0;
  if (lv >= 85) return 3;
  if (lv >= 55) return 2;
  if (lv >= 25) return 1;
  return 0;
}

export function decodeBarTipsyStage(flags) {
  return ((Number(flags) || 0) >>> NET_BAR_TIPSY_SHIFT) & NET_BAR_TIPSY_MASK;
}

// 跑酷动作码占用 bits 13..15（0..7）
export const NET_PARKOUR_SHIFT = 13;
export const NET_PARKOUR_MASK = 0x7;

export const PARKOUR_STATE_TO_CODE = Object.freeze({
  vault: 1,
  hang: 2,
  mantle: 3,
  slide: 4,
  roll: 5,
  wallkick: 6,
  dive: 7,
});

export const PARKOUR_CODE_TO_STATE = Object.freeze([
  null,
  'vault',
  'hang',
  'mantle',
  'slide',
  'roll',
  'wallkick',
  'dive',
]);

export function encodeParkourCode(stateName) {
  return (stateName && PARKOUR_STATE_TO_CODE[stateName]) || 0;
}

export function decodeParkourState(flags) {
  const code = ((Number(flags) || 0) >>> NET_PARKOUR_SHIFT) & NET_PARKOUR_MASK;
  return PARKOUR_CODE_TO_STATE[code] || null;
}

// 停放载具位掩码（pv[i][5], 8-bit）
export const PV_FLAG_HEADLIGHTS = 1 << 0;     // 1: 停放车辆大灯开
export const PV_FLAG_HAZARDS = 1 << 1;        // 2: 停放车辆双闪开
export const PV_FLAG_ACCESSORY_OPEN = 1 << 2; // 4: 夜摊车掀尾门 / 花铺车放尾板 / 露营车开天幕 / City 开尾厢
export const PV_FLAG_MOTO_OUT = 1 << 3;       // 8: 本田 City 尾厢小摩托 Motocompo 已取出
export const PV_FLAG_TIPPED = 1 << 4;         // 16: 两轮车撞飞后侧倒在地
export const PV_FLAG_TIP_NEG = 1 << 5;        // 32: 侧倒方向为负侧（-1）；清除为正侧（+1）
