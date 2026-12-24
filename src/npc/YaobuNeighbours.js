export function yaobuNeighbours(resident) {
  const paper = { start: 18.5, end: 2, dry: true, priority: 6, action: 'clap' };
  return [
    resident(
      'yao-paper',
      '阿桂师傅',
      'riverside_elder',
      [[1096.67, -376.19, 0, 'point', 1.08]],
      '船划过塔影的时候，看船尾那只鸬鹚。纸偶是我一刀一刀刻出来的。',
      { ...paper, hint: '看灯影', priority: 9 }
    ),
    resident(
      'yao-drawing',
      '阿珍',
      'creative_local',
      [
        [1097.73, -374.6, 4, 'phone', 3.05],
        [1096.73, -372.08],
        [1094.62, -367.82, 5, 'wave', -0.89],
      ],
      '晚上六点半来看灯影戏，白幕上会有一只船。',
      { start: 9, end: 18.5, priority: 5, dry: true }
    ),
    resident(
      'yao-applause',
      '梓宁',
      'trendy_student',
      [[1098.28, -372.91, 0, 'clap', 2.838]],
      '山还是这几座，纸船又从那头划回来了。',
      { ...paper, end: 22 }
    ),
    resident(
      'yao-film',
      '小筠',
      'yaobu_hanfu',
      [[1113.22, -375.36, 0, 'photo', 0.099]],
      '退到花纹的边上，往上抬一点镜头。瞧，五层楼的灯都装进月亮里了。',
      {
        start: 16,
        end: 23,
        hand: 'hand_film_camera',
        hint: '问取景',
        action: 'peace',
        priority: 8,
        dry: true,
      }
    ),
    resident(
      'yao-silk',
      '槿儿',
      'yaobu_hanfu',
      [
        [1114.65, -368.43, 6, 'peace', -2.77],
        [1115.6, -366.9],
        [1119.32, -365.81],
        [1123.15, -365.49],
        [1125.18, -370.01, 7, 'wave', -1.48],
      ],
      '跟朋友在月门的两边各站一个，等灯亮了再合影。',
      { start: 11, end: 22.5, dry: true, priority: 6 }
    ),
    resident(
      'yao-rounds',
      '阿岑',
      'creative_local',
      [
        [1145.54, -373.01, 9, 'point', -1.872],
        [1142.6, -371.72],
        [1133.69, -370.53],
        [1121.25, -371.78],
        [1118.45, -373.91, 4, 'phone', -1.91],
      ],
      '灯最密的那一头，每到入夜就像过节。',
      { ...paper, action: 'wave' }
    ),
    resident(
      'yao-together',
      '绮绮',
      'yaobu_hanfu',
      [
        [1119.23, -372.28, 4, 'call', -1.62],
        [1128.2, -371.89],
        [1138.52, -370.24],
        [1145.7, -370.17, 5, 'bow', 1.59],
      ],
      '灯笼下面等我，花落在衣服上也好看。',
      { start: 17, end: 22, dry: true, priority: 4 }
    ),
    resident(
      'yao-search',
      '小园',
      'trendy_student',
      [[1094.46, -336.97, 0, 'photo', 1.304]],
      '仔细看楼梯中间的龙。绕到左侧还有一条挂满灯笼的小路。',
      {
        start: 9,
        end: 22.5,
        hand: 'hand_film_camera',
        dry: true,
        hint: '问灯廊',
        priority: 5,
      }
    ),
    resident(
      'yao-tour',
      '覃婶',
      'riverside_elder',
      [
        [1096.29, -372.01, 6, 'wave', 0.29],
        [1098.34, -366],
        [1097.95, -361.83],
        [1096.37, -359.41],
        [1091.81, -355.32],
        [1090.38, -347.24],
        [1093.8, -341.7, 4, 'point', 1.03],
      ],
      '我带你顺着石板路去看看龙城阁。',
      { start: 7, end: 22, dry: true, priority: 5, speed: 1.08 }
    ),
    resident(
      'yao-tourist',
      '余生',
      'taxi_rider',
      [
        [1094.12, -337.76, 7, 'call', 1.6],
        [1093.02, -344.62],
        [1091.85, -350.13],
        [1092.43, -356.06],
        [1092.82, -362.95],
        [1093.16, -367.69],
        [1095.97, -369.24],
        [1098.04, -368.73, 6, 'phone', 2],
      ],
      '穿过这条巷子吃点凉粉，再坐船回家。',
      { start: 16, end: 2, dry: true, priority: 3 }
    ),
    resident(
      'yao-dusk',
      '乐宜',
      'yaobu_hanfu',
      [
        [1086.95, -327.06, 5, 'sway', 1.92],
        [1092.32, -323.17],
        [1099.14, -319.12, 4, 'wave', 1.81],
      ],
      '我最喜欢天快黑那一会儿，红灯笼和紫色的天。',
      { start: 16, end: 22, priority: 4, dry: true }
    ),
  ];
}
