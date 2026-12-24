// 商亭外墙、展板和雨廊共用定位。西侧两处顺天桥边线轻微旋转。
// x, z, 宽, 深, 水平转角；入口横亭排在最后。
export const PAVILION_DECK = 4.85;
export const BRIDGE_PAVILIONS = [
  [-565, -746.5, 4.2, 14.5, 0.11],
  [-563.5, -731, 4, 11.5, 0.08],
  [-539.2, -746.5, 4.4, 14.5, 0],
  [-539.2, -731, 4.2, 11.5, 0],
  [-551.5, -726, 12.6, 3.6, 0],
];

export function pavilionCore(w, d) {
  return { coreW: Math.max(1.8, w - 0.85), coreD: Math.max(2.6, d - 1.8) };
}

export const GALLERY_ANCHOR = Object.freeze({
  id: 'crafted-square-gallery',
  name: '桥上看柳州',
  shortLabel: '桥上小展',
  x: -551.5,
  y: PAVILION_DECK + 0.15,
  z: -715.45,
  yaw: Math.PI,
  isCraftedLandmark: true,
  subLabel: '人民广场北口天桥 · 看九幅城市小景，选一处去走走',
  searchText: '桥上看柳州 桥上小展 摄影展 画廊 城市小景 广场路天桥 街景',
});
