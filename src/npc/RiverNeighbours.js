// 风情港两层沿江步道。坐标保留分层高度，避开新手落点、上升气流区、台阶口和摆摊经营位。
export function riverNeighbours(resident) {
  const list = [];
  const deck = (id, name, role, path, reply, options = {}) =>
    list.push(resident('fq-' + id, name, role, path, reply, { y: 7.6, ...options }));
  deck(
    'run',
    '小勤',
    'trendy_student',
    [
      [-497.2, 449.3, 4, 'stretch', -0.2],
      [-482.13, 445.68],
      [-469, 445.25],
      [-460, 446.05],
      [-457.94, 446.08, 3, 'wave', -0.53],
    ],
    '每天花开前来跑一圈，来回正好热身。',
    { start: 6, end: 9, speed: 3.02, dry: true, priority: 5, initial: 2 }
  );
  deck(
    'run-return',
    '阿庚',
    'delivery_rider',
    [
      [-496.2, 451.55, 4, 'thumbsup', 0.53],
      [-479, 448.85],
      [-463.3, 448.17],
      [-454, 448.77],
      [-442.12, 452.64, 5, 'stretch', 1.03],
    ],
    '白天跑单，傍晚跑步。',
    { start: 16, end: 19, speed: 2.83, dry: true, initial: 3 }
  );
  deck(
    'exercise',
    '凤姨',
    'riverside_elder',
    [[-438.5, 447.44, 0, 'stretch', -0.3]],
    '早，等下我还要去柳侯公园跟老朋友碰面呢。',
    { start: 6, end: 9, dry: true }
  );
  deck(
    'walk',
    '陈老师',
    'riverside_elder',
    [
      [-460.28, 451.59, 6, 'call', 0.29],
      [-450.38, 451.48],
      [-442.82, 451.19],
      [-433, 451.67],
      [-425.31, 454.83, 6, 'thumbsup', 0.9],
    ],
    '江边有上下两层路。西边天井那架楼梯就能下去。',
    { start: 6, end: 18.5, priority: 3, speed: 1.07 }
  );
  deck(
    'photographer',
    '鹿子',
    'creative_local',
    [
      [-485.61, 450.01, 8, 'photo', 1.422],
      [-475.48, 448.99],
      [-462.68, 449.49, 7, 'photo', -0.43],
    ],
    '来，花树作前景，等列车经过再拍。',
    { hand: 'hand_film_camera', priority: 3, start: 9, end: 22, dry: true, initial: 2 }
  );
  deck(
    'sunlight',
    '栗夏',
    'trendy_student',
    [[-483.46, 455.05, 0, 'peace', 2.89]],
    '太阳快下山啦。上马鞍山可以看到这整段江弯。',
    { start: 16, end: 18.5, dry: true, priority: 3 }
  );
  for (let i = 0; i < 2; i++) {
    deck(
      'date-' + i,
      i ? '秋白' : '安琪',
      i ? 'creative_local' : 'trendy_student',
      [
        [-488.72 - i * 0.77, 454 + i * 1.53, 4, 'call', 1.24],
        [-478, 450.05 + i * 1.26],
        [-465, 450.55 + i * 1.25],
        [-457.15, 450.05 + i * 1.24],
        [-447.64, 450.79 + i * 1.23],
        [-438, 452 + i * 1.33],
        [-430.1 - i * 1.45, 455.04, 7, 'heart', i ? 1.19 : -1.19],
      ],
      i ? '我俩每星期都来江边散一次步。' : '这里花瓣飘进江里，像一盏盏小灯。',
      { start: 16, end: 2, speed: 1.24, priority: 3, initial: 1 }
    );
  }
  deck(
    'sweet',
    '西柚',
    'trendy_student',
    [
      [-450.03, 447.45, 6, 'phone', 2.25],
      [-452.2, 448.93],
      [-460, 448.2, 3, 'wave', 2.99],
    ],
    '吃完粉再来杯糖水，吹着江风消消暑。',
    { start: 10, end: 2, speed: 1.2 }
  );
  deck('tea', '小柳', 'night_foodie', [[-454.3, 444.68, 0, 'slurp', 2.54]], '五星街双扶梯那儿的粉也好吃。', {
    start: 18.5,
    end: 2,
    dry: true,
    priority: 3,
  });
  deck(
    'film',
    '珍妮',
    'creative_local',
    [[-429.08, 443.75, 0, 'photo', 0.12]],
    '看见桥上那串车灯了吗？晚风里特别好看。',
    { start: 18.5, end: 24, dry: true, hand: 'hand_film_camera' }
  );
  deck('jazz', '小石', 'creative_local', [[-495.43, 459.3, 0, 'emote_guitar_riff', 2.44]], '这一首是我写给柳江的。', {
    start: 18.5,
    end: 22,
    dry: true,
    hint: '听首歌',
    action: 'clap',
    priority: 4,
  });
  deck('jazz-fan', '夏禾', 'trendy_student', [[-492.46, 459.79, 0, 'sway', -1.734]], '去窑埠走走吧，今晚灯笼都亮了。', {
    start: 18.5,
    end: 22,
    dry: true,
  });
  deck(
    'elevator',
    '施师傅',
    'riverside_elder',
    [
      [-544.83, 447.86, 4, 'wave', 0.34],
      [-537.5, 451],
      [-530.85, 454.57],
      [-514.9, 453.64, 5, 'phone', 0.13],
    ],
    '沿河堤往下走，晚上也能看见浮漂的亮光。',
    { start: 9, end: 22, speed: 0.88 }
  );
  // 下层保留临水正中的免费通道，不占用真实钓位和桥面。
  const quay = (id, name, role, path, reply, options) => deck(id, name, role, path, reply, { y: -1.75, ...options });
  quay(
    'jogger',
    '乐乐',
    'trendy_student',
    [
      [-489.8, 512.2, 5, 'phone', 0.17],
      [-480.42, 509.83],
      [-460.83, 507.52],
      [-438.55, 503.32],
      [-420, 499, 5, 'stretch', 0.28],
    ],
    '从江边跑到文惠桥，刚好赶上早餐。',
    { start: 6, end: 9, speed: 2.72, dry: true, initial: 2 }
  );
  quay(
    'fisher',
    '莫叔',
    'riverside_elder',
    [
      [-472.08, 518.75, 4, 'wave', -0.03],
      [-460, 519.84],
      [-449, 519.63],
      [-445.7, 520.17, 7, 'phone', -0.12],
    ],
    '想试手？东门古渡、窑埠栈桥有免费钓位。',
    { start: 6, end: 22, speed: 0.98, initial: 3, priority: 2 }
  );
  quay(
    'snap',
    '九九',
    'creative_local',
    [
      [-471.64, 514.63, 5, 'photo', -0.65],
      [-473.33, 511.47],
      [-481, 510.98],
      [-486.02, 512.7],
      [-492.26, 512.54, 6, 'photo', 2.83],
    ],
    '如果你也在等云轨，先举好相机。',
    { start: 9, end: 22, hand: 'hand_film_camera', dry: true }
  );
  quay(
    'skip',
    '庆庆',
    'night_foodie',
    [
      [-438.63, 508.75, 7, 'wave', 2.57],
      [-427, 503.39],
      [-408.33, 501.69, 7, 'call', -0.315],
    ],
    '水上冲关入口在这层，过天桥就看见了。',
    { start: 10, end: 2, speed: 1.39 }
  );
  deck(
    'evening-run',
    '小玉',
    'delivery_rider',
    [
      [-500.3, 452.4, 4, 'stretch', 1.88],
      [-488.02, 450.78],
      [-477.2, 449.17],
      [-465.34, 449.21],
      [-449.33, 448.02, 6, 'phone', -0.63],
    ],
    '绕着江边慢跑一圈，正好回来听最后一首。',
    { start: 19, end: 22.5, dry: true, speed: 2.46, initial: 1, priority: 3 }
  );
  deck(
    'encore',
    '梁叔',
    'riverside_elder',
    [[-496.81, 456.41, 0, 'clap', 0.445]],
    '小石在这里弹了几个夏天了，每次我都来。',
    { start: 18.5, end: 22, dry: true }
  );
  deck(
    'record',
    '阿绮',
    'taxi_rider',
    [
      [-498.367, 457.89, 6, 'photo', 1.128],
      [-499.37, 453.76],
      [-494.28, 452.47],
      [-488.46, 451.84],
      [-483.35, 451.59, 5, 'photo', -1.01],
    ],
    '想拍晚霞，把桥留在画面的左边。',
    { start: 17, end: 21.5, dry: true, hand: 'hand_film_camera', speed: 1.11, initial: 3, priority: 3 }
  );
  return list;
}
