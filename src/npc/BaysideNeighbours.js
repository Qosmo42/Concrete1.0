import { EARLY_CART, shopLane } from '../map/urban/CourtyardPlan.js';

export function baysideNeighbours(resident) {
  const { x, z, start, end, yaw, style } = EARLY_CART;
  return [
    // 沿用居民 ID，已记到手记里的拜访仍然有效。
    ...[-1, 1].map((side, i) => resident(
      'bay-chess-' + i, i ? '黄伯' : '老罗', 'riverside_elder',
      [[-64.08 + side * 0.97, 367.44, 0, 'chat', -side * Math.PI / 2]],
      i ? '老罗说今天江里放了大鱼。你去看过放鱼牌没有？' : '黄伯每天都来问我鱼情。我说，去龙城大钓场，比一比谁那条更重。',
      { dry: true, start: 7, end: 19.5, hint: '聊鱼情', priority: 6, action: 'wave' }
    )),
    resident(
      'bay-rice',
      '容姐',
      'luosifen_boss',
      [[...shopLane(2.55, 1.878), 0, 'serve', yaw]],
      '吃点糯米饭再走。往路边走就能看见云轨站，坐几站就到江边了。',
      { style, steam: [x, z, yaw], roof: true, start, end, hint: '问早', priority: 7, action: 'thumbsup' }
    ),
    resident(
      'bay-queue',
      '阿权',
      'delivery_rider',
      [
        [...shopLane(3.12, 4.635), 6, 'slurp', yaw + Math.PI],
        [-72.11, 364.71],
        [-68.8, 363.61],
        [-65.49, 363.76, 5, 'phone', 1.44],
      ],
      '我在等第一单。要攒柳币的话，生活中心的「生活目标」能看到今天的悬赏。',
      { start: 6, end: 10.5, initial: 0, dry: true, priority: 4 }
    ),
    resident(
      'bay-run',
      '亚欣',
      'trendy_student',
      [
        [-58.06, 355.951, 4, 'stretch', 0.427],
        [-58.618, 359.42],
        [-57.1, 363.31],
        [-55.94, 368.17],
        [-58.41, 371.54],
        [-60.411, 374.479],
        [-63.96, 375.313],
        [-66.53, 374.339],
        [-74.89, 373.51, 5, 'stretch', -2.58],
      ],
      '早啊。早上跑到江边去，路过公园还能遇见好多人。',
      { start: 6, end: 9, dry: true, speed: 2.447, initial: 2 }
    ),
    resident(
      'bay-book',
      '小七',
      'creative_local',
      [
        [...shopLane(7.94, 1.76), 6, 'phone', 2.56],
        [-69.45, 361.86],
        [-65.81, 364.052],
        [-62.79, 364.711],
        [-59.1, 364.89],
        [-58.58, 357.8, 8, 'wave', 2.525],
      ],
      '刚取完快递。找朋友的话，就约在这棵开花的树下吧。',
      { roof: true, start: 8, end: 21, initial: 2, priority: 2 }
    ),
    resident(
      'bay-late',
      '江平',
      'taxi_rider',
      [
        [...shopLane(6.38, 1.469), 6, 'phone', yaw + 0.31],
        [-71.52, 361.981],
        [-67.37, 361.208],
        [-65.589, 359.975, 4, 'call', 0.42],
      ],
      '夜班前来买一瓶水。凌晨这间便利店也亮着。',
      { start: 20, end: 3.97, roof: true, initial: 0 }
    ),
    resident(
      'bay-west',
      '萍萍',
      'creative_local',
      [
        [-53.65, 355.8, 4, 'phone', -0.27],
        [-50.34, 358.54],
        [-49.64, 362.55],
        [-47.82, 364.873],
        [-44.45, 367.33, 6, 'call', 0.74],
      ],
      '住这里，出门看看江面就知道今天的天气。',
      { start: 9, end: 22.5, initial: 1, roof: true }
    ),
    resident(
      'bay-watch',
      '陈叔',
      'riverside_elder',
      [[-64.381, 365.689, 0, 'call', 0.164]],
      '他们俩从春天下到冬天，我每天都来看看。',
      { start: 9.5, end: 17.5, dry: true }
    ),
  ];
}

export function seatedMotion(phase) {
  const pose = {
    hipsY: -0.451,
    tL: [-1.542, 0, 0.083],
    tR: [-1.53, 0, -0.08],
    kL: [1.506, 0, 0],
    kR: [1.483, 0, 0],
    spine: [0.18, 0, 0],
    neck: [0.4, 0, 0],
    sL: [-0.5, 0, 0.094],
    eL: [-0.585, 0, 0],
    sR: [-0.49, 0, 0],
    eR: [-0.71, 0, 0],
  };
  return {
    face: 'neutral',
    pose(t) {
      const w = Math.max(0, Math.sin(t * 0.856 + phase)) ** 4;
      pose.spine[0] = 0.162 + w * 0.31;
      pose.neck[0] = 0.391 - w * 0.27;
      pose.neck[1] = Math.sin(t * 0.84) * 0.172;
      pose.sR[0] = -0.663 - w * 0.693;
      pose.sR[1] = 0.18 * w;
      pose.eR[0] = -0.706 + 0.312 * w;
      return pose;
    },
  };
}
