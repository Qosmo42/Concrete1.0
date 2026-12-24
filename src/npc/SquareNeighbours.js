// 东广场、林荫道与跨路小展。桥面选取高层步行面，避免行人在桥下车道生成。
export function squareNeighbours(resident) {
  const bridge = (id, name, role, path, text, opts) =>
    resident('sq-' + id, name, role, path, text, { y: 4.936, start: 8, end: 21.5, ...opts });
  return [
    resident(
      'sq-guide',
      '温老师',
      'riverside_elder',
      [[-380.79, -611.142, 0, 'wave', 1.327]],
      '想看城里的风景？到人民广场北头，上天桥，两排灯笼中间有个小展。',
      { hint: '问展览', start: 9, end: 17.5, roof: true, y: 0.637, priority: 4 }
    ),
    resident(
      'sq-photographer',
      '小南',
      'creative_local',
      [[-366.587, -602.48, 0, 'photo', -1.91]],
      '再退两步，门上的字和檐下的灯笼就能一起拍进去了。',
      { hand: 'hand_film_camera', dry: true, start: 9.5, end: 19.2, hint: '聊构图', priority: 5 }
    ),
    resident(
      'sq-group',
      '沐沐',
      'trendy_student',
      [[-373.52, -605.06, 0, 'peace', 1.21]],
      '我们每年都在这级台阶前拍张照。今年我站最前面啦。',
      { start: 9.5, end: 13.5, dry: true, priority: 3 }
    ),
    resident(
      'sq-coach',
      '叶阿姨',
      'creative_local',
      [[-373.97, -604, 0, 'wave', 1.39]],
      '我带的第一届学生，现在也当老师了。',
      { start: 9.5, end: 13.5, dry: true, priority: 3 }
    ),
    resident(
      'sq-east',
      '大黄',
      'taxi_rider',
      [
        [-361.04, -613.97, 5, 'phone', -1.002],
        [-365.95, -619.5],
        [-369.28, -623.78],
        [-370.286, -633.49],
        [-367.67, -646.752, 6, 'call', 1.515],
      ],
      '我妈在这里等车。我每次来都认得出她那顶帽子。',
      { start: 10, end: 18.5, initial: 2 }
    ),
    resident(
      'sq-east-wait',
      '韩欢',
      'trendy_student',
      [
        [-368.537, -629.24, 4, 'stretch', -1.63],
        [-364.858, -619.46],
        [-364.438, -610.55],
        [-362.41, -604.69],
        [-360.5, -598.9, 5, 'phone', -2.87],
      ],
      '我朋友总把博物馆和工业博物馆弄混。她今天可别又跑过江了。',
      { start: 11.5, end: 19, initial: 1 }
    ),
    resident(
      'sq-reading',
      '杜姐',
      'riverside_elder',
      [
        [-380.55, -583.21, 4, 'phone', -1.698],
        [-378.454, -590.448],
        [-377.314, -594.572, 6, 'call', -2.32],
      ],
      '这边有树荫，脚走累了，往路边找张长凳坐坐。',
      { start: 8, end: 15.5, dry: true }
    ),
    resident(
      'sq-after',
      '乔禾',
      'night_foodie',
      [
        [-371.243, -602.8, 4, 'wave', 1.418],
        [-368.978, -607.58],
        [-366.587, -614.927],
        [-360.089, -617.8, 6, 'phone', -1.576],
      ],
      '天快黑了，绕去五星街吧。靠骑楼那头常有人唱歌。',
      { start: 16.5, end: 21 }
    ),
    bridge(
      'host',
      '李小春',
      'creative_local',
      [[-556.26, -723.978, 0, 'wave', 0.44]],
      '看中哪张照片了？翻开「柳州手记」，挑个街区，就能找到去那里的路。',
      { roof: true, hint: '听讲解', priority: 5 }
    ),
    bridge(
      'lane',
      '许言',
      'trendy_student',
      [
        [-541.77, -743.112, 5, 'phone', 1.52],
        [-543.18, -739.77],
        [-543.65, -735.03],
        [-543.517, -731.418],
        [-543.313, -728.54, 5, 'phone', 1.46],
      ],
      '照片里那排外摆，我好像去过。谷埠的宵夜，晚点去正好。',
      { initial: 2, roof: true, speed: 0.96 }
    ),
    bridge(
      'port',
      '东东',
      'night_foodie',
      [
        [-560.378, -749.78, 7, 'phone', -1.601],
        [-559.776, -743.74],
        [-559.571, -734.12],
        [-558.017, -730.878, 6, 'call', -0.984],
      ],
      '看这张风情港的落日，江水都变成金色了。',
      { initial: 1, start: 12.8, speed: 0.89 }
    ),
    bridge(
      'friends',
      '卓芝',
      'creative_local',
      [[-555.037, -719.64, 0, 'photo', 2.537]],
      '这块牌子就是集合点。我站这儿，等人到齐就按快门。',
      { start: 9.5, end: 20, hand: 'hand_film_camera', dry: true, priority: 3 }
    ),
    bridge(
      'view',
      '晴姐',
      'riverside_elder',
      [
        [-553.594, -729.881, 6, 'phone', 0.768],
        [-550.685, -733.921],
        [-551.373, -744.33],
        [-551.432, -752.916, 4, 'stretch', -1.9],
      ],
      '图书馆那张在大牌子背面。想去柳东的话，记得坐接驳车。',
      { speed: 0.84, initial: 0, dry: true, end: 17.2 }
    ),
    bridge(
      'commute',
      '何飞',
      'delivery_rider',
      [
        [-550.02, -754.114, 3, 'call', -1.68],
        [-550.496, -747.746],
        [-550.546, -739.12],
        [-550.133, -733.936],
        [-544.411, -731.457],
        [-544.055, -722.908],
        [-547.12, -716.893, 4, 'phone', -0.477],
      ],
      '我每天都过这座桥。下班来看展，灯亮起来比白天好看。',
      { speed: 1.57, initial: 4, start: 16.3, end: 22.7 }
    ),
    resident(
      'sq-shade',
      '魏伯',
      'riverside_elder',
      [
        [-562.31, -668.2, 3, 'stretch', 1.722],
        [-562.31, -680.341],
        [-562.9, -689.135],
        [-567.504, -693.645, 4, 'wave', 2.27],
      ],
      '趁天还没热，穿树荫走一圈，再到柳侯公园跟大家练练。',
      { start: 6, end: 9.3, dry: true, speed: 1.65 }
    ),
    resident(
      'sq-run',
      '林凡',
      'trendy_student',
      [
        [-540.7, -694.3],
        [-540.86, -678],
        [-539.512, -662.92],
        [-539.511, -644.325, 3, 'stretch', -3.051],
      ],
      '从广场跑到江边，过了五星街就能闻见江风了。',
      { start: 16.3, end: 20.7, speed: 2.38, dry: true, initial: 2 }
    ),
  ];
}
