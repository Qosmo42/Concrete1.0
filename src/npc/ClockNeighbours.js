import { clockWalk } from '../map/urban/CourtyardPlan.js';

// 一侧散步，另一侧等人，拱廊中线留给玩家。两位拿相机和手机的街坊遇雨沿各自原路退到檐下。
export function clockNeighbours(resident) {
  const inner = (t, ...a) => clockWalk(t, -1.364, ...a);
  const outer = (t, ...a) => clockWalk(t, 1.317, ...a);
  return [
    resident(
      'clock-stroll',
      '苏姐',
      'riverside_elder',
      [
        inner(0.17, 6, 'stretch', 1.72),
        inner(0.33),
        inner(0.49),
        inner(0.64),
        inner(0.81),
        inner(0.958, 5, 'wave', 0.236),
      ],
      '夏天沿着这排柱子走一圈，太阳晒不到。整点还能听见钟声。',
      { speed: 0.907, priority: 3, initial: 3, roof: true, end: 18.5 }
    ),
    resident(
      'clock-wait',
      '许朵',
      'trendy_student',
      [outer(0.244, 7, 'call', 1.491), outer(0.376), outer(0.476), outer(0.577, 4, 'wave', 0.723)],
      '我说钟楼底下见，她跑到对面去了。你看，这钟有四个面呢。',
      { start: 12.1, end: 22.75, priority: 2, roof: true }
    ),
    resident(
      'clock-lens',
      '春生',
      'creative_local',
      [
        outer(0.78, 3, 'phone', -0.355),
        outer(0.931),
        [-615.596, 334.593],
        [-614.737, 338.383],
        [-611.897, 340.126, 8, 'photo', -2.255],
      ],
      '退到东门边上，镜头抬一点儿，红廊和钟面就都进来了。',
      { start: 9.12, end: 21.5, initial: 3, hand: 'hand_film_camera', priority: 3, roof: true }
    ),
    resident(
      'clock-date',
      '陆小云',
      'night_foodie',
      [
        inner(0.82, 3, 'wave', 2.645),
        inner(0.67),
        inner(0.511),
        inner(0.358),
        inner(0.218),
        inner(0.157, 8, 'call', -3.025),
      ],
      '我从西门进，她从东门进。先碰到谁谁请宵夜！',
      { start: 18.5, end: 1.1, speed: 1.267, priority: 3, roof: true }
    ),
  ];
}
