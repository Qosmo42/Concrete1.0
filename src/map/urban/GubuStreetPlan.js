import { GUBU_BOULEVARD, GUBU_EAST_RETURN } from '../landmarks/GubuPlan.js';

// u 沿飞鹅路向东，d 由商场指向路缘。拱门两端各有一段可走的前场。
// 参数在地图、摊位、生活角色及路线提示之间共享，独立于几何和 DOM。
function axis(x, z, a, b) {
  const length = Math.hypot(a - x, b - z);
  const yaw = -Math.atan2(b - z, a - x),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    x,
    z,
    length,
    yaw,
    point: (u, d, ...rest) => [x + c * u + s * d, z - s * u + c * d, ...rest],
    local: (x1, z1) => [(x1 - x) * c - (z1 - z) * s, (x1 - x) * s + (z1 - z) * c],
  };
}
// 局部坐标的正深度朝街。倒序取端点后，正深度与裙楼外法线一致。
export const YUFENG_FRONTAGES = GUBU_BOULEVARD.map(({ from, to, ...detail }) => ({
  ...axis(...to, ...from),
  ...detail,
}));
export const EAST = axis(-896.8, 1122.2, -739, 1176.2);
export const WEST = axis(-1026.5, 1077.8, -922.5, 1113.5);
export const PORTAL = axis(
  -909.6,
  1113,
  -909.6 + Math.cos((19 * Math.PI) / 180),
  1113 + Math.sin((19 * Math.PI) / 180)
);
export const WEST_ALLEY = axis(-918.2, 1107, -873.2, 1037.6);
export const EAST_ALLEY = axis(-854.7, 1035.8, ...GUBU_EAST_RETURN);

export const GUBU_CARTS = [
  [8.546, 2, 17, 2],
  [21.163, 1, 10, 1],
  [35.846, 4, 18.5, 2],
  [52.386, 0, 6, 2],
].map(([u, style, start, end]) => {
  const [x, z] = EAST.point(u, 5.678),
    [vendorX, vendorZ] = EAST.point(u, 6.904);
  return { x, z, vendorX, vendorZ, yaw: EAST.yaw + Math.PI, style, start, end, u };
});

export const BUSKER = EAST.point(68, 5.821);
export const FOLDING_TABLES = [
  [11.49, 10.185],
  [17.021, 10.159],
  [27.36, 10.131],
  [39.89, 10.72],
  [49.44, 10.57],
];
export const GUBU_PERFORMANCE = { start: 18.5, end: 22 };
