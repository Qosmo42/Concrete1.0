// 夜景亮灯时观众朝向江面，保留电梯出口、亮灯台、合影机位与望远镜通行空间。
export function mountainNeighbours(resident) {
  const deck = { y: 178.6, start: 7, end: 21.5, priority: 4, dry: true };
  const sunset = { ...deck, start: 16.75, end: 21, priority: 5 };
  return [
    resident(
      'hill-tea',
      '茉姨',
      'luosifen_boss',
      [[-258.13, 1431.65, 0, 'serve', -2.982]],
      '柠檬茶加了紫荆花蜜，喝口茶，慢慢看江。',
      {
        start: 6,
        end: 23,
        roof: true,
        y: 178.8,
        priority: 7,
        style: 2,
        steam: [-259.698, 1430.975, -2.982],
        hint: '问花茶',
      }
    ),
    resident(
      'hill-wait',
      '冬阳',
      'taxi_rider',
      [[-261.21, 1429.68, 0, 'phone', 1.1]],
      '你先点吧，我等朋友从山脚爬上来。',
      { ...deck, start: 9, end: 16.5, y: 178.8 }
    ),
    resident(
      'hill-photo',
      '小卢',
      'creative_local',
      [[-277.04, 1427.85, 0, 'photo', 2.226]],
      '站到双心里，按一下快门。换个方向，还能一起把柳江装进照片。',
      {
        ...deck,
        priority: 6,
        hint: '问机位',
        hand: 'hand_film_camera',
        action: 'peace',
      }
    ),
    resident(
      'hill-rail',
      '玉洁',
      'creative_local',
      [[-297.74, 1416.97, 0, 'photo', -2.68]],
      '从望远镜里能找到四个地标。我最喜欢看柳江上的喷泉。',
      { ...sunset, hand: 'hand_film_camera' }
    ),
    resident(
      'hill-city',
      '阿荣',
      'riverside_elder',
      [[-286.91, 1413.84, 0, 'point', -3.1]],
      '顺着江往回看，最先认出来的是哪座桥？',
      { ...deck, start: 6, end: 19.8, hint: '听他认桥' }
    ),
    resident(
      'hill-date',
      '小宁',
      'trendy_student',
      [
        [-290.5, 1424.44, 4, 'call', -2.91],
        [-293.99, 1423.06],
        [-296.55, 1419.63, 6, 'wave', -2.05],
      ],
      '太阳落山后别忙着走，晚上七点半全城亮灯。',
      { ...sunset, priority: 7 }
    ),
    resident(
      'hill-glass',
      '卓覃',
      'trendy_student',
      [
        [-282.34, 1421.15, 4, 'phone', 2.99],
        [-285.11, 1418.22],
        [-289.25, 1417.22, 6, 'point', -2.42],
      ],
      '我特意站在玻璃上等晚霞，脚下也有一片天。',
      { ...sunset, end: 20.75, speed: 1.021 }
    ),
    resident(
      'hill-friends',
      '佳佳',
      'night_foodie',
      [
        [-287.19, 1432.93, 4, 'call', 2.08],
        [-275.91, 1433.18],
        [-266.45, 1431.75, 7, 'point', 1.92],
      ],
      '上来一起喝油茶吗？最东头的亭子旁边还有一部电梯。',
      { ...deck, start: 10, end: 22 }
    ),
    resident(
      'hill-pair',
      '阿树',
      'creative_local',
      [
        [-288.49, 1436.05, 6, 'wave', 1.21],
        [-275.79, 1435.78],
        [-265.33, 1434.65, 7, 'phone', 2.62],
      ],
      '坐上面那排木看台，整条江都看得见。',
      { ...sunset }
    ),
    resident(
      'hill-stroll',
      '覃姐',
      'riverside_elder',
      [
        [-295.63, 1435.54, 3, 'phone', -1.49],
        [-297, 1429.21],
        [-303.13, 1429.12],
        [-309.77, 1428, 4, 'point', -1.95],
      ],
      '缆车那边还能往鱼峰山去。风大，记得把帽子拿好。',
      { ...deck, start: 7.5 }
    ),
    resident(
      'hill-view',
      '晓枫',
      'trendy_student',
      [[-282.88, 1453.08, 0, 'clap', -2.997]],
      '坐在木看台上等灯亮，像在等一场演出。',
      { ...sunset, y: 180.4 }
    ),
    resident(
      'hill-top',
      '南生',
      'creative_local',
      [[-270.2, 1458.27, 0, 'photo', -2.873]],
      '从高处拍，栏杆也能装进前景。',
      { ...deck, y: 181.2, hand: 'hand_film_camera' }
    ),
  ];
}
