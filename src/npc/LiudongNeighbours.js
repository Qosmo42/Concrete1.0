import { LD_X, LD_Z, plazaY } from '../map/landmarks/liudong/LiudongPlan.js';

export function liudongNeighbours(resident) {
  const list = [];
  const snap = { hand: 'hand_film_camera', hint: '聊摄影', dry: true };
  const visit = (id, name, role, path, line, opts = {}) => {
    const [u, v] = path[opts.initial || 0];
    list.push(
      resident(
        'ld-' + id,
        name,
        role,
        path.map(([x, z, ...rest]) => [LD_X + x, LD_Z + z, ...rest]),
        line,
        { y: plazaY(u, v), priority: 3, start: 8, end: 22.5, ...opts }
      )
    );
  };
  visit(
    'host',
    '方宁',
    'creative_local',
    [
      [-59.94, 94.12, 7, 'wave', 1.82],
      [-58.46, 90.91],
      [-55, 88.31],
      [-49.57, 84.97],
      [-42.1, 82.52, 5, 'point', -2.46],
    ],
    '前面地上有八个琴键。横着走就会响，也可以跟朋友分两边弹。',
    { hint: '问路', priority: 6, start: 7, end: 23 }
  );
  visit(
    'waiting',
    '小夏',
    'trendy_student',
    [
      [-62.87, 88.49, 8, 'phone', 1.38],
      [-61, 93.6],
      [-59.3, 99.44],
      [-54.1, 102.71, 5, 'call', 2.66],
    ],
    '去风情港的话，就在这块绿色牌子前搭车，不用买票。',
    { start: 10, end: 23 }
  );
  visit(
    'river',
    '韦秀',
    'creative_local',
    [
      [-53.18, 109.49, 8, 'photo', -0.64],
      [-66, 111.46],
      [-86.62, 111.03, 6, 'photo', 0.21],
    ],
    '往桥那边看，太阳刚好落进拱圈里。',
    { ...snap, start: 15, end: 19 }
  );
  visit(
    'music',
    '阿泉',
    'night_foodie',
    [
      [-43.46, 72.3, 7, 'sway', -2.48],
      [-48, 71.46],
      [-61.35, 71.3, 4, 'thumbsup', 1.92],
    ],
    '先找两个一样的数字。听，同一个音，可以有高有低。',
    { dry: true, priority: 6, start: 15, initial: 1 }
  );
  visit(
    'music-day',
    '冬梅',
    'creative_local',
    [
      [-38.13, 61.07, 5, 'point', -0.238],
      [-37.56, 69.81],
      [-40.18, 71.39],
      [-42.26, 74.07, 6, 'wave', -2.48],
    ],
    '图书馆就在会展中心右边，有人把信留在翻开的书里。',
    { priority: 5, start: 7, end: 16 }
  );
  visit(
    'morning',
    '何伯',
    'riverside_elder',
    [
      [-66.43, 79, 4, 'stretch', -2.3],
      [-67.15, 65.43],
      [-66.87, 48.85],
      [-57, 42],
      [-55.58, 31.28, 5, 'stretch', 0.34],
    ],
    '每天顺着这道弧走一趟，清晨的空气最舒服。',
    { dry: true, start: 6, end: 10, priority: 4, speed: 1.62 }
  );
  visit(
    'photo',
    '琦琦',
    'trendy_student',
    [
      [-48.51, 56.28, 9, 'photo', -0.11],
      [-48.41, 47.32],
      [-49.66, 27.13],
      [-50.17, 16.81, 6, 'photo', 3.12],
    ],
    '沿两道花池的正中间站，拍出来的会展中心像展开的翅膀。',
    { ...snap, priority: 4 }
  );
  visit(
    'venue',
    '小叶',
    'creative_local',
    [
      [-53.74, -38.59, 6, 'phone', 0.64],
      [-51.45, -33.2],
      [-49.75, -15.22],
      [-49.26, 6.91],
      [-47.41, 20.04, 5, 'wave', -0.67],
    ],
    '屋顶的天窗是一格一格的，从上面看特别像一排琴键。',
    { roof: true, initial: 1, start: 9, end: 20 }
  );
  visit(
    'gate',
    '郑明',
    'taxi_rider',
    [
      [-47.54, -41.63, 8, 'point', -0.51],
      [-44.03, -34.68],
      [-34.3, -28.24],
      [-22.17, -27.92, 5, 'phone', -0.18],
    ],
    '你从这里往右，顺着树荫一直走，就是图书馆。',
    { roof: true, start: 8, end: 20 }
  );
  visit(
    'cross',
    '阿健',
    'trendy_student',
    [
      [-8.45, 32.71, 6, 'call', -1.4],
      [11.39, 33.56],
      [39.25, 33.83],
      [64.41, 37.84],
      [73.64, 38.63, 6, 'phone', -1.78],
    ],
    '广场上风大，把作业装进包里才放心。',
    { initial: 1, dry: true, start: 9, end: 19 }
  );
  visit(
    'couple',
    '晓遥',
    'creative_local',
    [
      [109.33, 12.08, 8, 'photo', 2.795],
      [109.37, 34.35],
      [110.1, 46.22, 4, 'peace', 2.88],
    ],
    '看这里的树影，从早上到傍晚，一直在地面上写字。',
    { ...snap, initial: 1 }
  );
  visit(
    'reading',
    '小喻',
    'trendy_student',
    [
      [119.81, -19.22, 4, 'phone', 0.45],
      [119.38, -5.42],
      [119.56, 24],
      [119.81, 47.68, 7, 'call', -2.57],
    ],
    '还好有个地方能坐下来，把今天的事写完。',
    { roof: true, start: 9, initial: 1 }
  );
  visit(
    'lane',
    '惠娴',
    'creative_local',
    [
      [122, -22.28, 4, 'point', -0.71],
      [123.03, -6.02],
      [121.68, 19.42],
      [122.32, 35.75, 5, 'phone', -0.29],
    ],
    '我在南门前这排树下等人。',
    { roof: true, start: 12, initial: 2 }
  );
  visit(
    'shelves',
    '万叔',
    'riverside_elder',
    [
      [99.8, -31.28, 6, 'phone', -1.57],
      [102.26, -29.34],
      [109.71, -29.92, 6, 'point', 1.41],
    ],
    '以前的人坐在河堤上读书，现在我喜欢靠着书架听雨。',
    { roof: true, priority: 4, start: 7, end: 19.5 }
  );
  visit(
    'desk',
    '星星',
    'creative_local',
    [
      [111.73, -30.92, 12, 'wave', 0.86],
      [110.88, -35.54],
      [111.03, -40.46, 6, 'phone', 1.37],
    ],
    '中间那本摊开的书收着给柳州的来信。走过去就能翻。',
    { roof: true, hint: '问来信', priority: 6, start: 7, end: 23 }
  );
  for (const [i, [u, v, side, name]] of [
    [105, -20, -1, '欧阳'],
    [105, -33, 1, '纪文'],
    [128, -25, -1, '伊伊'],
    [128, -40, 1, '小翰'],
  ].entries()) {
    visit(
      'study-' + i,
      name,
      i % 2 ? 'trendy_student' : 'creative_local',
      [[u + 0.17, v + side * 1.208, 0, 'read', side > 0 ? Math.PI : 0]],
      [
        '书里写了五星街的老唱片店，有空要去逛一次。',
        '这一页读完就回去吃饭。',
        '自习间隙，我会去江边走一圈。',
        '借我一支铅笔，我给这首诗画一座桥。',
      ][i],
      { seat: true, phase: i * 2.48, start: i % 2 ? 12 : 7.5, end: i % 2 ? 23 : 20.5, priority: 5, roof: true }
    );
  }
  return list;
}

// 坐姿抬腕翻页，再顺着书脊往下读。手指与双腿沿用同一副街头角色的关节。
export function readingMotion(phase) {
  const pose = {
    hipsY: -0.454,
    tL: [-1.52, 0, 0.056],
    tR: [-1.53, 0, -0.084],
    kL: [1.515, 0, 0],
    kR: [1.51, 0, 0],
    spine: [0.226, 0, 0],
    neck: [0.395, 0, 0],
    sL: [-1.288, 0, 0.045],
    eL: [-0.942, 0, 0],
    sR: [-1.21, 0, 0.025],
    eR: [-0.88, 0, 0],
  };
  return {
    face: 'neutral',
    pose(t) {
      const a = t * 0.663 + phase;
      const turn = Math.max(0, Math.sin(a)) ** 10;
      pose.neck[0] = 0.392 + 0.069 * Math.sin(a * 0.783);
      pose.neck[1] = 0.103 * Math.sin(a * 2.78);
      pose.sR[0] = -1.28 - 0.232 * turn;
      pose.sR[1] = 0.517 * turn;
      pose.eR[0] = -0.97 - 0.131 * turn;
      return pose;
    },
  };
}
