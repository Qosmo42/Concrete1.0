import { YUFENG_FRONTAGES } from '../map/urban/GubuStreetPlan.js';

// 沿飞鹅二路与鱼峰路的四段步道。横向位置取自门面轴线，屋檐下是首点。
// 桥南这条路有明显高差，途中不锁地面标高。
export function yufengNeighbours(resident) {
  const list = [];
  function add(street, id, name, role, start, end, path, reply, opts = {}) {
    const side = YUFENG_FRONTAGES[street];
    const stops = path.map(([u, d, seconds, action, turn = 0]) =>
      side.point(u, d, seconds, action, side.yaw + Math.PI + turn)
    );
    list.push(resident('yf-' + id, name, role, stops, reply, { start, end, roof: true, ...opts }));
  }
  add(
    0,
    'rice',
    '小彭',
    'delivery_rider',
    6,
    11.5,
    [
      [108.42, 1.63, 6, 'phone'],
      [104.73, 2.27],
      [100.61, 2.14, 4, 'call', -2.04],
    ],
    '早上飞鹅二路车多，我会沿着店门口走过去。南边拱门那儿晚上还有摊子。'
  );
  add(
    0,
    'photo',
    '桂香姨',
    'riverside_elder',
    8,
    16.81,
    [
      [39.25, 1.74, 9, 'phone', 0.46],
      [33.54, 2.01],
      [27.18, 1.93, 6, 'wave', -2.18],
    ],
    '相片洗好了。下午去江边，等开往城中的车上桥，能看着两岸一起亮起来。',
    { speed: 0.84 }
  );
  add(
    1,
    'gift',
    '乔雅',
    'creative_local',
    9,
    20.6,
    [
      [4.37, 1.594, 6, 'heart'],
      [7.81, 1.74],
      [10.22, 1.692, 4, 'call', 0.31],
    ],
    '挑几枝花给跳舞的朋友。她在谷埠街南口等我，绕过楼角，沿着这一排店走就是了。'
  );
  add(
    2,
    'record',
    '小覃',
    'trendy_student',
    10,
    20.3,
    [
      [192.46, 1.81, 9, 'phone', -0.37],
      [188.43, 2.31],
      [183.83, 2.08, 5, 'wave', 1.81],
    ],
    '外婆说，家里的唱机还能用。今晚上想听现场的，你可以去飞鹅路找阿宽。',
    { initial: 1 }
  );
  add(
    2,
    'dye',
    '秋桐',
    'creative_local',
    11.48,
    18.71,
    [
      [211.78, 1.732, 5, 'phone'],
      [206.62, 2.264],
      [198.16, 2.21, 6, 'heart', 0.68],
    ],
    '画柳江的水，我带了三支蓝色的笔。江边的树又多，绿色也得多挑几支。',
    { initial: 2 }
  );
  add(
    2,
    'reading',
    '江叔',
    'riverside_elder',
    8.66,
    17.74,
    [
      [108.2, 1.76, 6, 'phone'],
      [113.57, 2.25],
      [119.95, 1.94, 7, 'wave', 1.76],
    ],
    '想找旧连环画？我听说马鞍山脚那家书屋就有。',
    { speed: 0.87 }
  );
  add(
    2,
    'songs',
    '六六',
    'night_foodie',
    17,
    21.93,
    [
      [55.67, 1.61, 5, 'call'],
      [49.511, 2.22],
      [45.26, 1.824, 10, 'phone'],
    ],
    '顺着金色的灯带走，到飞鹅路再往西去。听到歌声就快到拱门了。'
  );
  add(
    2,
    'ice',
    '佳怡',
    'trendy_student',
    16,
    23.08,
    [
      [21.02, 1.662, 7, 'call', 0.24],
      [24.27, 1.99],
      [31.7, 2.41, 7, 'phone', -0.27],
    ],
    '凉一点的晚上，我和朋友喜欢买碗热糖水，再一起走到江边。'
  );
  add(
    3,
    'turn',
    '明哥',
    'taxi_rider',
    18,
    1.5,
    [
      [10.83, 1.91, 5, 'phone'],
      [12.67, 2.36],
      [18.22, 2.14, 5, 'wave', -1.79],
    ],
    '夜班刚收车。你去吃宵夜吗？红拱门下面挺热闹的。'
  );
  return list;
}
