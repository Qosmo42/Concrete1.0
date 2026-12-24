from pathlib import Path
import re

PATH = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js')
src = PATH.read_text(encoding='utf-8')


def days_for(grow_min):
    h = grow_min / 60
    if h <= 2: return 1
    if h <= 5: return 2
    if h <= 9: return 3
    if h <= 14: return 4
    if h <= 20: return 5
    return 6


NEW = [
    ('autumn', '青提马卡龙', 'flower', 300, '青提奶油夹心，清甜脆爽的绿色小点'),
    ('summer', '西瓜屋', 'tree', 510, '西瓜皮搭成的小屋，红瓤门前藏着夏日清凉'),
    ('winter', '雪滴花', 'flower', 180, '白雪般的小花垂首开放，是冬末第一声春讯'),
    ('winter', '银叶菊', 'flower', 210, '银白色叶片如霜似雪，自带清冷光泽'),
    ('spring', '樱桃起士蛋糕花', 'flower', 300, '樱桃与芝士叠成花朵，浓郁又俏皮'),
    ('special', '羽翼精灵', 'tree', 1200, '金色羽翼裹着小小的精灵，停在花丛间发光'),
    ('special', 'Luminie', 'tree', 1560, '一团会发光的绿色星体，叶片里藏着森林的微光'),
    ('autumn', '斑点秋海棠', 'flower', 240, '叶面洒满银白斑点，像被星光轻轻点过'),
    ('winter', '草莓马卡龙', 'flower', 300, '草莓奶油夹心，粉嫩得像一小口春天'),
    ('winter', '草莓纸杯蛋糕', 'flower', 300, '草莓奶油顶着小花，甜点杯里装着一整天的好心情'),
    ('special', '橙碎行星', 'tree', 990, '橙红色星球碎开一半，露出甜蜜的宇宙夹心'),
    ('autumn', '橙子马卡龙', 'flower', 300, '橙香奶油夹心，明亮酸甜的秋日小点'),
    ('summer', '凤梨屋', 'tree', 510, '凤梨屋顶长满绿叶，热带小屋里住着夏天'),
    ('spring', '鸡蛋花', 'flower', 240, '花瓣外白内黄，像切开的水煮蛋，热带香气清甜'),
    ('autumn', '咖啡豆马卡龙', 'flower', 300, '咖啡奶油夹心，微苦回甘，像专注后的清醒'),
    ('summer', '可可碎纸杯蛋糕', 'flower', 300, '可可碎铺满奶油，浓郁里带一点脆'),
    ('special', '辣椒丛', 'flower', 300, '红辣椒挂满枝头，热烈又泼辣的小灌木'),
    ('autumn', '蓝莓马卡龙', 'flower', 300, '蓝莓奶油夹心，酸甜里藏着森林的蓝'),
    ('autumn', '蓝莓纸杯蛋糕', 'flower', 300, '蓝莓奶油顶着小花，酸甜清爽的一杯'),
    ('winter', '绿萝', 'flower', 180, '心形绿叶垂蔓生长，耐阴好养的室内绿植'),
    ('spring', '木槿', 'flower', 240, '朝开暮落的木槿花，温柔地开满整树'),
    ('summer', '柠檬纸杯蛋糕', 'flower', 300, '柠檬奶油清爽酸甜，像午后的一束阳光'),
]

CAKES = [
    (5, '五月蛋糕树', 720, '五月花事正盛，蛋糕树把春末的甜意挂满枝头'),
    (6, '六月蛋糕树', 780, '六月阳光初盛，枝头蛋糕像一场小小的庆祝'),
    (7, '七月蛋糕树', 840, '七月盛夏，蛋糕树把蝉鸣和甜味一起挂上枝头'),
    (8, '八月蛋糕树', 900, '八月晚风温柔，蛋糕层层叠起夏末的欢喜'),
    (9, '九月蛋糕树', 960, '九月开学季，蛋糕树替你把新学期的期待点亮'),
    (10, '十月蛋糕树', 1020, '十月金秋，蛋糕与落叶一起铺成丰收的颜色'),
    (11, '十一月蛋糕树', 1080, '十一月微凉，蛋糕树把暖意留在枝头'),
    (12, '十二月蛋糕树', 1140, '十二月岁末，蛋糕树为一整年的坚持加冕'),
]


def entry(season, name, typ, grow, desc, challenge=None):
    extras = ''
    if challenge:
        extras = ', challengeMonth: ' + str(challenge) + ', challengeOnly: true'
    return (
        '  { id: "' + season + '_' + name + '", name: "' + name + '", season: "' + season +
        '", type: "' + typ + '", days: ' + str(days_for(grow)) + ', growMin: ' + str(grow) +
        extras + ', desc: "' + desc + '", art: "assets/plants/' + season + '/' + name + '.webp" },'
    )


# 类别 / 生长时间调整：保留原 id，避免旧图鉴收藏失效
src = re.sub(
    r'(\{ id: "spring_紫藤萝".*?growMin: )480(,.*?\})',
    r'\g<1>420\g<2>',
    src,
)
src = re.sub(
    r'(\{ id: "special_梨树屋".*?season: )"special"(.*?type: "tree", days: )5(, growMin: )1080(.*?art: )"assets/plants/special/梨树屋\.webp"(.*?\})',
    r'\g<1>"autumn"\g<2>3\g<3>510\g<4>"assets/plants/autumn/梨树屋.webp"\g<5>',
    src,
)
src = re.sub(
    r'(\{ id: "special_银杏树".*?season: )"special"(.*?days: )4(, growMin: )660(.*?art: )"assets/plants/special/银杏树\.webp"(.*?\})',
    r'\g<1>"autumn"\g<2>4\g<3>660\g<4>"assets/plants/autumn/银杏树.webp"\g<5>',
    src,
)

assert 'id: "special_梨树屋", name: "梨树屋", season: "autumn"' in src
assert 'id: "special_银杏树", name: "银杏树", season: "autumn"' in src
assert 'id: "spring_紫藤萝", name: "紫藤萝", season: "spring", type: "tree", days: 3, growMin: 420' in src

lines = ['', '  // 新植物 III：常规图鉴 22 种']
for row in NEW:
    lines.append(entry(*row))
lines.append('')
lines.append('  // 月份蛋糕树：挑战限定，累计专注达到对应月份后解锁')
for month, name, grow, desc in CAKES:
    lines.append(entry('special', name, 'tree', grow, desc, challenge=month))

block = '\n'.join(lines) + '\n'
src = src.replace('];\n\nexport const PLANT_BY_ID', block + '];\n\nexport const PLANT_BY_ID', 1)

meta = '''
// 月度挑战：每 31 个有专注记录的自然日算 1 个月。
// 蛋糕树不进入每日随机种子与礼物池，只能从挑战面板种下。
export const CHALLENGE_DAYS_PER_MONTH = 31;
export const CHALLENGE_MONTHS = Object.freeze([5, 6, 7, 8, 9, 10, 11, 12]);
export function challengeDaysForMonth(month) {
  return Math.max(1, Math.round(Number(month) || 0)) * CHALLENGE_DAYS_PER_MONTH;
}
export const CHALLENGE_PLANTS = Object.freeze(
  PLANTS.filter(p => Number(p.challengeMonth) > 0)
    .slice()
    .sort((a, b) => a.challengeMonth - b.challengeMonth)
);
'''
src = src.replace('\nexport function plantById(id) {', meta + '\nexport function plantById(id) {', 1)

old_draw = '''export function drawSeed(season, rand = Math.random) {
  const r = rand();
  let pool;
  if (r < 0.60) {
    pool = PLANTS.filter(p => p.season === season && p.type === 'flower');
  } else if (r < 0.90) {
    pool = PLANTS.filter(p => p.season === season && p.type === 'tree');
  } else if (r < 0.96) {
    pool = PLANTS.filter(p => p.season !== season && p.season !== 'special' && p.type === 'flower');
  } else if (r < 0.99) {
    pool = PLANTS.filter(p => p.season !== season && p.season !== 'special' && p.type === 'tree');
  } else {
    const type = rand() < 0.5 ? 'flower' : 'tree';
    pool = PLANTS.filter(p => p.season === 'special' && p.type === type);
  }

  return pickOne(pool, rand)
    || pickOne(PLANTS.filter(p => p.season === season), rand)
    || PLANTS[0];
}'''
new_draw = '''export function drawSeed(season, rand = Math.random) {
  const r = rand();
  // 挑战限定蛋糕树不能从每日种子池里掉出来，必须走挑战面板。
  const normalPlants = PLANTS.filter(p => !p.challengeOnly);
  let pool;
  if (r < 0.60) {
    pool = normalPlants.filter(p => p.season === season && p.type === 'flower');
  } else if (r < 0.90) {
    pool = normalPlants.filter(p => p.season === season && p.type === 'tree');
  } else if (r < 0.96) {
    pool = normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.type === 'flower');
  } else if (r < 0.99) {
    pool = normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.type === 'tree');
  } else {
    const type = rand() < 0.5 ? 'flower' : 'tree';
    pool = normalPlants.filter(p => p.season === 'special' && p.type === type);
  }

  return pickOne(pool, rand)
    || pickOne(normalPlants.filter(p => p.season === season), rand)
    || normalPlants[0];
}'''
assert old_draw in src
src = src.replace(old_draw, new_draw, 1)

PATH.write_text(src, encoding='utf-8')
print('written', PATH, 'bytes', PATH.stat().st_size)
