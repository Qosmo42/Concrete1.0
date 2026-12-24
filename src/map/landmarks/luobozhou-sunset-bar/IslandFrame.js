// 萝卜洲共用坐标，定位和导航无需加载岛上美术资源。
const _COS_YAW = Math.cos(0.245);
const _SIN_YAW = Math.sin(0.245);

export const ISLAND_FRAME = Object.freeze({
  ORIGIN: Object.freeze({ x: 572.0, z: -1540.0 }),
  TERRAIN_Y: -2.20,
  WATER_Y: -5.00,
  ISLAND_YAW: 0.245,
  RESORT_SAND_Y: 0.22,
  WATER_LOCAL_Y: -2.80,
  TELEPORT_LOCAL: Object.freeze({ x: -4.0, y: -0.50, z: 124.0, yaw: 0.245 }),
  TELEPORT_WORLD: Object.freeze({ x: 598.20, y: -2.70, z: -1418.73, yaw: 0.245 }),
  LOCAL_POLYGON: Object.freeze([
    [0.06, -383.23],
    [-11.32, -319.59],
    [-27.38, -174.55],
    [-36.02, 75.62],
    [-19.89, 114.19],
    [1.57, 118.21],
    [26.0, 105.87],
    [36.65, 81.42],
    [34.81, -86.44],
    [11.62, -173.46],
    [10.07, -176.32],
    [13.98, -236.88],
    [11.21, -382.92],
    [5.78, -387.98],
  ]),
  ZONES: Object.freeze({
    pier: Object.freeze({
      minX: -7.5, maxX: -0.5, minZ: 100.0, maxZ: 142.0, deckY: -0.50,
      // 供通行判定、地名和小地图共用，保留泊位之间的水面。
      branches: Object.freeze([
        Object.freeze({ id: 'lbz_ferry_finger', lx: -10.85, lz: 132.0, halfW: 3.40, halfL: 8.05 }),
        Object.freeze({ id: 'lbz_east_marina_promenade', lx: 8.5, lz: 137.5, halfW: 9.0, halfL: 1.5 }),
        Object.freeze({ id: 'lbz_yacht_finger_1', lx: 1.4, lz: 123.8, halfW: 1.9, halfL: 1.1 }),
        Object.freeze({ id: 'lbz_yacht_finger_2', lx: 15.2, lz: 132.2, halfW: 1.2, halfL: 4.1 }),
      ]),
    }),
    mainBar: Object.freeze({ minX: -14.0, maxX: 12.0, minZ: 28.0, maxZ: 56.0, cx: -1.0, cz: 42.0, f1Y: 0.62, f2Y: 4.22 }),
    eastCabanas: Object.freeze({ minX: 14.0, maxX: 34.0, minZ: -58.0, maxZ: 60.0 }),
    westBonfire: Object.freeze({ cx: -17.0, cz: 2.0, radius: 8.0 }),
    westDjStage: Object.freeze({ minX: -28.0, maxX: -14.0, minZ: -42.0, maxZ: -30.0, deckY: 0.82 }),
    northSwing: Object.freeze({ cx: -34.5, cz: -90.0, jettyMinX: -34.5, jettyMaxX: -28.5, jettyY: -0.35 }),
    // The north terrace, its railing sockets, the rotating optic and the projected light share this frame.
    northLighthouse: Object.freeze({
      cx: -3,
      cz: -132,
      radius: 14.9,
      deckY: 3.2,
      railR: 14.55,
      sides: 28,
      lampY: 20,
      sweepRate: 0.4,
      dip: 0.036,
    }),
  }),
  localToWorld(lx, ly = 0, lz = 0) {
    return {
      x: 572.0 + lx * _COS_YAW + lz * _SIN_YAW,
      y: -2.20 + ly,
      z: -1540.0 - lx * _SIN_YAW + lz * _COS_YAW,
    };
  },
  worldToLocal(wx, wy = -2.20, wz = -1540.0) {
    const dx = wx - 572.0;
    const dz = wz + 1540.0;
    return {
      lx: dx * _COS_YAW - dz * _SIN_YAW,
      ly: wy + 2.20,
      lz: dx * _SIN_YAW + dz * _COS_YAW,
    };
  },
});
