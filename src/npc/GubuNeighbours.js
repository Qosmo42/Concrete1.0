import {
  EAST,
  WEST_ALLEY,
  EAST_ALLEY,
  GUBU_CARTS,
  FOLDING_TABLES,
  BUSKER,
  GUBU_PERFORMANCE,
} from '../map/urban/GubuStreetPlan.js';

export function gubuNeighbours(resident) {
  const meetings = [];
  const service = [
    '我炒螺最后放紫苏。趁着热，和朋友分一盘正好。',
    '酸嘢有甜有辣，先来一片青芒。',
    '刚烤好的玉米最香。听到音乐了吗？顺着小灯再往前走。',
    '热粉来一碗。我们从早上六点开到凌晨两点。',
  ];
  for (const [i, c] of GUBU_CARTS.entries()) {
    const { x, z, vendorX, vendorZ, yaw, start, end, style, u } = c;
    meetings.push(
      resident(
        'gb-cart-' + i,
        ['韦叔', '莹姐', '串哥', '小周'][i],
        i === 1 ? 'creative_local' : 'luosifen_boss',
        [[vendorX, vendorZ, 0, 'serve', yaw]],
        service[i],
        {
          style,
          steam: style === 1 ? null : [x, z, yaw],
          roof: true,
          start,
          end,
          priority: 6,
          hint: ['尝炒螺', '尝酸嘢', '找烧烤', '吃碗粉'][i],
          action: i === 3 ? 'slurp' : 'thumbsup',
        }
      )
    );
    const a = EAST.point(u + 0.801, 4.146, 5, 'phone', EAST.yaw);
    meetings.push(
      resident(
        'gb-order-' + i,
        ['小伟', '高高', '圆圆', '叶青'][i],
        i % 2 ? 'night_foodie' : 'trendy_student',
        [a, EAST.point(u + 2.3, 3.371), EAST.point(u + 3.151, 5.349), EAST.point(u + 3.148, 7.863, 4, 'wave', 0.26)],
        '我朋友在路边等我，一会儿再绕到街里面走走。',
        { start: Math.max(start, 16), end, initial: 0, priority: 3, dry: true }
      )
    );
  }
  for (const i of [0, 2])
    for (const s of [-1, 1]) {
      const [u, d] = FOLDING_TABLES[i];
      meetings.push(
        resident(
          'gb-eat-' + i + '-' + s,
          ['阿南', '乐乐', '小麦', '阿程'][i + (s + 1) * 0.5],
          s === 1 ? 'creative_local' : 'night_foodie',
          [EAST.point(u + s * 1.113, d, 0, 'supper', EAST.yaw - (s * Math.PI) / 2)],
          '夜里逛累了，在这里吹吹风，喝杯凉茶。',
          { seat: true, dry: true, priority: 4, start: i ? 19 : 17, end: i ? 1 : 2, phase: i + s * 2 }
        )
      );
    }
  meetings.push(
    resident(
      'gb-music',
      '阿宽',
      'creative_local',
      [[...BUSKER, 0, 'emote_guitar_riff', EAST.yaw]],
      '唱到十点。一起打着拍子，把今天的烦恼都扔掉。',
      { ...GUBU_PERFORMANCE, dry: true, priority: 6, hint: '听街头弹唱', action: 'clap' }
    )
  );
  for (let i = 0; i < 3; i++) {
    const u = 66 + i * 2.2,
      d = i === 1 ? 10.67 : 9.35;
    meetings.push(
      resident(
        'gb-listen-' + i,
        ['季晴', '小孙', '媛媛'][i],
        i ? 'trendy_student' : 'night_foodie',
        [EAST.point(u, d, 0, i === 1 ? 'sway' : 'clap', EAST.yaw + Math.PI + (i - 1) * 0.347)],
        '我们专门等他来唱这一首。',
        { ...GUBU_PERFORMANCE, priority: 3, dry: true }
      )
    );
  }
  for (const [k, axis] of [WEST_ALLEY, EAST_ALLEY].entries()) {
    for (let i = 0; i < 4; i++) {
      const u = 7.528 + i * 14.94,
        d = [2.415, 3.266, 2.791, 3.37][i];
      meetings.push(
        resident(
          'gb-shop-' + k + '-' + i,
          ['老方', '花卷', '琳琳', '陈东', '月月', '燕子', '家铭', '阿飞'][i + k * 4],
          ['delivery_rider', 'trendy_student', 'creative_local', 'taxi_rider'][(i + k) % 4],
          [
            axis.point(u, 1.603, 6, 'phone', axis.yaw + 2.98),
            axis.point(u + 2.344, d),
            axis.point(u + 12.38, d),
            axis.point(u + 15.12, 1.75, 4, 'call', axis.yaw - 2.761),
          ],
          '穿过大拱门就到飞鹅路了，宵夜摊在商场东边。',
          {
            start: i === 1 ? 6 : 9,
            end: i === 2 ? 1 : 22,
            speed: 1.115 + i * 0.197,
            initial: i % 3,
            roof: true,
            priority: 2,
          }
        )
      );
    }
  }
  return meetings;
}
