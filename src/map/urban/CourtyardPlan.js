// 共享预约位置。早餐铺避开湾景公寓门禁及通往柳江路的直道。
const yaw = Math.atan2(5.9, 18.2);
const s = Math.sin(yaw),
  c = Math.cos(yaw);
export function shopLane(u, v) {
  return [-80.7 + c * u + s * v, 361.45 - s * u + c * v];
}
const [x, z] = shopLane(2.55, 2.86);
export const EARLY_CART = Object.freeze({ x, z, yaw, style: 3, start: 6, end: 10.5 });
// 龙城路蓝色港湾的步行廊。用地块名和钟楼位置一起匹配，避免换一版数据后误开同名小区的门。
export const CLOCK_COURT = Object.freeze({
  x: -639.36,
  z: 319.77,
  radius: 23.13,
  sweep: 1.235,
  dialHeight: 21.06,
  name: '蓝色港湾',
});
export function clockWalk(fraction, offset = 0, ...action) {
  const { x, z, radius, sweep } = CLOCK_COURT;
  const a = sweep * fraction;
  return [x + (radius + offset) * Math.sin(a), z + radius - (radius + offset) * Math.cos(a), ...action];
}
export function hasClockCourt(district) {
  return (
    district.name === CLOCK_COURT.name && Math.hypot(district.cx - CLOCK_COURT.x, district.cz - CLOCK_COURT.z) < 55
  );
}
