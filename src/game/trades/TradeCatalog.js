// 龙城百业在路面交接。风情港上层步道比柳江路高近十米，不能隔层取送。
function stop(id, name, kitchen, x, z, dx, dz, y = -2.2) {
  return Object.freeze({ id, name, kitchen, x, z, y, curb: { x: x + dx, z: z + dz, y } });
}

export const STOPS = Object.freeze([
  stop('port', '风情港西口', '江畔老粉店', -503, 462, -0.8, -5.7),
  stop('stage', '喷泉观景口', '水舞冰室', -369, 445.5, -0.6, -5.7),
  stop('willow', '柳江路口', '树下卤味铺', -231, 439.2, 0.9, -5.6),
  stop('bay', '湾景公寓江堤', '楼下早餐铺', -63, 392, -3.1, -4.8),
  stop('east', '东门城楼南', '城门口酸嘢', 49, 311, -3.1, -4.6),
  stop('bridge', '文惠桥北岸', '桥头夜宵档', 174, 216.5, -3.3, -4.6),
  stop('sand', '金沙角江湾', '江湾糖水铺', 292, 21, -5.6, -0.9),
]);

export const BY_STOP = Object.freeze(Object.fromEntries(STOPS.map(p => [p.id, p])));
export const ROLES = Object.freeze(['delivery', 'ride', 'stall']);
export const JOB_NAMES = Object.freeze({ delivery: '柳快送', ride: '龙城网约车', stall: '街头摆摊' });
export const ROADSIDE_M = 14;
export const CROWD_M = 82;
export const PARKED_MPS = 1.65;
export const EVENT_LENGTH = 10 * 60 * 1000;
export const SHIFT_LENGTH = 180 * 1000;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const near = (a, b, radius = ROADSIDE_M) => !!a && !!b && distance(a, b) <= radius && Math.abs(a.y - b.y) <= 3.6;
export const badWeather = id => /_rain|snow/.test(id || '');

export const PEOPLE = Object.freeze([
  {
    key: 'fq-photographer', name: '鹿子', job: '江畔摄影师', taste: 2, ride: 'view',
    outings: [['bay', '捎我回湾景洗照片好吗？'], ['port', '陪我去风情港拍水舞吧！']],
    dish: '炸蛋螺蛳粉', ask: '炸蛋分着装，浸久就不脆了。', trip: '窗边有好光，经过取景点时慢一点。',
    thanks: '正好赶上这束光。下次搭你的车去追晚霞！', returnLine: '开摊记得叫我，我带相机来。', stallLine: '别动，这张开摊照我给你留着！',
    letter: '送来的炸蛋还是脆的。后来坐上你的车，我说想拍张江景，你就真放慢了。今天换我帮你留一张。',
    gift: '第一张开摊照', greeting: '还是你最懂我！那天江边的照片，我洗出来啦。',
  },
  {
    key: 'fq-exercise', name: '凤姨', job: '晨练领队', taste: 0, ride: 'steady',
    outings: [['willow', '能送我去柳江路带大伙热身吗？'], ['bay', '捎我去湾景找晨练队吧。']],
    dish: '鲜汤切粉', ask: '清清爽爽就好，别把汤洒了。', trip: '我有点晕车，转弯慢点，别急刹。',
    thanks: '还是热的，明天晨练我喊大伙一起点。', returnLine: '坐你的车放心。下回我去你摊上尝尝。', stallLine: '这个味道对咯！我给你留了个好摊位。',
    letter: '我在车上怕晕，你记得。你摊子上的清汤，我也记得。下次晨练收队，我给你把靠树荫的位置留着。',
    gift: '晨练队的摊位签', greeting: '你开的车可稳了。来，跟我们一起活动活动！',
  },
  {
    key: 'gb-cart-1', name: '莹姐', job: '谷埠酸嘢摊主', taste: 1, ride: 'hurry',
    outings: [['east', '能捎我去东门摆酸嘢摊吗？'], ['stage', '送我去喷泉口摆摊吧！']],
    dish: '酸辣拌粉', ask: '赶着开档，辣油再多一勺。', trip: '客人等着买酸嘢，能准点送到吗？',
    thanks: '吃完就去开档！收摊时能顺路捎我吗？', returnLine: '赶上开档了！我给你捎点青芒。', stallLine: '这手艺我认了！下次我们俩拼个摊。',
    letter: '你送来的那碗粉，我站在摊前几口就吃完了。这罐辣椒盐是我自己调的，青芒切薄点，蘸一下试试。',
    gift: '一罐自制辣椒盐', greeting: '赶上那回开档，全靠你帮忙。来片酸芒吗？',
  },
  {
    key: 'fq-run-return', name: '阿庚', job: '骑手兼跑友', taste: 2, ride: 'hurry',
    outings: [['bridge', '我得去桥北接班，捎我一程？'], ['east', '去东门找跑友，能带我吗？']],
    dish: '加蛋干捞粉', ask: '跑了一天，想吃份扎实的。', trip: '我要去接班，帮我看一眼时间。',
    thanks: '你也熟这条路了！今天收工坐你车。', returnLine: '来得及！我把你摊位发跑友群啦。', stallLine: '再打包一份，晚班的兄弟也想尝尝。',
    letter: '以前看你赶单，现在在你摊边排队。我给跑友们说，下回沿江跑完就来这儿，给我多留个蛋。',
    gift: '柳江夜跑队徽', greeting: '从一开始跑单，到自己当老板，你真行！',
  },
  {
    key: 'fq-walk', name: '陈老师', job: '沿江散步客', taste: 0, ride: 'view',
    outings: [['sand', '想去金沙角写生，能坐你的车吗？'], ['port', '带我去风情港画水舞吧！']],
    dish: '素菜豆腐粉', ask: '我的这份要清淡，青菜放上面。', trip: '路过江湾时慢慢开，想再看看江景。',
    thanks: '辛苦你了。下次想请你带我沿江看看。', returnLine: '画里的柳江就是这个角度！下回去找你的摊。', stallLine: '这摊子真有生活味，给你画了张小像。',
    letter: '坐在你车里看江，桥下那道光刚好落在速写本上。我把你和摊车添进了画里，这张送你。',
    gift: '柳江速写', greeting: '沿江那一程，我还记得呢。画稿已经收好了。',
  },
  {
    key: 'gb-cart-0', name: '韦叔', job: '谷埠炒螺师傅', taste: 1, ride: 'steady',
    outings: [['stage', '还要去喷泉口送宵夜，走一趟？'], ['bay', '捎我去湾景拿点紫苏吧。']],
    dish: '紫苏炒螺', ask: '紫苏最后放，汤汁别漏了。', trip: '带了一罐螺汤上车，稳当些就好。',
    thanks: '闻着真香，下回送我去江边进货吧。', returnLine: '一滴都没洒！开摊时让我试试味。', stallLine: '火候到位！这个炒螺方子归你了。',
    letter: '年轻时第一次赶夜市，手忙脚乱把紫苏煮老了。方子背面给你多写了一句，起锅才下紫苏。',
    gift: '紫苏炒螺手抄方', greeting: '试过我教你的炒螺了吗？紫苏最后放！',
  },
]);

// 每位街坊记得最近一次没尽兴的原因。回到同一行把心愿做对，就能补上这份人情。
export const SECOND_CHANCES = Object.freeze({
  meal: { role: 'delivery', short: '上回送得慢', line: '上回送来时已经不新鲜了。今天能快些吗？' },
  box: { role: 'delivery', short: '上回磕了包装', line: '上回路上颠得有点厉害，这趟帮我放稳些吧。' },
  wait: { role: 'delivery', short: '上回等了好久', line: '上回等久了，今天早点出发吧。' },
  view: { role: 'ride', short: '上回错过江景', line: '上回没赶上江景。这回陪我慢慢看两秒吧。' },
  bumpy: { role: 'ride', short: '上回坐车晕了', line: '上回我有点晕，今天车开稳一点好吗？' },
  late: { role: 'ride', short: '上回迟到了', line: '上回差点误事，今天争取准点到！' },
  taste: { role: 'stall', short: '上回拿错了', line: '上回拿错了，今天我还想试试心里那款。' },
});

export const TRAITS = Object.freeze({
  hurry: { tag: '赶时间', goal: '准点到达' },
  steady: { tag: '怕晕车', goal: '舒适度保持 85 以上' },
  view: { tag: '想看江景', goal: '在取景点以 30 km/h 以下行驶 2 秒' },
});

export const SPECIALS = Object.freeze({
  nightvan: ['清汤青菜', '红油酸笋', '双份炸蛋'],
  flowertruck: ['素白栀子', '红玫瑰', '向日葵'],
  yepcamp: ['无糖冷萃', '桂花热茶', '厚乳拿铁'],
});

export const REQUESTS = Object.freeze({
  nightvan: ['清淡点，想喝汤。', '就爱那口酸辣！', '加个脆的，管饱。'],
  flowertruck: ['想要白色，香一点。', '送爱人，想要红的。', '送朋友，像太阳一样。'],
  yepcamp: ['想喝冰的，不加糖。', '来杯热的，带点花香。', '奶味浓一点的。'],
});

const INCIDENTS = [
  ['port', '水舞散场，末班车满了', '观众在西口等车，沿江小摊也吃紧。', 'ride', 1, '最后一拨观众也接上了车'],
  ['bay', '湾景楼下的百家宴', '邻居临时多摆了三桌，急等加菜。', 'delivery', 2, '桌桌都上齐了热菜'],
  ['stage', '江边乐队临时加演', '乐手喊大家来听安可，想带份宵夜。', 'stall', 1, '摊主请乐手吃上了庆功宴'],
  ['east', '东门骑友临时补给站', '车队提前抵达，急需餐饮和接驳。', 'delivery', 0, '骑友们补足了给养'],
  ['willow', '柳江路快闪小集', '街坊临时凑了场市集，正在找摊主。', 'stall', 2, '小集的长桌坐满了人'],
  ['bridge', '桥北摄影团收工', '器材多，摄影师们急着分批回家。', 'ride', 0, '最后一箱器材也送到了'],
];

// 召集人跟随活动走，身份与口味沿用街坊档案。
export const hostFor = event => ({ port: 4, bay: 1, stage: 5, east: 3, willow: 2, bridge: 0 })[event.stop];

const sceneWeather = weather => /snow/.test(weather) ? 'snowstorm' : badWeather(weather) ? 'heavy_rain' : '';

export function newIncident(now, env = {}, online = 1) {
  const id = Math.floor(now / EVENT_LENGTH);
  // 每轮始终从同一份服务端快照读取。中途变天会改变运费，不会把进行中的活动挪到另一个路口。
  const [stop, headline, note, priority, trend, ending] = INCIDENTS[id % INCIDENTS.length];
  const weather = sceneWeather(env.weatherId);
  const wet = !!weather;
  return {
    id, stop, title: wet ? (/snow/.test(env.weatherId) ? '风雪里临时加开暖站' : '阵雨突至，街坊在等车') : headline,
    note: wet ? '大家在等热食、避雨的地方和一程顺风车。' : note,
    wet, weather, rush: null,
    priority: wet ? 'ride' : priority, trend: wet ? 1 : trend, ending: wet ? '等候的街坊都安顿好了' : ending,
    goal: Math.min(30, 5 + Math.floor(Math.max(0, online - 1) / 3)),
    counts: { delivery: 0, ride: 0, stall: 0 }, people: 0, points: 0, endsAt: (id + 1) * EVENT_LENGTH,
  };
}

// 一场内只追加一次。中途转雨雪会提前触发，否则在第三到第五分钟召集当前最缺人手的行当。
export function incidentRush(event, now, weather) {
  if (event.rush || now >= event.endsAt) return null;
  const wet = !event.wet && badWeather(weather);
  const planned = event.endsAt - EVENT_LENGTH + (185 + event.id % 107) * 1000;
  if (!wet && now < planned) return null;
  const role = wet ? 'ride' : ROLES.reduce((a, b) => event.counts[a] <= event.counts[b] ? a : b, event.priority);
  return rushNotice(role, Math.min(event.endsAt, (wet ? now : planned) + 120000), wet ? weather : '');
}

export function rushNotice(role, until, sky) {
  const weather = sceneWeather(sky);
  const headlines = { delivery: '厨房刚接到一桌团餐', ride: '末班接驳车满座', stall: '街坊又摆了两张长桌' };
  const title = weather === 'snowstorm' ? '雪下起来了，帮忙接人' : weather ? '突然下雨了，急找顺风车' : headlines[role];
  return { title, role, until, weather };
}

export function activeRush(event, now) {
  return event.rush && now < event.rush.until ? event.rush : null;
}

export function greetingFor(book, residentKey) {
  const index = PEOPLE.findIndex(p => 'resident-' + p.key === residentKey || p.key === residentKey);
  const memory = book?.friends?.[index];
  if (!memory?.visits) return '';
  const p = PEOPLE[index];
  if (memory.miss) return SECOND_CHANCES[memory.miss].line;
  if (memory.mask === 7) return p.greeting;
  if (memory.stars <= 3) return '上回有点小遗憾，这次我还想再试试。';
  if (memory.group) return '上回团购整整六份，大家都拿到了。又见面啦！';
  if (memory.last === 'stall') {
    const name = SPECIALS[memory.lastShop]?.[memory.usual[memory.lastShop]];
    return name ? '又碰上啦！上回你亲手做的' + name + '，今天还卖吗？' : '认出你了！上次在你摊上买的那份我还想打包带走。';
  }
  if (memory.last === 'delivery') return '是你给我送的' + p.dish + '吧？下次去江边还找你。';
  return '上次搭你的车去' + (BY_STOP[memory.stop]?.name || '江边') + '，真巧，今天又碰上了！';
}
