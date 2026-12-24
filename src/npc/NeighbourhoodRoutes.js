import { yufengNeighbours } from './YufengNeighbours.js';
import { shuguangNeighbours } from './ShuguangNeighbours.js';
import { clockNeighbours } from './ClockNeighbours.js';
import { squareNeighbours } from './SquareNeighbours.js';
import { liudongNeighbours } from './LiudongNeighbours.js';
import { jiaheNeighbours } from './JiaheNeighbours.js';
import { mountainNeighbours } from './MountainNeighbours.js';
import { yaobuNeighbours } from './YaobuNeighbours.js';
import { gubuNeighbours } from './GubuNeighbours.js';
import { parkNeighbours } from './ParkNeighbours.js';
import { baysideNeighbours } from './BaysideNeighbours.js';
import { riverNeighbours } from './RiverNeighbours.js';
// 路径点为 [x,z,停留秒数,动作,面朝角]。时间是柳州世界时，跨午夜结束时可小于开始。
// 有屋檐的路径从檐下出发。下雨时人沿原路返回，避免直线穿过建筑、花箱或摊位。
import { FOOD_STALLS, foodEntrancePoint } from '../map/landmarks/diwang-wuxing/WuxingAxis.js';

const mealNames = ['粉摊阿珊', '阿巧', '覃师傅', '糯米阿婆'];
const greetings = [
  '酸笋在锅边。顺着骑楼走，转过弯还有一串暖灯。',
  '今天的青芒酸脆得很。两边扶梯都能上二楼。',
  '紫苏最后下锅才够香。晚点去谷埠，还有宵夜。',
  '早上赶时间，糯米饭包点脆油条就好。',
];

export function resident(id, name, role, path, reply, opts = {}) {
  return { id, name, role, path, reply, start: 6, end: 22, speed: 1.16, ...opts };
}

function foodPoint(u, s, ...args) {
  const [x, , z] = foodEntrancePoint(u, s);
  return [x, z, ...args];
}

function wuxing() {
  const w = [];
  for (let i = 0; i < 4; i++) {
    const { x, z, vendorX, vendorZ, start, end, yaw } = FOOD_STALLS[i];
    w.push(
      resident(
        'stall-' + i,
        mealNames[i],
        i === 1 ? 'creative_local' : 'luosifen_boss',
        [[vendorX, vendorZ, 0, 'serve', yaw]],
        greetings[i],
        {
          start,
          end,
          priority: 5,
          style: i,
          roof: true,
          hint: ['嗦碗粉', '尝酸嘢', '聊炒螺', '问早餐'][i],
          steam: i === 1 ? null : [x, z, yaw],
          action: i === 0 ? 'slurp' : 'thumbsup',
        }
      )
    );
  }
  // 两侧顾客在取餐口外停留，始终留出中央通道和扶梯入口。
  for (let i = 0; i < 4; i++) {
    const sign = i >= 2 ? 1 : -1,
      yaw = Math.atan2(10.5, 45) + (sign * Math.PI) / 2;
    const { start, end, station: spot } = FOOD_STALLS[i];
    const path =
      i % 2
        ? [
            foodPoint(sign * 3.17, 24.88, 4, 'call', yaw),
            foodPoint(sign * 1.67, 23),
            foodPoint(sign * 1.68, spot + 0.863, 9, 'slurp', yaw),
          ]
        : [
            foodPoint(sign * 1.05, 25.8, 6, 'phone', yaw + 0.53),
            foodPoint(sign * 1.13, 19.05),
            foodPoint(sign * 1.42, 16.93),
            foodPoint(sign * 1.66, spot - 0.766, 8, 'slurp', yaw),
          ];
    w.push(
      resident(
        'snack-' + i,
        ['小程', '林柚', '何叔', '杨桃'][i],
        i % 2 ? 'trendy_student' : 'night_foodie',
        path,
        '我和朋友约在双扶梯下面。街里越晚越香！',
        { start, end, priority: 3, roof: true, initial: i % 2 ? 0 : 3 }
      )
    );
  }
  w.push(
    resident(
      'wx-music',
      '阿越',
      'creative_local',
      [[-383.7, 135.98, 0, 'emote_guitar_riff', -0.68]],
      '下一首弹给你听。朋友到了就一起鼓掌吧！',
      { start: 18.5, end: 22, priority: 5, hint: '听一曲', action: 'clap', dry: true }
    ),
    resident('wx-fan', '小榆', 'trendy_student', [[-386.7, 138.4, 0, 'clap', 2.23]], '以前大家都约在红星下碰头。', {
      start: 18.5,
      end: 22,
      priority: 3,
      dry: true,
    }),
    resident(
      'wx-wait',
      '木子',
      'trendy_student',
      [
        [-404.3, 158.44, 5, 'call', 1.79],
        [-402.66, 155.63],
        [-402.52, 148.9, 7, 'phone', 0.31],
      ],
      '我在唱片行旁边等人。小时候就在这里听歌。',
      { roof: true, start: 9, end: 22, initial: 2, priority: 4 }
    ),
    resident(
      'wx-photo',
      '晓云',
      'creative_local',
      [
        [-389.7, 146.94, 9, 'photo', -0.861],
        [-387.24, 150.95],
        [-388.46, 156, 6, 'photo', -2.53],
      ],
      '退两步，把红星和橱窗一起装进取景框。',
      { hand: 'hand_film_camera', start: 9, dry: true, priority: 4 }
    ),
    resident(
      'wx-friend',
      '夏夏',
      'trendy_student',
      [[-392.89, 149.68, 0, 'peace', 2.28]],
      '在等朋友帮我拍一张，再去江边散步。',
      { start: 16, end: 22, dry: true, priority: 2 }
    ),
    resident(
      'wx-windows',
      '元元',
      'creative_local',
      [
        [-403.92, 160.39, 5, 'phone', 2.6],
        [-400.8, 164.19],
        [-395.83, 164.43],
        [-389.23, 159.34, 4, 'wave', -0.47],
      ],
      '小巷那面墙上画的是文惠桥。',
      { start: 9, end: 22, roof: true, initial: 1 }
    ),
    resident('wx-pose', '佳怡', 'trendy_student', [[-323.96, 109, 0, 'peace', -1.69]], '壁画上有条小船，你找到了吗？', {
      start: 10,
      end: 22,
      dry: true,
      priority: 3,
    }),
    resident(
      'wx-film',
      '小秋',
      'creative_local',
      [[-330.14, 108.61, 0, 'photo', 1.51]],
      '看花树中间，正好能拍到两道桥拱。',
      { hand: 'hand_film_camera', start: 10, end: 22, dry: true, priority: 3 }
    ),
    resident(
      'wx-couple-a',
      '冬冬',
      'trendy_student',
      [
        [-369, 150.77, 3, 'phone', 0.1],
        [-357.3, 147.06],
        [-354.6, 140.98],
        [-353.89, 125.75],
        [-354.27, 107.95, 4, 'wave', 1.53],
      ],
      '从这里往东，穿过花树就能看到美食街。',
      { start: 16, end: 2, speed: 1.31, initial: 2, hand: 'hand_lemon_tea' }
    ),
    resident(
      'wx-couple-b',
      '阿浩',
      'night_foodie',
      [
        [-369.9, 149.72, 4, 'wave', 0.4],
        [-358.62, 146.47],
        [-356.11, 140.55],
        [-355.88, 125.45],
        [-355.69, 108.34, 4, 'phone', 1.62],
      ],
      '一人一杯柠檬茶，走到江边刚刚好。',
      { start: 16, end: 2, speed: 1.28, initial: 2 }
    ),
    resident(
      'wx-buyer',
      '朝阳',
      'delivery_rider',
      [
        [-327.7, 120, 3, 'phone', 0.11],
        [-324.34, 122.78],
        [-314.22, 121.74],
        [-309.43, 121.36, 5, 'call', 3.06],
      ],
      '早高峰走大路。这里人多，进巷我都下车推着走。',
      { start: 6, end: 18.5, speed: 1.59 }
    )
  );
  const avenue = [
    [-302.9, 97.2],
    [-307.1, 79.8],
    [-312.2, 73],
    [-316.2, 64.8],
    [-321.1, 53],
    [-324.8, 45.4],
    [-331, 37.5],
    [-340.6, 29],
    [-347.6, 22.5],
    [-355.8, 16.4],
    [-376, 16.18],
    [-396, 15.92],
    [-416, 15.72],
  ];
  const names = ['桂圆', '糖豆', '廖叔', '钟姐', '小琪', '三木', '悠悠', '雅文', '苏合', '冬梅', '李叔', '小宋'];
  const tips = [
    '穿过这条巷，另一头就是解放南路。',
    '天暗了，抬头看看檐下的小灯。',
    '找个檐下等雨停吧。',
    '糖水铺和米粉铺，开到夜里两点。',
  ];
  for (let i = 0; i < 12; i++) {
    const sign = i % 2 ? 1 : -1,
      first = Math.floor(i / 2) * 2,
      last = first + 2;
    const path = [];
    for (let k = first; k <= last; k++) {
      const [x, z] = avenue[k],
        a = avenue[Math.max(0, k - 1)],
        b = avenue[Math.min(12, k + 1)];
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]),
        offset = sign * (1.83 + 0.22 * (i % 3));
      path.push([
        x + offset * Math.cos(yaw),
        z - offset * Math.sin(yaw),
        k === first ? 3 : k === last ? 5 : 0,
        k === last ? 'call' : 'phone',
        yaw + sign * 1.46,
      ]);
    }
    // 西段转角棚柱之间有窄口。行人分流到北侧门廊和街心两边，避开西侧栅栏。
    if (i >= 8) {
      path.length = 0;
      path.push(
        ...[
          [
            [-347.98, 20.72],
            [-355.41, 14.69],
            [-366.55, 12.52],
            [-371.23, 11.4],
          ],
          [
            [-349.31, 23.32],
            [-356.1, 18.13],
            [-361.1, 16.08],
            [-368.23, 15.45],
          ],
          [
            [-376.72, 11.53],
            [-392.1, 11.62],
            [-412.09, 12.69],
          ],
          [
            [-382.3, 15.85],
            [-396.32, 15.74],
            [-398.9, 12.55],
            [-403.42, 11.4],
          ],
        ][i - 8]
      );
      path[0].push(3, 'phone', 0.84);
      path[path.length - 1].push(4, 'call', -1.98);
    }
    w.push(
      resident(
        'arcade-' + i,
        names[i],
        ['night_foodie', 'trendy_student', 'creative_local'][i % 3],
        path,
        tips[i % 4],
        { start: i % 2 ? 6 : 9, end: i % 3 === 0 ? 22 : 2, initial: i % 3, speed: 1.04 + 0.085 * (i % 6), priority: 2 }
      )
    );
  }
  return w;
}

export function neighbourhoodRoutes() {
  return [
    ...wuxing(),
    ...riverNeighbours(resident),
    ...baysideNeighbours(resident),
    ...parkNeighbours(resident),
    ...gubuNeighbours(resident),
    ...yaobuNeighbours(resident),
    ...mountainNeighbours(resident),
    ...jiaheNeighbours(resident),
    ...liudongNeighbours(resident),
    ...squareNeighbours(resident),
    ...clockNeighbours(resident),
    ...shuguangNeighbours(resident),
    ...yufengNeighbours(resident),
  ];
}
