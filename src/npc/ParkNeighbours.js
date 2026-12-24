// 同一块晨练场在不同时段供不同的人使用。玩家可以在领练者旁边学一次云手。
export function parkNeighbours(resident) {
  const morning = [
    ['覃伯', 'riverside_elder', -140, -483.6],
    ['兰姐', 'creative_local', -142.77, -481.27],
    ['小柳', 'trendy_student', -137.39, -481.27],
    ['韦叔', 'taxi_rider', -141.47, -478.64],
    ['阿禾', 'delivery_rider', -138.52, -478.64],
  ].map(([name, role, x, z], i) =>
    resident(
      'park-hands-' + i,
      name,
      role,
      [[x, z, 0, 'cloud_hands', i ? 0.12 : 0.04]],
      i ? '手跟着腰走。练完绕到池边，桥旁的荷花开了。' : '来，跟我慢慢换重心。每天六点到九点，我在这儿。',
      { start: 6, end: 9, action: 'cloud_hands', dry: true, hint: '学云手', priority: i ? 6 : 8, phase: i * 0.094 }
    )
  );
  return [
    ...morning,
    resident(
      'park-photo',
      '芝芝',
      'trendy_student',
      [[-64.52, -317.05, 0, 'photo', Math.PI]],
      '站在桥上能看清荷叶中间那一朵，小小的。',
      { start: 8, end: 19, hand: 'hand_film_camera', dry: true, priority: 6, hint: '问花期', y: 2.736, action: 'peace' }
    ),
    resident(
      'park-past',
      '唐爷爷',
      'riverside_elder',
      [
        [-84.73, -315.03, 5, 'call', 0.19],
        [-72, -315.12],
        [-64, -315.14],
        [-57.3, -315.21],
        [-47.17, -315.09, 5, 'stretch', -2.06],
      ],
      '走完这座小桥，回头看看水面。荷花藏在两边，桥上看得最清楚。',
      { start: 6, end: 13, speed: 0.783, dry: true, priority: 4 }
    ),
    resident(
      'park-lights',
      '小檀',
      'creative_local',
      [[-66.84, -317.03, 0, 'phone', -3.09]],
      '我喜欢等到桥灯亮起来，再拍一张照片。',
      { start: 18.5, end: 22, y: 2.735, dry: true, priority: 4 }
    ),
    resident(
      'park-dawn',
      '慧姨',
      'creative_local',
      [
        [-43.77, -327.92, 6, 'stretch', -1.6],
        [-43.23, -318],
        [-43.08, -311],
        [-43.48, -307],
        [-45.02, -302],
        [-47.48, -297],
        [-48.29, -294],
        [-52.742, -288.145, 4, 'wave', -1.074],
      ],
      '看着路边的花往北走，树荫里还有一块练太极的地方。',
      { dry: true, start: 6, end: 10.5, speed: 2.22, initial: 2 }
    ),
    resident(
      'park-welcome',
      '郑文',
      'riverside_elder',
      [
        [-152.38, -256.68, 8, 'call', -1.355],
        [-141.77, -256.3],
        [-128.63, -255.754],
        [-118.14, -255.564, 6, 'phone', 0.11],
      ],
      '进门往右手边绕过小楼，有一池荷花。',
      { start: 6, end: 18.5, initial: 0, dry: true, priority: 3 }
    ),
    resident(
      'park-wait',
      '阿霞',
      'trendy_student',
      [[-156.277, -258.872, 0, 'phone', -1.421]],
      '西南门到了，等朋友一起进去走走。',
      { start: 9, end: 21, roof: true, priority: 3 }
    ),
    resident(
      'park-verses',
      '邓老师',
      'creative_local',
      [[-140.815, -488.02, 0, 'call', 3.11]],
      '读一遍，数一数这两句里藏了几个“柳”字？',
      { start: 9, end: 18.5, dry: true, priority: 6, hint: '听诗' }
    ),
    resident(
      'park-recital',
      '小和',
      'trendy_student',
      [
        [-138.93, -487.5, 8, 'phone', 3.07],
        [-135.43, -486.36],
        [-134.42, -482.54],
        [-130.746, -480.966],
        [-123.84, -481.1, 5, 'call', 2.76],
      ],
      '你也背得出这首诗吗？柳州的柳，怎么念都好听。',
      { start: 9, end: 18.5, dry: true, priority: 4 }
    ),
    ...['阿蓉', '小陆', '何阿姨'].map((name, i) =>
      resident(
        'park-evening-' + i,
        name,
        ['creative_local', 'night_foodie', 'riverside_elder'][i],
        [[-142.71 + i * 2.71, -481, 0, 'sway', 0.34]],
        '走累了就坐一坐，想动一动也可以一起来。',
        { start: 18.5, end: 21.5, action: 'sway', dry: true, priority: 4, hint: '一起摇摆' }
      )
    ),
  ];
}
