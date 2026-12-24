// 图鉴数据：以「TomaPlan植物原始素材」的 186 个阶段文件夹为准重建。
// 每株自带段数与逐段立绘：stages 是正常生长段（最后一张为开花/完成态），withered 是超时失败立绘。
// 段数不统一（4 段或 7 段为主），所有显示进度的地方都要按 plant.stages.length 取图。
export const DAY_BUDGET = 180;
export const DAY_MS = 86400000;
/**
 * 花园：四座园。两座花草园（花草花园 / 溪畔花圃）各 20×8=160 格；
 * 两座树木园各 10×6=60 格。花草共用同一间花草仓库，树木共用同一间树木仓库。
 * 额度按「园」计算：每座园各存一份摆放列表，同一株可以在不同园里各摆一次，
 * 在一座园里摆过的植物拖回仓库后，还能再摆进同类型的另一座园。
 * 仓库（图鉴收集数）不设上限，格子数才是唯一的天花板。
 */
export const GARDEN_KINDS = Object.freeze({
  flower: { type: 'flower', name: '花草花园', cells: 160 },
  creek: { type: 'flower', name: '溪畔花圃', cells: 160 },
  tree: { type: 'tree', name: '树木花园', cells: 60 },
  grove: { type: 'tree', name: '树林花园', cells: 60 },
});
/** 按园导出格子上限，直接取 GARDEN_KINDS.cells，避免再加园时漏掉某一个键。 */
export const GARDEN_LIMITS = Object.freeze(
  Object.fromEntries(Object.entries(GARDEN_KINDS).map(([kind, spec]) => [kind, spec.cells])),
);
/** 仓库/图鉴的兜底上限：只是防脏数据的保险丝，实际收集多少就能存多少。 */
export const GARDEN_STORE_MAX = 9999;
export const GARDEN_LEGACY_SEED_MAX = 80;

// 完整阶段词库；每株按自己的段数从里面等距取词，见 stageNamesFor()。
const STAGE_VOCAB = ['种子', '发芽', '幼苗', '展叶', '抽枝', '花苞', '开花'];
export const STAGE_NAMES = ['种子', '发芽', '展叶', '花苞', '开花'];

export const SEASONS = [
  { id: 'spring', name: '春' },
  { id: 'summer', name: '夏' },
  { id: 'autumn', name: '秋' },
  { id: 'winter', name: '冬' },
  { id: 'special', name: '特殊' },
];

// 「特殊类」口径保底：仙子 9 株已并入特殊树木，fairy 只作旧存档兼容
export const SPECIAL_SEASONS = Object.freeze(['special', 'fairy']);
export function isSpecialSeason(seasonId) {
  return SPECIAL_SEASONS.includes(seasonId);
}
export function isSpecialPlant(plant) {
  return !!plant && isSpecialSeason(plant.season);
}

export const PLANTS = [
  { id: "spring_玫瑰", name: "玫瑰", en: "Rose", season: "spring", type: "flower", days: 2, growMin: 180, desc: "红玫瑰热烈如火，是爱情的头号代表", art: "assets/plants/spring/玫瑰/stage04.webp", stages: ["assets/plants/spring/玫瑰/stage01.webp", "assets/plants/spring/玫瑰/stage02.webp", "assets/plants/spring/玫瑰/stage03.webp", "assets/plants/spring/玫瑰/stage04.webp"], withered: "assets/plants/spring/玫瑰/withered.webp" },
  { id: "spring_康乃馨", name: "康乃馨", en: "Carnation", season: "spring", type: "flower", days: 2, growMin: 150, desc: "母爱的象征，花瓣层叠芬芳，献给母亲的花", art: "assets/plants/spring/康乃馨/stage04.webp", stages: ["assets/plants/spring/康乃馨/stage01.webp", "assets/plants/spring/康乃馨/stage02.webp", "assets/plants/spring/康乃馨/stage03.webp", "assets/plants/spring/康乃馨/stage04.webp"], withered: "assets/plants/spring/康乃馨/withered.webp" },
  { id: "spring_蓝花", name: "蓝花", en: "Blue Flower", season: "spring", type: "flower", days: 2, growMin: 180, desc: "蓝紫花瓣层层展开，花心翘起一弯橙黄，像落在叶间的一小片晴空", art: "assets/plants/spring/蓝花/stage04.webp", stages: ["assets/plants/spring/蓝花/stage01.webp", "assets/plants/spring/蓝花/stage02.webp", "assets/plants/spring/蓝花/stage03.webp", "assets/plants/spring/蓝花/stage04.webp"], withered: "assets/plants/spring/蓝花/withered.webp" },
  { id: "spring_四叶草", name: "四叶草", en: "Four-Leaf Clover", season: "spring", type: "flower", days: 1, growMin: 90, desc: "三片心形小叶挤成一簇，偶尔多出一片，就成了被幸运偏爱的四叶草", art: "assets/plants/spring/四叶草/stage04.webp", stages: ["assets/plants/spring/四叶草/stage01.webp", "assets/plants/spring/四叶草/stage02.webp", "assets/plants/spring/四叶草/stage03.webp", "assets/plants/spring/四叶草/stage04.webp"], withered: "assets/plants/spring/四叶草/withered.webp" },
  { id: "spring_百合花", name: "百合花", en: "Lily Flower", season: "spring", type: "flower", days: 2, growMin: 180, desc: "花姿雅致清香宜人，象征百年好合", art: "assets/plants/spring/百合花/stage04.webp", stages: ["assets/plants/spring/百合花/stage01.webp", "assets/plants/spring/百合花/stage02.webp", "assets/plants/spring/百合花/stage03.webp", "assets/plants/spring/百合花/stage04.webp"], withered: "assets/plants/spring/百合花/withered.webp" },
  { id: "spring_郁金香", name: "郁金香", en: "Tulip", season: "spring", type: "flower", days: 2, growMin: 195, desc: "杯状花冠在春光里举起，像一排彩色小酒杯", art: "assets/plants/spring/郁金香/stage04.webp", stages: ["assets/plants/spring/郁金香/stage01.webp", "assets/plants/spring/郁金香/stage02.webp", "assets/plants/spring/郁金香/stage03.webp", "assets/plants/spring/郁金香/stage04.webp"], withered: "assets/plants/spring/郁金香/withered.webp" },
  { id: "spring_山茶花", name: "山茶花", en: "Camellia", season: "spring", type: "flower", days: 2, growMin: 240, desc: "山茶冬末春初开花，花瓣温润如玉", art: "assets/plants/spring/山茶花/stage04.webp", stages: ["assets/plants/spring/山茶花/stage01.webp", "assets/plants/spring/山茶花/stage02.webp", "assets/plants/spring/山茶花/stage03.webp", "assets/plants/spring/山茶花/stage04.webp"], withered: "assets/plants/spring/山茶花/withered.webp" },
  { id: "spring_薰衣草", name: "薰衣草", en: "Lavender", season: "spring", type: "flower", days: 1, growMin: 120, desc: "紫蓝色花穗香气舒缓，普罗旺斯的代表", art: "assets/plants/spring/薰衣草/stage07.webp", stages: ["assets/plants/spring/薰衣草/stage01.webp", "assets/plants/spring/薰衣草/stage02.webp", "assets/plants/spring/薰衣草/stage03.webp", "assets/plants/spring/薰衣草/stage04.webp", "assets/plants/spring/薰衣草/stage05.webp", "assets/plants/spring/薰衣草/stage06.webp", "assets/plants/spring/薰衣草/stage07.webp"], withered: "assets/plants/spring/薰衣草/withered.webp" },
  { id: "spring_波斯菊", name: "波斯菊", en: "Cosmos", season: "spring", type: "flower", days: 2, growMin: 210, desc: "细茎托着白、黄、珊瑚色的小花，风一吹就轻轻点头", art: "assets/plants/spring/波斯菊/stage07.webp", stages: ["assets/plants/spring/波斯菊/stage01.webp", "assets/plants/spring/波斯菊/stage02.webp", "assets/plants/spring/波斯菊/stage03.webp", "assets/plants/spring/波斯菊/stage04.webp", "assets/plants/spring/波斯菊/stage05.webp", "assets/plants/spring/波斯菊/stage06.webp", "assets/plants/spring/波斯菊/stage07.webp"], withered: "assets/plants/spring/波斯菊/withered.webp" },
  { id: "spring_天竺葵", name: "天竺葵", en: "Geraniums", season: "spring", type: "flower", days: 2, growMin: 180, desc: "伞形花球团在枝头，粉紫花瓣层层叠叠，窗台上一开就是小半年", art: "assets/plants/spring/天竺葵/stage07.webp", stages: ["assets/plants/spring/天竺葵/stage01.webp", "assets/plants/spring/天竺葵/stage02.webp", "assets/plants/spring/天竺葵/stage03.webp", "assets/plants/spring/天竺葵/stage04.webp", "assets/plants/spring/天竺葵/stage05.webp", "assets/plants/spring/天竺葵/stage06.webp", "assets/plants/spring/天竺葵/stage07.webp"], withered: "assets/plants/spring/天竺葵/withered.webp" },
  { id: "spring_白色马蹄莲", name: "白色马蹄莲", en: "White Calla Lily", season: "spring", type: "flower", days: 2, growMin: 195, desc: "佛焰苞洁白如马蹄，优雅高贵，象征忠贞", art: "assets/plants/spring/白色马蹄莲/stage04.webp", stages: ["assets/plants/spring/白色马蹄莲/stage01.webp", "assets/plants/spring/白色马蹄莲/stage02.webp", "assets/plants/spring/白色马蹄莲/stage03.webp", "assets/plants/spring/白色马蹄莲/stage04.webp"], withered: "assets/plants/spring/白色马蹄莲/withered.webp" },
  { id: "spring_蝴蝶兰", name: "蝴蝶兰", en: "Moth Orchid", season: "spring", type: "flower", days: 2, growMin: 150, desc: "花形似蝶翩然欲飞，被誉为兰中皇后", art: "assets/plants/spring/蝴蝶兰/stage04.webp", stages: ["assets/plants/spring/蝴蝶兰/stage01.webp", "assets/plants/spring/蝴蝶兰/stage02.webp", "assets/plants/spring/蝴蝶兰/stage03.webp", "assets/plants/spring/蝴蝶兰/stage04.webp"], withered: "assets/plants/spring/蝴蝶兰/withered.webp" },
  { id: "spring_桔梗", name: "桔梗", en: "Balloon Flower", season: "spring", type: "flower", days: 2, growMin: 165, desc: "钟形花朵似风铃，微风中轻轻摇曳", art: "assets/plants/spring/桔梗/stage04.webp", stages: ["assets/plants/spring/桔梗/stage01.webp", "assets/plants/spring/桔梗/stage02.webp", "assets/plants/spring/桔梗/stage03.webp", "assets/plants/spring/桔梗/stage04.webp"], withered: "assets/plants/spring/桔梗/withered.webp" },
  { id: "spring_白玫瑰", name: "白玫瑰", en: "White Rose", season: "spring", type: "flower", days: 2, growMin: 210, desc: "纯白玫瑰象征纯洁与天真，是最真挚的爱意", art: "assets/plants/spring/白玫瑰/stage04.webp", stages: ["assets/plants/spring/白玫瑰/stage01.webp", "assets/plants/spring/白玫瑰/stage02.webp", "assets/plants/spring/白玫瑰/stage03.webp", "assets/plants/spring/白玫瑰/stage04.webp"], withered: "assets/plants/spring/白玫瑰/withered.webp" },
  { id: "spring_鸢尾", name: "鸢尾", en: "Iris", season: "spring", type: "flower", days: 2, growMin: 180, desc: "蝶形蓝紫花如鸢鸟展翅，彩虹女神的化身", art: "assets/plants/spring/鸢尾/stage04.webp", stages: ["assets/plants/spring/鸢尾/stage01.webp", "assets/plants/spring/鸢尾/stage02.webp", "assets/plants/spring/鸢尾/stage03.webp", "assets/plants/spring/鸢尾/stage04.webp"], withered: "assets/plants/spring/鸢尾/withered.webp" },
  { id: "spring_仙客来", name: "仙客来", en: "Cyclamen", season: "spring", type: "flower", days: 2, growMin: 180, desc: "兔耳状花朵喜迎宾客，花语是优美与纯情", art: "assets/plants/spring/仙客来/stage07.webp", stages: ["assets/plants/spring/仙客来/stage01.webp", "assets/plants/spring/仙客来/stage02.webp", "assets/plants/spring/仙客来/stage03.webp", "assets/plants/spring/仙客来/stage04.webp", "assets/plants/spring/仙客来/stage05.webp", "assets/plants/spring/仙客来/stage06.webp", "assets/plants/spring/仙客来/stage07.webp"], withered: "assets/plants/spring/仙客来/withered.webp" },
  { id: "spring_风铃草", name: "风铃草", en: "Bellflower", season: "spring", type: "flower", days: 1, growMin: 120, desc: "钟状小白花如山谷风铃，象征幸福归来", art: "assets/plants/spring/风铃草/stage04.webp", stages: ["assets/plants/spring/风铃草/stage01.webp", "assets/plants/spring/风铃草/stage02.webp", "assets/plants/spring/风铃草/stage03.webp", "assets/plants/spring/风铃草/stage04.webp"], withered: "assets/plants/spring/风铃草/withered.webp" },
  { id: "spring_文心兰", name: "文心兰", en: "Dancing Lady Orchid", season: "spring", type: "flower", days: 2, growMin: 195, desc: "花瓣似跳舞的女孩，又名跳舞兰，活泼灵动", art: "assets/plants/spring/文心兰/stage04.webp", stages: ["assets/plants/spring/文心兰/stage01.webp", "assets/plants/spring/文心兰/stage02.webp", "assets/plants/spring/文心兰/stage03.webp", "assets/plants/spring/文心兰/stage04.webp"], withered: "assets/plants/spring/文心兰/withered.webp" },
  { id: "spring_风信子", name: "风信子", en: "Hyacinth", season: "spring", type: "flower", days: 2, growMin: 165, desc: "蓝紫色花穗密密匝匝，香气浓得化不开", art: "assets/plants/spring/风信子/stage04.webp", stages: ["assets/plants/spring/风信子/stage01.webp", "assets/plants/spring/风信子/stage02.webp", "assets/plants/spring/风信子/stage03.webp", "assets/plants/spring/风信子/stage04.webp"], withered: "assets/plants/spring/风信子/withered.webp" },
  { id: "spring_月季", name: "月季", en: "Chinese Rose", season: "spring", type: "flower", days: 2, growMin: 180, desc: "月季月月开花，粉瓣层叠，代表感动与爱的宣言", art: "assets/plants/spring/月季/stage04.webp", stages: ["assets/plants/spring/月季/stage01.webp", "assets/plants/spring/月季/stage02.webp", "assets/plants/spring/月季/stage03.webp", "assets/plants/spring/月季/stage04.webp"], withered: "assets/plants/spring/月季/withered.webp" },
  { id: "spring_芙蓉", name: "芙蓉", en: "Hibiscus", season: "spring", type: "flower", days: 2, growMin: 180, desc: "粉瓣黄蕊，晨开暮合，像一盏盏照水的小灯", art: "assets/plants/spring/芙蓉/stage04.webp", stages: ["assets/plants/spring/芙蓉/stage01.webp", "assets/plants/spring/芙蓉/stage02.webp", "assets/plants/spring/芙蓉/stage03.webp", "assets/plants/spring/芙蓉/stage04.webp"], withered: "assets/plants/spring/芙蓉/withered.webp" },
  { id: "spring_蒲公英", name: "蒲公英", en: "Dandelion", season: "spring", type: "flower", days: 1, growMin: 120, desc: "绒球一吹四散，随风播种自由飞翔", art: "assets/plants/spring/蒲公英/stage04.webp", stages: ["assets/plants/spring/蒲公英/stage01.webp", "assets/plants/spring/蒲公英/stage02.webp", "assets/plants/spring/蒲公英/stage03.webp", "assets/plants/spring/蒲公英/stage04.webp"], withered: "assets/plants/spring/蒲公英/withered.webp" },
  { id: "spring_马鞭草", name: "马鞭草", en: "Verbena", season: "spring", type: "flower", days: 2, growMin: 180, desc: "芳香草本，香气沁人心脾，提神醒脑", art: "assets/plants/spring/马鞭草/stage04.webp", stages: ["assets/plants/spring/马鞭草/stage01.webp", "assets/plants/spring/马鞭草/stage02.webp", "assets/plants/spring/马鞭草/stage03.webp", "assets/plants/spring/马鞭草/stage04.webp"], withered: "assets/plants/spring/马鞭草/withered.webp" },
  { id: "spring_山梅花", name: "山梅花", en: "Mock Orange", season: "spring", type: "flower", days: 2, growMin: 240, desc: "白色小花簇拥枝头，清香如梅，春意盈盈", art: "assets/plants/spring/山梅花/stage04.webp", stages: ["assets/plants/spring/山梅花/stage01.webp", "assets/plants/spring/山梅花/stage02.webp", "assets/plants/spring/山梅花/stage03.webp", "assets/plants/spring/山梅花/stage04.webp"], withered: "assets/plants/spring/山梅花/withered.webp" },
  { id: "spring_抹茶纸杯蛋糕", name: "抹茶纸杯蛋糕", en: "Matcha Cupcake", season: "spring", type: "flower", days: 2, growMin: 300, desc: "抹茶奶油配一层薄薄的糖霜，清苦里回甘", art: "assets/plants/spring/抹茶纸杯蛋糕/stage04.webp", stages: ["assets/plants/spring/抹茶纸杯蛋糕/stage01.webp", "assets/plants/spring/抹茶纸杯蛋糕/stage02.webp", "assets/plants/spring/抹茶纸杯蛋糕/stage03.webp", "assets/plants/spring/抹茶纸杯蛋糕/stage04.webp"], withered: "assets/plants/spring/抹茶纸杯蛋糕/withered.webp" },
  { id: "spring_鸡蛋花", name: "鸡蛋花", en: "Frangipani", season: "spring", type: "flower", days: 2, growMin: 240, desc: "花瓣外白内黄，像切开的水煮蛋，热带香气清甜", art: "assets/plants/spring/鸡蛋花/stage07.webp", stages: ["assets/plants/spring/鸡蛋花/stage01.webp", "assets/plants/spring/鸡蛋花/stage02.webp", "assets/plants/spring/鸡蛋花/stage03.webp", "assets/plants/spring/鸡蛋花/stage04.webp", "assets/plants/spring/鸡蛋花/stage05.webp", "assets/plants/spring/鸡蛋花/stage06.webp", "assets/plants/spring/鸡蛋花/stage07.webp"], withered: "assets/plants/spring/鸡蛋花/withered.webp" },
  { id: "spring_台湾扶桑", name: "台湾扶桑", en: "Taiwan Hibiscus", season: "spring", type: "flower", days: 2, growMin: 240, desc: "朝开暮落的朱槿花，温柔地开满整树", art: "assets/plants/spring/台湾扶桑/stage07.webp", stages: ["assets/plants/spring/台湾扶桑/stage01.webp", "assets/plants/spring/台湾扶桑/stage02.webp", "assets/plants/spring/台湾扶桑/stage03.webp", "assets/plants/spring/台湾扶桑/stage04.webp", "assets/plants/spring/台湾扶桑/stage05.webp", "assets/plants/spring/台湾扶桑/stage06.webp", "assets/plants/spring/台湾扶桑/stage07.webp"], withered: "assets/plants/spring/台湾扶桑/withered.webp" },
  { id: "spring_樱花", name: "樱花", en: "Cherry Blossom", season: "spring", type: "tree", days: 3, growMin: 435, desc: "三月樱花如云，风一过就落一场浅粉的雨", art: "assets/plants/spring/樱花/stage07.webp", stages: ["assets/plants/spring/樱花/stage01.webp", "assets/plants/spring/樱花/stage02.webp", "assets/plants/spring/樱花/stage03.webp", "assets/plants/spring/樱花/stage04.webp", "assets/plants/spring/樱花/stage05.webp", "assets/plants/spring/樱花/stage06.webp", "assets/plants/spring/樱花/stage07.webp"], withered: "assets/plants/spring/樱花/withered.webp" },
  { id: "spring_紫藤", name: "紫藤", en: "Wisteria", season: "spring", type: "tree", days: 3, growMin: 480, desc: "紫花瀑布垂挂，暮春时节如梦如幻", art: "assets/plants/spring/紫藤/stage07.webp", stages: ["assets/plants/spring/紫藤/stage01.webp", "assets/plants/spring/紫藤/stage02.webp", "assets/plants/spring/紫藤/stage03.webp", "assets/plants/spring/紫藤/stage04.webp", "assets/plants/spring/紫藤/stage05.webp", "assets/plants/spring/紫藤/stage06.webp", "assets/plants/spring/紫藤/stage07.webp"], withered: "assets/plants/spring/紫藤/withered.webp" },
  { id: "spring_竹子", name: "竹子", en: "Bamboo", season: "spring", type: "tree", days: 3, growMin: 360, desc: "君子之节，宁折不弯，四季青翠挺拔", art: "assets/plants/spring/竹子/stage07.webp", stages: ["assets/plants/spring/竹子/stage01.webp", "assets/plants/spring/竹子/stage02.webp", "assets/plants/spring/竹子/stage03.webp", "assets/plants/spring/竹子/stage04.webp", "assets/plants/spring/竹子/stage05.webp", "assets/plants/spring/竹子/stage06.webp", "assets/plants/spring/竹子/stage07.webp"], withered: "assets/plants/spring/竹子/withered.webp" },
  { id: "spring_粉橡树", name: "粉橡树", en: "Pink Oak Tree", season: "spring", type: "tree", days: 3, growMin: 450, desc: "春日橡树抽出粉嫩新叶，沉稳里透出一点俏", art: "assets/plants/spring/粉橡树/stage07.webp", stages: ["assets/plants/spring/粉橡树/stage01.webp", "assets/plants/spring/粉橡树/stage02.webp", "assets/plants/spring/粉橡树/stage03.webp", "assets/plants/spring/粉橡树/stage04.webp", "assets/plants/spring/粉橡树/stage05.webp", "assets/plants/spring/粉橡树/stage06.webp", "assets/plants/spring/粉橡树/stage07.webp"], withered: "assets/plants/spring/粉橡树/withered.webp" },
  { id: "spring_垂柳", name: "垂柳", en: "Weeping Willow", season: "spring", type: "tree", days: 3, growMin: 390, desc: "早春柳色如烟，朦胧嫩绿，诗意盎然", art: "assets/plants/spring/垂柳/stage07.webp", stages: ["assets/plants/spring/垂柳/stage01.webp", "assets/plants/spring/垂柳/stage02.webp", "assets/plants/spring/垂柳/stage03.webp", "assets/plants/spring/垂柳/stage04.webp", "assets/plants/spring/垂柳/stage05.webp", "assets/plants/spring/垂柳/stage06.webp", "assets/plants/spring/垂柳/stage07.webp"], withered: "assets/plants/spring/垂柳/withered.webp" },
  { id: "spring_情侣树", name: "情侣树", en: "Lover Tree", season: "spring", type: "tree", days: 3, growMin: 540, desc: "心形叶片满满，象征永恒的爱与约定", art: "assets/plants/spring/情侣树/stage04.webp", stages: ["assets/plants/spring/情侣树/stage01.webp", "assets/plants/spring/情侣树/stage02.webp", "assets/plants/spring/情侣树/stage03.webp", "assets/plants/spring/情侣树/stage04.webp"], withered: "assets/plants/spring/情侣树/withered.webp" },
  { id: "spring_蓝花楹", name: "蓝花楹", en: "Jacaranda", season: "spring", type: "tree", days: 3, growMin: 480, desc: "蓝紫色钟形花缀满枝头，花语是回忆与真挚", art: "assets/plants/spring/蓝花楹/stage07.webp", stages: ["assets/plants/spring/蓝花楹/stage01.webp", "assets/plants/spring/蓝花楹/stage02.webp", "assets/plants/spring/蓝花楹/stage03.webp", "assets/plants/spring/蓝花楹/stage04.webp", "assets/plants/spring/蓝花楹/stage05.webp", "assets/plants/spring/蓝花楹/stage06.webp", "assets/plants/spring/蓝花楹/stage07.webp"], withered: "assets/plants/spring/蓝花楹/withered.webp" },
  { id: "spring_杏花", name: "杏花", en: "Apricot Tree", season: "spring", type: "tree", days: 3, growMin: 420, desc: "早春先花后叶，粉白一片，沾衣欲湿杏花雨", art: "assets/plants/spring/杏花/stage07.webp", stages: ["assets/plants/spring/杏花/stage01.webp", "assets/plants/spring/杏花/stage02.webp", "assets/plants/spring/杏花/stage03.webp", "assets/plants/spring/杏花/stage04.webp", "assets/plants/spring/杏花/stage05.webp", "assets/plants/spring/杏花/stage06.webp", "assets/plants/spring/杏花/stage07.webp"], withered: "assets/plants/spring/杏花/withered.webp" },
  { id: "summer_球形仙人掌", name: "球形仙人掌", en: "Ball Cactus", season: "summer", type: "flower", days: 1, growMin: 120, desc: "沙漠绿球浑身尖刺，耐旱生命力顽强", art: "assets/plants/summer/球形仙人掌/stage04.webp", stages: ["assets/plants/summer/球形仙人掌/stage01.webp", "assets/plants/summer/球形仙人掌/stage02.webp", "assets/plants/summer/球形仙人掌/stage03.webp", "assets/plants/summer/球形仙人掌/stage04.webp"], withered: "assets/plants/summer/球形仙人掌/withered.webp" },
  { id: "summer_蘑菇", name: "蘑菇", en: "Mushroom", season: "summer", type: "flower", days: 2, growMin: 210, desc: "红伞白点的蘑菇，像森林里的小小红灯笼", art: "assets/plants/summer/蘑菇/stage04.webp", stages: ["assets/plants/summer/蘑菇/stage01.webp", "assets/plants/summer/蘑菇/stage02.webp", "assets/plants/summer/蘑菇/stage03.webp", "assets/plants/summer/蘑菇/stage04.webp"], withered: "assets/plants/summer/蘑菇/withered.webp" },
  { id: "summer_仙人掌", name: "仙人掌", en: "Cactus", season: "summer", type: "flower", days: 2, growMin: 135, desc: "沙漠巨人柱高耸挺拔，耐旱生命的象征", art: "assets/plants/summer/仙人掌/stage07.webp", stages: ["assets/plants/summer/仙人掌/stage01.webp", "assets/plants/summer/仙人掌/stage02.webp", "assets/plants/summer/仙人掌/stage03.webp", "assets/plants/summer/仙人掌/stage04.webp", "assets/plants/summer/仙人掌/stage05.webp", "assets/plants/summer/仙人掌/stage06.webp", "assets/plants/summer/仙人掌/stage07.webp"], withered: "assets/plants/summer/仙人掌/withered.webp" },
  { id: "summer_西瓜", name: "西瓜", en: "Watermelon", season: "summer", type: "flower", days: 1, growMin: 120, desc: "圆滚滚的西瓜躺在叶间，切开就是夏天的清甜", art: "assets/plants/summer/西瓜/stage04.webp", stages: ["assets/plants/summer/西瓜/stage01.webp", "assets/plants/summer/西瓜/stage02.webp", "assets/plants/summer/西瓜/stage03.webp", "assets/plants/summer/西瓜/stage04.webp"], withered: "assets/plants/summer/西瓜/withered.webp" },
  { id: "summer_向日葵", name: "向日葵", en: "Sunflower", season: "summer", type: "flower", days: 2, growMin: 195, desc: "花盘追着太阳转，是光明与希望的象征", art: "assets/plants/summer/向日葵/stage04.webp", stages: ["assets/plants/summer/向日葵/stage01.webp", "assets/plants/summer/向日葵/stage02.webp", "assets/plants/summer/向日葵/stage03.webp", "assets/plants/summer/向日葵/stage04.webp"], withered: "assets/plants/summer/向日葵/withered.webp" },
  { id: "summer_大王花", name: "大王花", en: "Rafflesia", season: "summer", type: "flower", days: 2, growMin: 180, desc: "世界最大的花，猩红花冠霸气，气味浓烈", art: "assets/plants/summer/大王花/stage04.webp", stages: ["assets/plants/summer/大王花/stage01.webp", "assets/plants/summer/大王花/stage02.webp", "assets/plants/summer/大王花/stage03.webp", "assets/plants/summer/大王花/stage04.webp"], withered: "assets/plants/summer/大王花/withered.webp" },
  { id: "summer_荷花", name: "荷花", en: "Lotus", season: "summer", type: "flower", days: 2, growMin: 180, desc: "出淤泥而不染，夏日水中君子", art: "assets/plants/summer/荷花/stage07.webp", stages: ["assets/plants/summer/荷花/stage01.webp", "assets/plants/summer/荷花/stage02.webp", "assets/plants/summer/荷花/stage03.webp", "assets/plants/summer/荷花/stage04.webp", "assets/plants/summer/荷花/stage05.webp", "assets/plants/summer/荷花/stage06.webp", "assets/plants/summer/荷花/stage07.webp"], withered: "assets/plants/summer/荷花/withered.webp" },
  { id: "summer_虞美人", name: "虞美人", en: "Corn Poppy", season: "summer", type: "flower", days: 2, growMin: 165, desc: "罂粟科娇艳红花，相传是虞姬碧血所化", art: "assets/plants/summer/虞美人/stage04.webp", stages: ["assets/plants/summer/虞美人/stage01.webp", "assets/plants/summer/虞美人/stage02.webp", "assets/plants/summer/虞美人/stage03.webp", "assets/plants/summer/虞美人/stage04.webp"], withered: "assets/plants/summer/虞美人/withered.webp" },
  { id: "summer_朱丽叶玫瑰", name: "朱丽叶玫瑰", en: "Juliet Rose", season: "summer", type: "flower", days: 3, growMin: 312, desc: "杏粉色重瓣层层包裹，像一场慢慢展开的告白", art: "assets/plants/summer/朱丽叶玫瑰/stage04.webp", stages: ["assets/plants/summer/朱丽叶玫瑰/stage01.webp", "assets/plants/summer/朱丽叶玫瑰/stage02.webp", "assets/plants/summer/朱丽叶玫瑰/stage03.webp", "assets/plants/summer/朱丽叶玫瑰/stage04.webp"], withered: "assets/plants/summer/朱丽叶玫瑰/withered.webp" },
  { id: "summer_昙花", name: "昙花", en: "Epiphyllum", season: "summer", type: "flower", days: 2, growMin: 210, desc: "月下美人，夜间短暂绽放，刹那即永恒", art: "assets/plants/summer/昙花/stage07.webp", stages: ["assets/plants/summer/昙花/stage01.webp", "assets/plants/summer/昙花/stage02.webp", "assets/plants/summer/昙花/stage03.webp", "assets/plants/summer/昙花/stage04.webp", "assets/plants/summer/昙花/stage05.webp", "assets/plants/summer/昙花/stage06.webp", "assets/plants/summer/昙花/stage07.webp"], withered: "assets/plants/summer/昙花/withered.webp" },
  { id: "summer_金鱼草", name: "金鱼草", en: "Snapdragon", season: "summer", type: "flower", days: 2, growMin: 180, desc: "粉紫色花穗挺立，像一串停在茎上的小金鱼", art: "assets/plants/summer/金鱼草/stage04.webp", stages: ["assets/plants/summer/金鱼草/stage01.webp", "assets/plants/summer/金鱼草/stage02.webp", "assets/plants/summer/金鱼草/stage03.webp", "assets/plants/summer/金鱼草/stage04.webp"], withered: "assets/plants/summer/金鱼草/withered.webp" },
  { id: "summer_大丽花", name: "大丽花", en: "Dahlia", season: "summer", type: "flower", days: 2, growMin: 240, desc: "花型繁复花瓣层叠，雍容华贵", art: "assets/plants/summer/大丽花/stage04.webp", stages: ["assets/plants/summer/大丽花/stage01.webp", "assets/plants/summer/大丽花/stage02.webp", "assets/plants/summer/大丽花/stage03.webp", "assets/plants/summer/大丽花/stage04.webp"], withered: "assets/plants/summer/大丽花/withered.webp" },
  { id: "summer_天堂鸟", name: "天堂鸟", en: "Bird of Paradise", season: "summer", type: "flower", days: 2, growMin: 240, desc: "橙蓝相间的花冠像振翅的极乐鸟，热烈又自由", art: "assets/plants/summer/天堂鸟/stage04.webp", stages: ["assets/plants/summer/天堂鸟/stage01.webp", "assets/plants/summer/天堂鸟/stage02.webp", "assets/plants/summer/天堂鸟/stage03.webp", "assets/plants/summer/天堂鸟/stage04.webp"], withered: "assets/plants/summer/天堂鸟/withered.webp" },
  { id: "summer_杜鹃花", name: "杜鹃花", en: "Azalea", season: "summer", type: "flower", days: 2, growMin: 150, desc: "粉白花朵密密簇拥，开起来热热闹闹", art: "assets/plants/summer/杜鹃花/stage07.webp", stages: ["assets/plants/summer/杜鹃花/stage01.webp", "assets/plants/summer/杜鹃花/stage02.webp", "assets/plants/summer/杜鹃花/stage03.webp", "assets/plants/summer/杜鹃花/stage04.webp", "assets/plants/summer/杜鹃花/stage05.webp", "assets/plants/summer/杜鹃花/stage06.webp", "assets/plants/summer/杜鹃花/stage07.webp"], withered: "assets/plants/summer/杜鹃花/withered.webp" },
  { id: "summer_捕蝇草", name: "捕蝇草", en: "Venus Flytrap", season: "summer", type: "flower", days: 2, growMin: 210, desc: "食肉植物，叶片如捕兽夹，专诱捕小虫", art: "assets/plants/summer/捕蝇草/stage04.webp", stages: ["assets/plants/summer/捕蝇草/stage01.webp", "assets/plants/summer/捕蝇草/stage02.webp", "assets/plants/summer/捕蝇草/stage03.webp", "assets/plants/summer/捕蝇草/stage04.webp"], withered: "assets/plants/summer/捕蝇草/withered.webp" },
  { id: "summer_焰花", name: "焰花", en: "Flame Flower", season: "summer", type: "flower", days: 2, growMin: 270, desc: "花如烈焰燃烧，热情奔放", art: "assets/plants/summer/焰花/stage07.webp", stages: ["assets/plants/summer/焰花/stage01.webp", "assets/plants/summer/焰花/stage02.webp", "assets/plants/summer/焰花/stage03.webp", "assets/plants/summer/焰花/stage04.webp", "assets/plants/summer/焰花/stage05.webp", "assets/plants/summer/焰花/stage06.webp", "assets/plants/summer/焰花/stage07.webp"], withered: "assets/plants/summer/焰花/withered.webp" },
  { id: "summer_大花葱", name: "大花葱", en: "Allium", season: "summer", type: "flower", days: 2, growMin: 180, desc: "紫色花球高擎如星，是夏日花境里的点睛之笔", art: "assets/plants/summer/大花葱/stage04.webp", stages: ["assets/plants/summer/大花葱/stage01.webp", "assets/plants/summer/大花葱/stage02.webp", "assets/plants/summer/大花葱/stage03.webp", "assets/plants/summer/大花葱/stage04.webp"], withered: "assets/plants/summer/大花葱/withered.webp" },
  { id: "summer_巧克力碎纸杯蛋糕", name: "巧克力碎纸杯蛋糕", en: "Choco Chip Cupcake", season: "summer", type: "flower", days: 2, growMin: 300, desc: "可可碎铺满奶油，浓郁里带一点脆", art: "assets/plants/summer/巧克力碎纸杯蛋糕/stage04.webp", stages: ["assets/plants/summer/巧克力碎纸杯蛋糕/stage01.webp", "assets/plants/summer/巧克力碎纸杯蛋糕/stage02.webp", "assets/plants/summer/巧克力碎纸杯蛋糕/stage03.webp", "assets/plants/summer/巧克力碎纸杯蛋糕/stage04.webp"], withered: "assets/plants/summer/巧克力碎纸杯蛋糕/withered.webp" },
  { id: "summer_柠檬纸杯蛋糕", name: "柠檬纸杯蛋糕", en: "Lemon Cupcake", season: "summer", type: "flower", days: 2, growMin: 300, desc: "柠檬奶油清爽酸甜，像午后的一束阳光", art: "assets/plants/summer/柠檬纸杯蛋糕/stage04.webp", stages: ["assets/plants/summer/柠檬纸杯蛋糕/stage01.webp", "assets/plants/summer/柠檬纸杯蛋糕/stage02.webp", "assets/plants/summer/柠檬纸杯蛋糕/stage03.webp", "assets/plants/summer/柠檬纸杯蛋糕/stage04.webp"], withered: "assets/plants/summer/柠檬纸杯蛋糕/withered.webp" },
  { id: "summer_辣椒", name: "辣椒", en: "Chili Pepper", season: "summer", type: "flower", days: 2, growMin: 300, desc: "红辣椒挂满枝头，热烈又泼辣的小灌木", art: "assets/plants/summer/辣椒/stage04.webp", stages: ["assets/plants/summer/辣椒/stage01.webp", "assets/plants/summer/辣椒/stage02.webp", "assets/plants/summer/辣椒/stage03.webp", "assets/plants/summer/辣椒/stage04.webp"], withered: "assets/plants/summer/辣椒/withered.webp" },
  { id: "summer_椰子树", name: "椰子树", en: "Coconut Tree", season: "summer", type: "tree", days: 3, growMin: 510, desc: "羽状大叶在风里翻涌，树荫下挂一张吊床，就是海滨的夏天", art: "assets/plants/summer/椰子树/stage07.webp", stages: ["assets/plants/summer/椰子树/stage01.webp", "assets/plants/summer/椰子树/stage02.webp", "assets/plants/summer/椰子树/stage03.webp", "assets/plants/summer/椰子树/stage04.webp", "assets/plants/summer/椰子树/stage05.webp", "assets/plants/summer/椰子树/stage06.webp", "assets/plants/summer/椰子树/stage07.webp"], withered: "assets/plants/summer/椰子树/withered.webp" },
  { id: "summer_香蕉树", name: "香蕉树", en: "Banana Tree", season: "summer", type: "tree", days: 3, growMin: 420, desc: "大叶舒展，成串香蕉垂挂，热带水果代表", art: "assets/plants/summer/香蕉树/stage07.webp", stages: ["assets/plants/summer/香蕉树/stage01.webp", "assets/plants/summer/香蕉树/stage02.webp", "assets/plants/summer/香蕉树/stage03.webp", "assets/plants/summer/香蕉树/stage04.webp", "assets/plants/summer/香蕉树/stage05.webp", "assets/plants/summer/香蕉树/stage06.webp", "assets/plants/summer/香蕉树/stage07.webp"], withered: "assets/plants/summer/香蕉树/withered.webp" },
  { id: "summer_橡树", name: "橡树", en: "Oak Tree", season: "summer", type: "tree", days: 3, growMin: 450, desc: "夏日橡树枝繁叶茂，撑起一片浓荫", art: "assets/plants/summer/橡树/stage07.webp", stages: ["assets/plants/summer/橡树/stage01.webp", "assets/plants/summer/橡树/stage02.webp", "assets/plants/summer/橡树/stage03.webp", "assets/plants/summer/橡树/stage04.webp", "assets/plants/summer/橡树/stage05.webp", "assets/plants/summer/橡树/stage06.webp", "assets/plants/summer/橡树/stage07.webp"], withered: "assets/plants/summer/橡树/withered.webp" },
  { id: "summer_星光树", name: "星光树", en: "Starlight Tree", season: "summer", type: "tree", days: 4, growMin: 600, desc: "花开如烟花绽放，绚烂夺目", art: "assets/plants/summer/星光树/stage07.webp", stages: ["assets/plants/summer/星光树/stage01.webp", "assets/plants/summer/星光树/stage02.webp", "assets/plants/summer/星光树/stage03.webp", "assets/plants/summer/星光树/stage04.webp", "assets/plants/summer/星光树/stage05.webp", "assets/plants/summer/星光树/stage06.webp", "assets/plants/summer/星光树/stage07.webp"], withered: "assets/plants/summer/星光树/withered.webp" },
  { id: "summer_菠萝树屋", name: "菠萝树屋", en: "Pineapple Tree House", season: "summer", type: "tree", days: 3, growMin: 510, desc: "凤梨屋顶长满绿叶，热带小屋里住着夏天", art: "assets/plants/summer/菠萝树屋/stage07.webp", stages: ["assets/plants/summer/菠萝树屋/stage01.webp", "assets/plants/summer/菠萝树屋/stage02.webp", "assets/plants/summer/菠萝树屋/stage03.webp", "assets/plants/summer/菠萝树屋/stage04.webp", "assets/plants/summer/菠萝树屋/stage05.webp", "assets/plants/summer/菠萝树屋/stage06.webp", "assets/plants/summer/菠萝树屋/stage07.webp"], withered: "assets/plants/summer/菠萝树屋/withered.webp" },
  { id: "summer_西瓜树屋", name: "西瓜树屋", en: "Watermelon Tree House", season: "summer", type: "tree", days: 3, growMin: 510, desc: "西瓜皮搭成的小屋，红瓤门前藏着夏日清凉", art: "assets/plants/summer/西瓜树屋/stage07.webp", stages: ["assets/plants/summer/西瓜树屋/stage01.webp", "assets/plants/summer/西瓜树屋/stage02.webp", "assets/plants/summer/西瓜树屋/stage03.webp", "assets/plants/summer/西瓜树屋/stage04.webp", "assets/plants/summer/西瓜树屋/stage05.webp", "assets/plants/summer/西瓜树屋/stage06.webp", "assets/plants/summer/西瓜树屋/stage07.webp"], withered: "assets/plants/summer/西瓜树屋/withered.webp" },
  { id: "autumn_南瓜", name: "南瓜", en: "Pumpkin", season: "autumn", type: "flower", days: 2, growMin: 210, desc: "万圣节南瓜灯，橙黄圆滚滚，鬼节氛围满满", art: "assets/plants/autumn/南瓜/stage04.webp", stages: ["assets/plants/autumn/南瓜/stage01.webp", "assets/plants/autumn/南瓜/stage02.webp", "assets/plants/autumn/南瓜/stage03.webp", "assets/plants/autumn/南瓜/stage04.webp"], withered: "assets/plants/autumn/南瓜/withered.webp" },
  { id: "autumn_稻穗", name: "稻穗", en: "Rice", season: "autumn", type: "flower", days: 2, growMin: 135, desc: "金秋稻浪翻滚，稻米飘香丰收时节", art: "assets/plants/autumn/稻穗/stage04.webp", stages: ["assets/plants/autumn/稻穗/stage01.webp", "assets/plants/autumn/稻穗/stage02.webp", "assets/plants/autumn/稻穗/stage03.webp", "assets/plants/autumn/稻穗/stage04.webp"], withered: "assets/plants/autumn/稻穗/withered.webp" },
  { id: "autumn_金盏花", name: "金盏花", en: "Marigold", season: "autumn", type: "flower", days: 2, growMin: 135, desc: "橙黄花盘迎着太阳，热烈又明朗", art: "assets/plants/autumn/金盏花/stage07.webp", stages: ["assets/plants/autumn/金盏花/stage01.webp", "assets/plants/autumn/金盏花/stage02.webp", "assets/plants/autumn/金盏花/stage03.webp", "assets/plants/autumn/金盏花/stage04.webp", "assets/plants/autumn/金盏花/stage05.webp", "assets/plants/autumn/金盏花/stage06.webp", "assets/plants/autumn/金盏花/stage07.webp"], withered: "assets/plants/autumn/金盏花/withered.webp" },
  { id: "autumn_长寿花", name: "长寿花", en: "Flaming Katy", season: "autumn", type: "flower", days: 2, growMin: 150, desc: "秋冬开花花期绵长，寓意健康长寿", art: "assets/plants/autumn/长寿花/stage04.webp", stages: ["assets/plants/autumn/长寿花/stage01.webp", "assets/plants/autumn/长寿花/stage02.webp", "assets/plants/autumn/长寿花/stage03.webp", "assets/plants/autumn/长寿花/stage04.webp"], withered: "assets/plants/autumn/长寿花/withered.webp" },
  { id: "autumn_菊花", name: "菊花", en: "Incurved Chrysanthemum", season: "autumn", type: "flower", days: 2, growMin: 210, desc: "秋霜下傲然开放，花中隐逸君子", art: "assets/plants/autumn/菊花/stage04.webp", stages: ["assets/plants/autumn/菊花/stage01.webp", "assets/plants/autumn/菊花/stage02.webp", "assets/plants/autumn/菊花/stage03.webp", "assets/plants/autumn/菊花/stage04.webp"], withered: "assets/plants/autumn/菊花/withered.webp" },
  { id: "autumn_芦苇", name: "芦苇", en: "Reed", season: "autumn", type: "flower", days: 2, growMin: 150, desc: "芦花白穗在风里摇，秋水边站成一片诗意", art: "assets/plants/autumn/芦苇/stage04.webp", stages: ["assets/plants/autumn/芦苇/stage01.webp", "assets/plants/autumn/芦苇/stage02.webp", "assets/plants/autumn/芦苇/stage03.webp", "assets/plants/autumn/芦苇/stage04.webp"], withered: "assets/plants/autumn/芦苇/withered.webp" },
  { id: "autumn_柑橘马卡龙", name: "柑橘马卡龙", en: "Citrus Macaron", season: "autumn", type: "flower", days: 2, growMin: 300, desc: "橙香奶油夹心，明亮酸甜的秋日小点", art: "assets/plants/autumn/柑橘马卡龙/stage04.webp", stages: ["assets/plants/autumn/柑橘马卡龙/stage01.webp", "assets/plants/autumn/柑橘马卡龙/stage02.webp", "assets/plants/autumn/柑橘马卡龙/stage03.webp", "assets/plants/autumn/柑橘马卡龙/stage04.webp"], withered: "assets/plants/autumn/柑橘马卡龙/withered.webp" },
  { id: "autumn_麝香葡萄马卡龙", name: "麝香葡萄马卡龙", en: "Muscat Macaron", season: "autumn", type: "flower", days: 2, growMin: 300, desc: "青提奶油夹心，清甜脆爽的绿色小点", art: "assets/plants/autumn/麝香葡萄马卡龙/stage04.webp", stages: ["assets/plants/autumn/麝香葡萄马卡龙/stage01.webp", "assets/plants/autumn/麝香葡萄马卡龙/stage02.webp", "assets/plants/autumn/麝香葡萄马卡龙/stage03.webp", "assets/plants/autumn/麝香葡萄马卡龙/stage04.webp"], withered: "assets/plants/autumn/麝香葡萄马卡龙/withered.webp" },
  { id: "autumn_咖啡马卡龙", name: "咖啡马卡龙", en: "Coffee Macaron", season: "autumn", type: "flower", days: 2, growMin: 300, desc: "咖啡奶油夹心，微苦回甘，像专注后的清醒", art: "assets/plants/autumn/咖啡马卡龙/stage04.webp", stages: ["assets/plants/autumn/咖啡马卡龙/stage01.webp", "assets/plants/autumn/咖啡马卡龙/stage02.webp", "assets/plants/autumn/咖啡马卡龙/stage03.webp", "assets/plants/autumn/咖啡马卡龙/stage04.webp"], withered: "assets/plants/autumn/咖啡马卡龙/withered.webp" },
  { id: "autumn_蓝莓马卡龙", name: "蓝莓马卡龙", en: "Blueberry Macaron", season: "autumn", type: "flower", days: 2, growMin: 300, desc: "蓝莓奶油夹心，酸甜里藏着森林的蓝", art: "assets/plants/autumn/蓝莓马卡龙/stage04.webp", stages: ["assets/plants/autumn/蓝莓马卡龙/stage01.webp", "assets/plants/autumn/蓝莓马卡龙/stage02.webp", "assets/plants/autumn/蓝莓马卡龙/stage03.webp", "assets/plants/autumn/蓝莓马卡龙/stage04.webp"], withered: "assets/plants/autumn/蓝莓马卡龙/withered.webp" },
  { id: "autumn_蓝莓纸杯蛋糕", name: "蓝莓纸杯蛋糕", en: "Blueberry Cupcake", season: "autumn", type: "flower", days: 2, growMin: 300, desc: "蓝莓奶油顶着小花，酸甜清爽的一杯", art: "assets/plants/autumn/蓝莓纸杯蛋糕/stage04.webp", stages: ["assets/plants/autumn/蓝莓纸杯蛋糕/stage01.webp", "assets/plants/autumn/蓝莓纸杯蛋糕/stage02.webp", "assets/plants/autumn/蓝莓纸杯蛋糕/stage03.webp", "assets/plants/autumn/蓝莓纸杯蛋糕/stage04.webp"], withered: "assets/plants/autumn/蓝莓纸杯蛋糕/withered.webp" },
  { id: "autumn_波点秋海棠", name: "波点秋海棠", en: "Polka Dot Begonia", season: "autumn", type: "flower", days: 2, growMin: 240, desc: "叶面洒满银白斑点，像被星光轻轻点过", art: "assets/plants/autumn/波点秋海棠/stage04.webp", stages: ["assets/plants/autumn/波点秋海棠/stage01.webp", "assets/plants/autumn/波点秋海棠/stage02.webp", "assets/plants/autumn/波点秋海棠/stage03.webp", "assets/plants/autumn/波点秋海棠/stage04.webp"], withered: "assets/plants/autumn/波点秋海棠/withered.webp" },
  { id: "autumn_稻草人", name: "稻草人", en: "Scarecrow", season: "autumn", type: "tree", days: 3, growMin: 510, desc: "稻草人站在田间，守护丰收", art: "assets/plants/autumn/稻草人/stage07.webp", stages: ["assets/plants/autumn/稻草人/stage01.webp", "assets/plants/autumn/稻草人/stage02.webp", "assets/plants/autumn/稻草人/stage03.webp", "assets/plants/autumn/稻草人/stage04.webp", "assets/plants/autumn/稻草人/stage05.webp", "assets/plants/autumn/稻草人/stage06.webp", "assets/plants/autumn/稻草人/stage07.webp"], withered: "assets/plants/autumn/稻草人/withered.webp" },
  { id: "autumn_银杏", name: "银杏", en: "Ginkgo", season: "autumn", type: "tree", days: 4, growMin: 660, desc: "扇形叶金黄落一地，是植物活化石", art: "assets/plants/autumn/银杏/stage07.webp", stages: ["assets/plants/autumn/银杏/stage01.webp", "assets/plants/autumn/银杏/stage02.webp", "assets/plants/autumn/银杏/stage03.webp", "assets/plants/autumn/银杏/stage04.webp", "assets/plants/autumn/银杏/stage05.webp", "assets/plants/autumn/银杏/stage06.webp", "assets/plants/autumn/银杏/stage07.webp"], withered: "assets/plants/autumn/银杏/withered.webp" },
  { id: "autumn_枫树", name: "枫树", en: "Maple Tree", season: "autumn", type: "tree", days: 4, growMin: 600, desc: "秋日红叶似火，层林尽染", art: "assets/plants/autumn/枫树/stage07.webp", stages: ["assets/plants/autumn/枫树/stage01.webp", "assets/plants/autumn/枫树/stage02.webp", "assets/plants/autumn/枫树/stage03.webp", "assets/plants/autumn/枫树/stage04.webp", "assets/plants/autumn/枫树/stage05.webp", "assets/plants/autumn/枫树/stage06.webp", "assets/plants/autumn/枫树/stage07.webp"], withered: "assets/plants/autumn/枫树/withered.webp" },
  { id: "autumn_猴面包树", name: "猴面包树", en: "Baobab", season: "autumn", type: "tree", days: 3, growMin: 480, desc: "果实烤后味如面包，热带食粮树", art: "assets/plants/autumn/猴面包树/stage07.webp", stages: ["assets/plants/autumn/猴面包树/stage01.webp", "assets/plants/autumn/猴面包树/stage02.webp", "assets/plants/autumn/猴面包树/stage03.webp", "assets/plants/autumn/猴面包树/stage04.webp", "assets/plants/autumn/猴面包树/stage05.webp", "assets/plants/autumn/猴面包树/stage06.webp", "assets/plants/autumn/猴面包树/stage07.webp"], withered: "assets/plants/autumn/猴面包树/withered.webp" },
  { id: "autumn_苹果树", name: "苹果树", en: "Apple Tree", season: "autumn", type: "tree", days: 3, growMin: 420, desc: "枝头红苹果累累，平安之果", art: "assets/plants/autumn/苹果树/stage07.webp", stages: ["assets/plants/autumn/苹果树/stage01.webp", "assets/plants/autumn/苹果树/stage02.webp", "assets/plants/autumn/苹果树/stage03.webp", "assets/plants/autumn/苹果树/stage04.webp", "assets/plants/autumn/苹果树/stage05.webp", "assets/plants/autumn/苹果树/stage06.webp", "assets/plants/autumn/苹果树/stage07.webp"], withered: "assets/plants/autumn/苹果树/withered.webp" },
  { id: "autumn_月亮树", name: "月亮树", en: "Moon Tree", season: "autumn", type: "tree", days: 4, growMin: 600, desc: "夜色里结出弯弯的月亮，枝头悬着一整片安静", art: "assets/plants/autumn/月亮树/stage07.webp", stages: ["assets/plants/autumn/月亮树/stage01.webp", "assets/plants/autumn/月亮树/stage02.webp", "assets/plants/autumn/月亮树/stage03.webp", "assets/plants/autumn/月亮树/stage04.webp", "assets/plants/autumn/月亮树/stage05.webp", "assets/plants/autumn/月亮树/stage06.webp", "assets/plants/autumn/月亮树/stage07.webp"], withered: "assets/plants/autumn/月亮树/withered.webp" },
  { id: "autumn_黄橡树", name: "黄橡树", en: "Yellow Oak Tree", season: "autumn", type: "tree", days: 3, growMin: 450, desc: "秋日橡树叶片转金，橡果落满林间", art: "assets/plants/autumn/黄橡树/stage07.webp", stages: ["assets/plants/autumn/黄橡树/stage01.webp", "assets/plants/autumn/黄橡树/stage02.webp", "assets/plants/autumn/黄橡树/stage03.webp", "assets/plants/autumn/黄橡树/stage04.webp", "assets/plants/autumn/黄橡树/stage05.webp", "assets/plants/autumn/黄橡树/stage06.webp", "assets/plants/autumn/黄橡树/stage07.webp"], withered: "assets/plants/autumn/黄橡树/withered.webp" },
  { id: "autumn_梨树屋", name: "梨树屋", en: "Pear Tree House", season: "autumn", type: "tree", days: 3, growMin: 510, desc: "树干里长出小房子，是精灵的居所", art: "assets/plants/autumn/梨树屋/stage07.webp", stages: ["assets/plants/autumn/梨树屋/stage01.webp", "assets/plants/autumn/梨树屋/stage02.webp", "assets/plants/autumn/梨树屋/stage03.webp", "assets/plants/autumn/梨树屋/stage04.webp", "assets/plants/autumn/梨树屋/stage05.webp", "assets/plants/autumn/梨树屋/stage06.webp", "assets/plants/autumn/梨树屋/stage07.webp"], withered: "assets/plants/autumn/梨树屋/withered.webp" },
  { id: "autumn_桂花", name: "桂花", en: "Osmanthus", season: "autumn", type: "tree", days: 3, growMin: 510, desc: "中秋前后桂香飘十里，金粟飘香", art: "assets/plants/autumn/桂花/stage07.webp", stages: ["assets/plants/autumn/桂花/stage01.webp", "assets/plants/autumn/桂花/stage02.webp", "assets/plants/autumn/桂花/stage03.webp", "assets/plants/autumn/桂花/stage04.webp", "assets/plants/autumn/桂花/stage05.webp", "assets/plants/autumn/桂花/stage06.webp", "assets/plants/autumn/桂花/stage07.webp"], withered: "assets/plants/autumn/桂花/withered.webp" },
  { id: "autumn_黄花风铃木", name: "黄花风铃木", en: "Golden Trumpet Tree", season: "autumn", type: "tree", days: 4, growMin: 600, desc: "春日满树黄花如风铃，入秋叶色转黄", art: "assets/plants/autumn/黄花风铃木/stage07.webp", stages: ["assets/plants/autumn/黄花风铃木/stage01.webp", "assets/plants/autumn/黄花风铃木/stage02.webp", "assets/plants/autumn/黄花风铃木/stage03.webp", "assets/plants/autumn/黄花风铃木/stage04.webp", "assets/plants/autumn/黄花风铃木/stage05.webp", "assets/plants/autumn/黄花风铃木/stage06.webp", "assets/plants/autumn/黄花风铃木/stage07.webp"], withered: "assets/plants/autumn/黄花风铃木/withered.webp" },
  { id: "autumn_白桦", name: "白桦", en: "White Birch", season: "autumn", type: "tree", days: 3, growMin: 495, desc: "白桦树皮洁白，秋日叶色金黄斑驳", art: "assets/plants/autumn/白桦/stage07.webp", stages: ["assets/plants/autumn/白桦/stage01.webp", "assets/plants/autumn/白桦/stage02.webp", "assets/plants/autumn/白桦/stage03.webp", "assets/plants/autumn/白桦/stage04.webp", "assets/plants/autumn/白桦/stage05.webp", "assets/plants/autumn/白桦/stage06.webp", "assets/plants/autumn/白桦/stage07.webp"], withered: "assets/plants/autumn/白桦/withered.webp" },
  { id: "autumn_落羽杉", name: "落羽杉", en: "Bald Cypress", season: "autumn", type: "tree", days: 4, growMin: 570, desc: "羽毛状叶片入秋转成锈红，水畔挺拔如塔，落叶铺满涟漪", art: "assets/plants/autumn/落羽杉/stage07.webp", stages: ["assets/plants/autumn/落羽杉/stage01.webp", "assets/plants/autumn/落羽杉/stage02.webp", "assets/plants/autumn/落羽杉/stage03.webp", "assets/plants/autumn/落羽杉/stage04.webp", "assets/plants/autumn/落羽杉/stage05.webp", "assets/plants/autumn/落羽杉/stage06.webp", "assets/plants/autumn/落羽杉/stage07.webp"], withered: "assets/plants/autumn/落羽杉/withered.webp" },
  { id: "winter_灌木丛", name: "灌木丛", en: "Bush", season: "winter", type: "flower", days: 1, growMin: 120, desc: "低矮密实的枝叶，是花园里最安静的底色", art: "assets/plants/winter/灌木丛/stage04.webp", stages: ["assets/plants/winter/灌木丛/stage01.webp", "assets/plants/winter/灌木丛/stage02.webp", "assets/plants/winter/灌木丛/stage03.webp", "assets/plants/winter/灌木丛/stage04.webp"], withered: "assets/plants/winter/灌木丛/withered.webp" },
  { id: "winter_繁茂草", name: "繁茂草", en: "Flourishing Grass", season: "winter", type: "flower", days: 1, growMin: 75, desc: "野火烧不尽，春风吹又生", art: "assets/plants/winter/繁茂草/stage04.webp", stages: ["assets/plants/winter/繁茂草/stage01.webp", "assets/plants/winter/繁茂草/stage02.webp", "assets/plants/winter/繁茂草/stage03.webp", "assets/plants/winter/繁茂草/stage04.webp"], withered: "assets/plants/winter/繁茂草/withered.webp" },
  { id: "winter_猫尾柳", name: "猫尾柳", en: "Pussy Willow", season: "winter", type: "flower", days: 2, growMin: 210, desc: "毛茸茸的花穗翘成猫尾，风一吹就轻轻摇", art: "assets/plants/winter/猫尾柳/stage04.webp", stages: ["assets/plants/winter/猫尾柳/stage01.webp", "assets/plants/winter/猫尾柳/stage02.webp", "assets/plants/winter/猫尾柳/stage03.webp", "assets/plants/winter/猫尾柳/stage04.webp"], withered: "assets/plants/winter/猫尾柳/withered.webp" },
  { id: "winter_熊掌多肉", name: "熊掌多肉", en: "Bear Paw Succulent", season: "winter", type: "flower", days: 2, growMin: 135, desc: "肥厚叶片饱满多汁，萌系盆栽代表", art: "assets/plants/winter/熊掌多肉/stage04.webp", stages: ["assets/plants/winter/熊掌多肉/stage01.webp", "assets/plants/winter/熊掌多肉/stage02.webp", "assets/plants/winter/熊掌多肉/stage03.webp", "assets/plants/winter/熊掌多肉/stage04.webp"], withered: "assets/plants/winter/熊掌多肉/withered.webp" },
  { id: "winter_水仙", name: "水仙", en: "Narcissus", season: "winter", type: "flower", days: 2, growMin: 150, desc: "凌波仙子亭亭玉立，新春清供佳品", art: "assets/plants/winter/水仙/stage07.webp", stages: ["assets/plants/winter/水仙/stage01.webp", "assets/plants/winter/水仙/stage02.webp", "assets/plants/winter/水仙/stage03.webp", "assets/plants/winter/水仙/stage04.webp", "assets/plants/winter/水仙/stage05.webp", "assets/plants/winter/水仙/stage06.webp", "assets/plants/winter/水仙/stage07.webp"], withered: "assets/plants/winter/水仙/withered.webp" },
  { id: "winter_龟背竹", name: "龟背竹", en: "Monstera", season: "winter", type: "flower", days: 2, growMin: 180, desc: "叶片开裂如龟背，热带观叶植物", art: "assets/plants/winter/龟背竹/stage04.webp", stages: ["assets/plants/winter/龟背竹/stage01.webp", "assets/plants/winter/龟背竹/stage02.webp", "assets/plants/winter/龟背竹/stage03.webp", "assets/plants/winter/龟背竹/stage04.webp"], withered: "assets/plants/winter/龟背竹/withered.webp" },
  { id: "winter_槲寄生花环", name: "槲寄生花环", en: "Mistletoe Wreath", season: "winter", type: "flower", days: 2, growMin: 210, desc: "常青枝叶编成花环，挂上门楣就是圣诞", art: "assets/plants/winter/槲寄生花环/stage07.webp", stages: ["assets/plants/winter/槲寄生花环/stage01.webp", "assets/plants/winter/槲寄生花环/stage02.webp", "assets/plants/winter/槲寄生花环/stage03.webp", "assets/plants/winter/槲寄生花环/stage04.webp", "assets/plants/winter/槲寄生花环/stage05.webp", "assets/plants/winter/槲寄生花环/stage06.webp", "assets/plants/winter/槲寄生花环/stage07.webp"], withered: "assets/plants/winter/槲寄生花环/withered.webp" },
  { id: "winter_雪滴花", name: "雪滴花", en: "Snowdrop", season: "winter", type: "flower", days: 2, growMin: 180, desc: "白雪般的小花垂首开放，是冬末第一声春讯", art: "assets/plants/winter/雪滴花/stage04.webp", stages: ["assets/plants/winter/雪滴花/stage01.webp", "assets/plants/winter/雪滴花/stage02.webp", "assets/plants/winter/雪滴花/stage03.webp", "assets/plants/winter/雪滴花/stage04.webp"], withered: "assets/plants/winter/雪滴花/withered.webp" },
  { id: "winter_冰晶雪花草", name: "冰晶雪花草", en: "Ice Crystal Snow Grass", season: "winter", type: "flower", days: 2, growMin: 300, desc: "冰棱凝结成花，晶莹剔透", art: "assets/plants/winter/冰晶雪花草/stage07.webp", stages: ["assets/plants/winter/冰晶雪花草/stage01.webp", "assets/plants/winter/冰晶雪花草/stage02.webp", "assets/plants/winter/冰晶雪花草/stage03.webp", "assets/plants/winter/冰晶雪花草/stage04.webp", "assets/plants/winter/冰晶雪花草/stage05.webp", "assets/plants/winter/冰晶雪花草/stage06.webp", "assets/plants/winter/冰晶雪花草/stage07.webp"], withered: "assets/plants/winter/冰晶雪花草/withered.webp" },
  { id: "winter_杜松", name: "杜松", en: "Juniper", season: "winter", type: "flower", days: 1, growMin: 120, desc: "常绿针叶灌木，结出蓝紫色小浆果", art: "assets/plants/winter/杜松/stage04.webp", stages: ["assets/plants/winter/杜松/stage01.webp", "assets/plants/winter/杜松/stage02.webp", "assets/plants/winter/杜松/stage03.webp", "assets/plants/winter/杜松/stage04.webp"], withered: "assets/plants/winter/杜松/withered.webp" },
  { id: "winter_草莓马卡龙", name: "草莓马卡龙", en: "Strawberry Macaron", season: "winter", type: "flower", days: 2, growMin: 300, desc: "草莓奶油夹心，粉嫩得像一小口春天", art: "assets/plants/winter/草莓马卡龙/stage04.webp", stages: ["assets/plants/winter/草莓马卡龙/stage01.webp", "assets/plants/winter/草莓马卡龙/stage02.webp", "assets/plants/winter/草莓马卡龙/stage03.webp", "assets/plants/winter/草莓马卡龙/stage04.webp"], withered: "assets/plants/winter/草莓马卡龙/withered.webp" },
  { id: "winter_草莓纸杯蛋糕", name: "草莓纸杯蛋糕", en: "Strawberry Cupcake", season: "winter", type: "flower", days: 2, growMin: 300, desc: "草莓奶油顶着小花，甜点杯里装着一整天的好心情", art: "assets/plants/winter/草莓纸杯蛋糕/stage04.webp", stages: ["assets/plants/winter/草莓纸杯蛋糕/stage01.webp", "assets/plants/winter/草莓纸杯蛋糕/stage02.webp", "assets/plants/winter/草莓纸杯蛋糕/stage03.webp", "assets/plants/winter/草莓纸杯蛋糕/stage04.webp"], withered: "assets/plants/winter/草莓纸杯蛋糕/withered.webp" },
  { id: "winter_银叶菊", name: "银叶菊", en: "Dusty Miller", season: "winter", type: "flower", days: 2, growMin: 210, desc: "银白色叶片如霜似雪，自带清冷光泽", art: "assets/plants/winter/银叶菊/stage04.webp", stages: ["assets/plants/winter/银叶菊/stage01.webp", "assets/plants/winter/银叶菊/stage02.webp", "assets/plants/winter/银叶菊/stage03.webp", "assets/plants/winter/银叶菊/stage04.webp"], withered: "assets/plants/winter/银叶菊/withered.webp" },
  { id: "winter_黄金绿萝", name: "黄金绿萝", en: "Golden Pothos", season: "winter", type: "flower", days: 2, growMin: 180, desc: "心形绿叶垂蔓生长，耐阴好养的室内绿植", art: "assets/plants/winter/黄金绿萝/stage04.webp", stages: ["assets/plants/winter/黄金绿萝/stage01.webp", "assets/plants/winter/黄金绿萝/stage02.webp", "assets/plants/winter/黄金绿萝/stage03.webp", "assets/plants/winter/黄金绿萝/stage04.webp"], withered: "assets/plants/winter/黄金绿萝/withered.webp" },
  { id: "winter_雪松", name: "雪松", en: "Cedar", season: "winter", type: "tree", days: 3, growMin: 360, desc: "针叶层层平展，雪压枝头也不改苍翠", art: "assets/plants/winter/雪松/stage07.webp", stages: ["assets/plants/winter/雪松/stage01.webp", "assets/plants/winter/雪松/stage02.webp", "assets/plants/winter/雪松/stage03.webp", "assets/plants/winter/雪松/stage04.webp", "assets/plants/winter/雪松/stage05.webp", "assets/plants/winter/雪松/stage06.webp", "assets/plants/winter/雪松/stage07.webp"], withered: "assets/plants/winter/雪松/withered.webp" },
  { id: "winter_花树", name: "花树", en: "Flowering Tree", season: "winter", type: "tree", days: 2, growMin: 300, desc: "枝头点点白花，像一场停在树上的春天", art: "assets/plants/winter/花树/stage07.webp", stages: ["assets/plants/winter/花树/stage01.webp", "assets/plants/winter/花树/stage02.webp", "assets/plants/winter/花树/stage03.webp", "assets/plants/winter/花树/stage04.webp", "assets/plants/winter/花树/stage05.webp", "assets/plants/winter/花树/stage06.webp", "assets/plants/winter/花树/stage07.webp"], withered: "assets/plants/winter/花树/withered.webp" },
  { id: "winter_树屋", name: "树屋", en: "Tree House", season: "winter", type: "tree", days: 3, growMin: 410, desc: "木板与枝叶搭起的小屋，藏着童年的秘密基地", art: "assets/plants/winter/树屋/stage07.webp", stages: ["assets/plants/winter/树屋/stage01.webp", "assets/plants/winter/树屋/stage02.webp", "assets/plants/winter/树屋/stage03.webp", "assets/plants/winter/树屋/stage04.webp", "assets/plants/winter/树屋/stage05.webp", "assets/plants/winter/树屋/stage06.webp", "assets/plants/winter/树屋/stage07.webp"], withered: "assets/plants/winter/树屋/withered.webp" },
  { id: "winter_鸟巢", name: "鸟巢", en: "Bird Nest", season: "winter", type: "tree", days: 3, growMin: 480, desc: "树洞里藏着小鸟窝，生机盎然", art: "assets/plants/winter/鸟巢/stage07.webp", stages: ["assets/plants/winter/鸟巢/stage01.webp", "assets/plants/winter/鸟巢/stage02.webp", "assets/plants/winter/鸟巢/stage03.webp", "assets/plants/winter/鸟巢/stage04.webp", "assets/plants/winter/鸟巢/stage05.webp", "assets/plants/winter/鸟巢/stage06.webp", "assets/plants/winter/鸟巢/stage07.webp"], withered: "assets/plants/winter/鸟巢/withered.webp" },
  { id: "winter_柠檬树", name: "柠檬树", en: "Lemon Tree", season: "winter", type: "tree", days: 2, growMin: 300, desc: "青黄果实挂满枝头，风里都是清冽的酸香", art: "assets/plants/winter/柠檬树/stage07.webp", stages: ["assets/plants/winter/柠檬树/stage01.webp", "assets/plants/winter/柠檬树/stage02.webp", "assets/plants/winter/柠檬树/stage03.webp", "assets/plants/winter/柠檬树/stage04.webp", "assets/plants/winter/柠檬树/stage05.webp", "assets/plants/winter/柠檬树/stage06.webp", "assets/plants/winter/柠檬树/stage07.webp"], withered: "assets/plants/winter/柠檬树/withered.webp" },
  { id: "winter_三胞胎", name: "三胞胎", en: "Triplets", season: "winter", type: "tree", days: 3, growMin: 360, desc: "三株并肩长成，共用一片树荫和一份热闹", art: "assets/plants/winter/三胞胎/stage07.webp", stages: ["assets/plants/winter/三胞胎/stage01.webp", "assets/plants/winter/三胞胎/stage02.webp", "assets/plants/winter/三胞胎/stage03.webp", "assets/plants/winter/三胞胎/stage04.webp", "assets/plants/winter/三胞胎/stage05.webp", "assets/plants/winter/三胞胎/stage06.webp", "assets/plants/winter/三胞胎/stage07.webp"], withered: "assets/plants/winter/三胞胎/withered.webp" },
  { id: "winter_章鱼树", name: "章鱼树", en: "Octopus Tree", season: "winter", type: "tree", days: 3, growMin: 480, desc: "枝干如章鱼触手伸展，奇幻造型", art: "assets/plants/winter/章鱼树/stage07.webp", stages: ["assets/plants/winter/章鱼树/stage01.webp", "assets/plants/winter/章鱼树/stage02.webp", "assets/plants/winter/章鱼树/stage03.webp", "assets/plants/winter/章鱼树/stage04.webp", "assets/plants/winter/章鱼树/stage05.webp", "assets/plants/winter/章鱼树/stage06.webp", "assets/plants/winter/章鱼树/stage07.webp"], withered: "assets/plants/winter/章鱼树/withered.webp" },
  { id: "winter_猫咪树", name: "猫咪树", en: "Kitty", season: "winter", type: "tree", days: 3, growMin: 480, desc: "树冠长成猫脸形状，可爱萌趣", art: "assets/plants/winter/猫咪树/stage07.webp", stages: ["assets/plants/winter/猫咪树/stage01.webp", "assets/plants/winter/猫咪树/stage02.webp", "assets/plants/winter/猫咪树/stage03.webp", "assets/plants/winter/猫咪树/stage04.webp", "assets/plants/winter/猫咪树/stage05.webp", "assets/plants/winter/猫咪树/stage06.webp", "assets/plants/winter/猫咪树/stage07.webp"], withered: "assets/plants/winter/猫咪树/withered.webp" },
  { id: "winter_迎客松", name: "迎客松", en: "Welcoming Pine", season: "winter", type: "tree", days: 4, growMin: 780, desc: "黄山迎客松姿态，伸臂迎八方来客", art: "assets/plants/winter/迎客松/stage07.webp", stages: ["assets/plants/winter/迎客松/stage01.webp", "assets/plants/winter/迎客松/stage02.webp", "assets/plants/winter/迎客松/stage03.webp", "assets/plants/winter/迎客松/stage04.webp", "assets/plants/winter/迎客松/stage05.webp", "assets/plants/winter/迎客松/stage06.webp", "assets/plants/winter/迎客松/stage07.webp"], withered: "assets/plants/winter/迎客松/withered.webp" },
  { id: "winter_圣诞树", name: "圣诞树", en: "Christmas Tree", season: "winter", type: "tree", days: 4, growMin: 750, desc: "冬日常青树，装点彩灯礼物", art: "assets/plants/winter/圣诞树/stage04.webp", stages: ["assets/plants/winter/圣诞树/stage01.webp", "assets/plants/winter/圣诞树/stage02.webp", "assets/plants/winter/圣诞树/stage03.webp", "assets/plants/winter/圣诞树/stage04.webp"], withered: "assets/plants/winter/圣诞树/withered.webp" },
  { id: "winter_蓝橡树", name: "蓝橡树", en: "Blue Oak Tree", season: "winter", type: "tree", days: 3, growMin: 450, desc: "冬日里仍披着一树蓝叶，橡果挂在枝间，苍劲又安静", art: "assets/plants/winter/蓝橡树/stage07.webp", stages: ["assets/plants/winter/蓝橡树/stage01.webp", "assets/plants/winter/蓝橡树/stage02.webp", "assets/plants/winter/蓝橡树/stage03.webp", "assets/plants/winter/蓝橡树/stage04.webp", "assets/plants/winter/蓝橡树/stage05.webp", "assets/plants/winter/蓝橡树/stage06.webp", "assets/plants/winter/蓝橡树/stage07.webp"], withered: "assets/plants/winter/蓝橡树/withered.webp" },
  { id: "winter_狗狗树", name: "狗狗树", en: "Doggo Tree", season: "winter", type: "tree", days: 3, growMin: 480, desc: "树冠长成小狗模样，活泼可爱", art: "assets/plants/winter/狗狗树/stage07.webp", stages: ["assets/plants/winter/狗狗树/stage01.webp", "assets/plants/winter/狗狗树/stage02.webp", "assets/plants/winter/狗狗树/stage03.webp", "assets/plants/winter/狗狗树/stage04.webp", "assets/plants/winter/狗狗树/stage05.webp", "assets/plants/winter/狗狗树/stage06.webp", "assets/plants/winter/狗狗树/stage07.webp"], withered: "assets/plants/winter/狗狗树/withered.webp" },
  { id: "winter_暮光守护者", name: "暮光守护者", en: "Twilight Guardian", season: "winter", type: "tree", days: 4, growMin: 600, desc: "暮色里枝叶泛着微光，安静地守着园子", art: "assets/plants/winter/暮光守护者/stage07.webp", stages: ["assets/plants/winter/暮光守护者/stage01.webp", "assets/plants/winter/暮光守护者/stage02.webp", "assets/plants/winter/暮光守护者/stage03.webp", "assets/plants/winter/暮光守护者/stage04.webp", "assets/plants/winter/暮光守护者/stage05.webp", "assets/plants/winter/暮光守护者/stage06.webp", "assets/plants/winter/暮光守护者/stage07.webp"], withered: "assets/plants/winter/暮光守护者/withered.webp" },
  { id: "winter_梅花", name: "梅花", en: "Plum Blossom", season: "winter", type: "tree", days: 3, growMin: 420, desc: "寒冬里先花后叶，暗香浮动，愈冷愈精神", art: "assets/plants/winter/梅花/stage07.webp", stages: ["assets/plants/winter/梅花/stage01.webp", "assets/plants/winter/梅花/stage02.webp", "assets/plants/winter/梅花/stage03.webp", "assets/plants/winter/梅花/stage04.webp", "assets/plants/winter/梅花/stage05.webp", "assets/plants/winter/梅花/stage06.webp", "assets/plants/winter/梅花/stage07.webp"], withered: "assets/plants/winter/梅花/withered.webp" },
  { id: "winter_橘子树", name: "橘子树", en: "Tangerine Tree", season: "winter", type: "tree", days: 3, growMin: 540, desc: "硕果金黄大吉大利，年宵佳果", art: "assets/plants/winter/橘子树/stage07.webp", stages: ["assets/plants/winter/橘子树/stage01.webp", "assets/plants/winter/橘子树/stage02.webp", "assets/plants/winter/橘子树/stage03.webp", "assets/plants/winter/橘子树/stage04.webp", "assets/plants/winter/橘子树/stage05.webp", "assets/plants/winter/橘子树/stage06.webp", "assets/plants/winter/橘子树/stage07.webp"], withered: "assets/plants/winter/橘子树/withered.webp" },
  { id: "winter_雪花灌木", name: "雪花灌木", en: "Snowflake Bush", season: "winter", type: "tree", days: 3, growMin: 420, desc: "枝梢覆着一层雪白，像刚落过一场小雪", art: "assets/plants/winter/雪花灌木/stage07.webp", stages: ["assets/plants/winter/雪花灌木/stage01.webp", "assets/plants/winter/雪花灌木/stage02.webp", "assets/plants/winter/雪花灌木/stage03.webp", "assets/plants/winter/雪花灌木/stage04.webp", "assets/plants/winter/雪花灌木/stage05.webp", "assets/plants/winter/雪花灌木/stage06.webp", "assets/plants/winter/雪花灌木/stage07.webp"], withered: "assets/plants/winter/雪花灌木/withered.webp" },
  { id: "winter_冬日星光", name: "冬日星光", en: "Winter Starlight", season: "winter", type: "tree", days: 4, growMin: 720, desc: "翅膀造型的树，是守护天使的化身", art: "assets/plants/winter/冬日星光/stage07.webp", stages: ["assets/plants/winter/冬日星光/stage01.webp", "assets/plants/winter/冬日星光/stage02.webp", "assets/plants/winter/冬日星光/stage03.webp", "assets/plants/winter/冬日星光/stage04.webp", "assets/plants/winter/冬日星光/stage05.webp", "assets/plants/winter/冬日星光/stage06.webp", "assets/plants/winter/冬日星光/stage07.webp"], withered: "assets/plants/winter/冬日星光/withered.webp" },
  { id: "winter_鹿角蕨", name: "鹿角蕨", en: "Staghorn Fern", season: "winter", type: "tree", days: 3, growMin: 420, desc: "叶片分叉如鹿角，附生枝头，冬日里也苍翠", art: "assets/plants/winter/鹿角蕨/stage04.webp", stages: ["assets/plants/winter/鹿角蕨/stage01.webp", "assets/plants/winter/鹿角蕨/stage02.webp", "assets/plants/winter/鹿角蕨/stage03.webp", "assets/plants/winter/鹿角蕨/stage04.webp"], withered: "assets/plants/winter/鹿角蕨/withered.webp" },
  { id: "winter_彩虹桉", name: "彩虹桉", en: "Rainbow Eucalyptus", season: "winter", type: "tree", days: 4, growMin: 780, desc: "树皮剥落处露出青黄粉紫，像被雨洗过的彩虹", art: "assets/plants/winter/彩虹桉/stage07.webp", stages: ["assets/plants/winter/彩虹桉/stage01.webp", "assets/plants/winter/彩虹桉/stage02.webp", "assets/plants/winter/彩虹桉/stage03.webp", "assets/plants/winter/彩虹桉/stage04.webp", "assets/plants/winter/彩虹桉/stage05.webp", "assets/plants/winter/彩虹桉/stage06.webp", "assets/plants/winter/彩虹桉/stage07.webp"], withered: "assets/plants/winter/彩虹桉/withered.webp" },
  { id: "winter_柿子树", name: "柿子树", en: "Persimmon Tree", season: "winter", type: "tree", days: 3, growMin: 540, desc: "冬日枝头红柿高悬，事事如意", art: "assets/plants/winter/柿子树/stage07.webp", stages: ["assets/plants/winter/柿子树/stage01.webp", "assets/plants/winter/柿子树/stage02.webp", "assets/plants/winter/柿子树/stage03.webp", "assets/plants/winter/柿子树/stage04.webp", "assets/plants/winter/柿子树/stage05.webp", "assets/plants/winter/柿子树/stage06.webp", "assets/plants/winter/柿子树/stage07.webp"], withered: "assets/plants/winter/柿子树/withered.webp" },
  { id: "winter_愈创木", name: "愈创木", en: "Guaiacum", season: "winter", type: "tree", days: 3, growMin: 420, desc: "枝头缀着星形果，木质沉实如铁，四季常青地守着海风", art: "assets/plants/winter/愈创木/stage07.webp", stages: ["assets/plants/winter/愈创木/stage01.webp", "assets/plants/winter/愈创木/stage02.webp", "assets/plants/winter/愈创木/stage03.webp", "assets/plants/winter/愈创木/stage04.webp", "assets/plants/winter/愈创木/stage05.webp", "assets/plants/winter/愈创木/stage06.webp", "assets/plants/winter/愈创木/stage07.webp"], withered: "assets/plants/winter/愈创木/withered.webp" },
  { id: "winter_红丝棉树", name: "红丝棉树", en: "Red Silk Cotton Tree", season: "winter", type: "tree", days: 4, growMin: 570, desc: "木棉树姿挺拔，红絮如焰，为冬日添一分热烈", art: "assets/plants/winter/红丝棉树/stage07.webp", stages: ["assets/plants/winter/红丝棉树/stage01.webp", "assets/plants/winter/红丝棉树/stage02.webp", "assets/plants/winter/红丝棉树/stage03.webp", "assets/plants/winter/红丝棉树/stage04.webp", "assets/plants/winter/红丝棉树/stage05.webp", "assets/plants/winter/红丝棉树/stage06.webp", "assets/plants/winter/红丝棉树/stage07.webp"], withered: "assets/plants/winter/红丝棉树/withered.webp" },
  { id: "special_地球日树", name: "地球日树", en: "Earth Day Tree", season: "special", type: "flower", days: 3, growMin: 360, challenge: "地球日", desc: "蓝花簇成一颗小小地球，绿叶像大陆边缘，提醒人照看星球", art: "assets/plants/special/地球日树/stage04.webp", stages: ["assets/plants/special/地球日树/stage01.webp", "assets/plants/special/地球日树/stage02.webp", "assets/plants/special/地球日树/stage03.webp", "assets/plants/special/地球日树/stage04.webp"], withered: "assets/plants/special/地球日树/withered.webp" },
  { id: "special_彩虹花", name: "彩虹花", en: "Rainbow Flower", season: "special", type: "flower", days: 5, growMin: 900, challenge: "集齐七色花瓣", desc: "七片花瓣七种颜色，传说集齐四季的人才会遇见", art: "assets/plants/special/彩虹花/stage04.webp", stages: ["assets/plants/special/彩虹花/stage01.webp", "assets/plants/special/彩虹花/stage02.webp", "assets/plants/special/彩虹花/stage03.webp", "assets/plants/special/彩虹花/stage04.webp"], withered: "assets/plants/special/彩虹花/withered.webp" },
  { id: "special_星珊瑚", name: "星珊瑚", en: "Star Coral", season: "special", type: "flower", days: 3, growMin: 375, challenge: "段位赛", desc: "蓝色珊瑚枝上缀着黄色星点，像海底亮起一片星空", art: "assets/plants/special/星珊瑚/stage04.webp", stages: ["assets/plants/special/星珊瑚/stage01.webp", "assets/plants/special/星珊瑚/stage02.webp", "assets/plants/special/星珊瑚/stage03.webp", "assets/plants/special/星珊瑚/stage04.webp"], withered: "assets/plants/special/星珊瑚/withered.webp" },
  { id: "special_巧克力草莓蛋糕", name: "巧克力草莓蛋糕", en: "Chocolate Strawberry Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "草莓巧克力蛋糕，双重甜蜜", art: "assets/plants/special/巧克力草莓蛋糕/stage04.webp", stages: ["assets/plants/special/巧克力草莓蛋糕/stage01.webp", "assets/plants/special/巧克力草莓蛋糕/stage02.webp", "assets/plants/special/巧克力草莓蛋糕/stage03.webp", "assets/plants/special/巧克力草莓蛋糕/stage04.webp"], withered: "assets/plants/special/巧克力草莓蛋糕/withered.webp" },
  { id: "special_樱桃芝士蛋糕", name: "樱桃芝士蛋糕", en: "Cherry Cheese Cake", season: "special", type: "flower", days: 2, growMin: 300, challenge: "段位赛", desc: "樱桃和蓝莓堆在芝士上，酸甜和浓郁叠成一小块", art: "assets/plants/special/樱桃芝士蛋糕/stage04.webp", stages: ["assets/plants/special/樱桃芝士蛋糕/stage01.webp", "assets/plants/special/樱桃芝士蛋糕/stage02.webp", "assets/plants/special/樱桃芝士蛋糕/stage03.webp", "assets/plants/special/樱桃芝士蛋糕/stage04.webp"], withered: "assets/plants/special/樱桃芝士蛋糕/withered.webp" },
  { id: "special_提拉米苏", name: "提拉米苏", en: "Tiramisu", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "咖啡与可可粉叠进奶油，苦香里藏着午后的清醒", art: "assets/plants/special/提拉米苏/stage04.webp", stages: ["assets/plants/special/提拉米苏/stage01.webp", "assets/plants/special/提拉米苏/stage02.webp", "assets/plants/special/提拉米苏/stage03.webp", "assets/plants/special/提拉米苏/stage04.webp"], withered: "assets/plants/special/提拉米苏/withered.webp" },
  { id: "special_抹茶红豆蛋糕", name: "抹茶红豆蛋糕", en: "Matcha Red Bean Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "抹茶绿蛋糕造型，日式清新", art: "assets/plants/special/抹茶红豆蛋糕/stage04.webp", stages: ["assets/plants/special/抹茶红豆蛋糕/stage01.webp", "assets/plants/special/抹茶红豆蛋糕/stage02.webp", "assets/plants/special/抹茶红豆蛋糕/stage03.webp", "assets/plants/special/抹茶红豆蛋糕/stage04.webp"], withered: "assets/plants/special/抹茶红豆蛋糕/withered.webp" },
  { id: "special_柠檬蛋糕", name: "柠檬蛋糕", en: "Lemon Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "柠檬黄蛋糕造型，酸甜清新", art: "assets/plants/special/柠檬蛋糕/stage04.webp", stages: ["assets/plants/special/柠檬蛋糕/stage01.webp", "assets/plants/special/柠檬蛋糕/stage02.webp", "assets/plants/special/柠檬蛋糕/stage03.webp", "assets/plants/special/柠檬蛋糕/stage04.webp"], withered: "assets/plants/special/柠檬蛋糕/withered.webp" },
  { id: "special_黑森林蛋糕", name: "黑森林蛋糕", en: "Black Forest Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "巧克力蛋糕夹着酒渍樱桃，可可香里透出一点微醺", art: "assets/plants/special/黑森林蛋糕/stage04.webp", stages: ["assets/plants/special/黑森林蛋糕/stage01.webp", "assets/plants/special/黑森林蛋糕/stage02.webp", "assets/plants/special/黑森林蛋糕/stage03.webp", "assets/plants/special/黑森林蛋糕/stage04.webp"], withered: "assets/plants/special/黑森林蛋糕/withered.webp" },
  { id: "special_蓝莓蛋糕", name: "蓝莓蛋糕", en: "Blueberry Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "蓝莓蛋糕造型，蓝紫色甜蜜", art: "assets/plants/special/蓝莓蛋糕/stage04.webp", stages: ["assets/plants/special/蓝莓蛋糕/stage01.webp", "assets/plants/special/蓝莓蛋糕/stage02.webp", "assets/plants/special/蓝莓蛋糕/stage03.webp", "assets/plants/special/蓝莓蛋糕/stage04.webp"], withered: "assets/plants/special/蓝莓蛋糕/withered.webp" },
  { id: "special_草莓戚风蛋糕", name: "草莓戚风蛋糕", en: "Strawberry Chiffon Cake", season: "special", type: "flower", days: 2, growMin: 270, challenge: "段位赛", desc: "鲜草莓蛋糕造型，少女心满满", art: "assets/plants/special/草莓戚风蛋糕/stage04.webp", stages: ["assets/plants/special/草莓戚风蛋糕/stage01.webp", "assets/plants/special/草莓戚风蛋糕/stage02.webp", "assets/plants/special/草莓戚风蛋糕/stage03.webp", "assets/plants/special/草莓戚风蛋糕/stage04.webp"], withered: "assets/plants/special/草莓戚风蛋糕/withered.webp" },
  { id: "special_独角兽树", name: "独角兽树", en: "Unicorn Tree", season: "special", type: "tree", days: 5, growMin: 1080, challenge: "段位赛", desc: "树冠长出一支螺旋尖角，像独角兽停在林间", art: "assets/plants/special/独角兽树/stage04.webp", stages: ["assets/plants/special/独角兽树/stage01.webp", "assets/plants/special/独角兽树/stage02.webp", "assets/plants/special/独角兽树/stage03.webp", "assets/plants/special/独角兽树/stage04.webp"], withered: "assets/plants/special/独角兽树/withered.webp" },
  { id: "special_灯笼花", name: "灯笼花", en: "Chinese Lantern", season: "special", type: "flower", days: 3, growMin: 360, challenge: "月专注，月幸运", desc: "提灯般的花瓣，夜里会亮起暖光", art: "assets/plants/special/灯笼花/stage07.webp", stages: ["assets/plants/special/灯笼花/stage01.webp", "assets/plants/special/灯笼花/stage02.webp", "assets/plants/special/灯笼花/stage03.webp", "assets/plants/special/灯笼花/stage04.webp", "assets/plants/special/灯笼花/stage05.webp", "assets/plants/special/灯笼花/stage06.webp", "assets/plants/special/灯笼花/stage07.webp"], withered: "assets/plants/special/灯笼花/withered.webp" },
  { id: "special_月饼树", name: "月饼树", en: "Mooncake Tree", season: "special", type: "flower", days: 2, growMin: 255, challenge: "中秋节", desc: "枝头挂满月饼，中秋团圆甜蜜", art: "assets/plants/special/月饼树/stage07.webp", stages: ["assets/plants/special/月饼树/stage01.webp", "assets/plants/special/月饼树/stage02.webp", "assets/plants/special/月饼树/stage03.webp", "assets/plants/special/月饼树/stage04.webp", "assets/plants/special/月饼树/stage05.webp", "assets/plants/special/月饼树/stage06.webp", "assets/plants/special/月饼树/stage07.webp"], withered: "assets/plants/special/月饼树/withered.webp" },
  { id: "special_许愿花", name: "许愿花", en: "Wishing Flower", season: "special", type: "flower", days: 3, growMin: 390, challenge: "早起之鸟", desc: "夜间自发光，荧光点点如星海", art: "assets/plants/special/许愿花/stage04.webp", stages: ["assets/plants/special/许愿花/stage01.webp", "assets/plants/special/许愿花/stage02.webp", "assets/plants/special/许愿花/stage03.webp", "assets/plants/special/许愿花/stage04.webp"], withered: "assets/plants/special/许愿花/withered.webp" },
  { id: "special_金元宝盆", name: "金元宝盆", en: "Golden Ingot Pot", season: "special", type: "flower", days: 4, growMin: 720, challenge: "钱多多", desc: "丛枝招财运，富贵满盈", art: "assets/plants/special/金元宝盆/stage07.webp", stages: ["assets/plants/special/金元宝盆/stage01.webp", "assets/plants/special/金元宝盆/stage02.webp", "assets/plants/special/金元宝盆/stage03.webp", "assets/plants/special/金元宝盆/stage04.webp", "assets/plants/special/金元宝盆/stage05.webp", "assets/plants/special/金元宝盆/stage06.webp", "assets/plants/special/金元宝盆/stage07.webp"], withered: "assets/plants/special/金元宝盆/withered.webp" },
  { id: "special_石蒜", name: "石蒜", en: "Red Spider Lily", season: "special", type: "flower", days: 3, growMin: 360, challenge: "段位赛", desc: "彼岸花，花开无叶叶生无花，相思相望不相见", art: "assets/plants/special/石蒜/stage04.webp", stages: ["assets/plants/special/石蒜/stage01.webp", "assets/plants/special/石蒜/stage02.webp", "assets/plants/special/石蒜/stage03.webp", "assets/plants/special/石蒜/stage04.webp"], withered: "assets/plants/special/石蒜/withered.webp" },
  { id: "special_中华竹", name: "中华竹", en: "Chinese Bamboo", season: "special", type: "tree", days: 4, growMin: 660, challenge: "钱多多", desc: "一节一节向上，风过时沙沙作响，清瘦有节", art: "assets/plants/special/中华竹/stage04.webp", stages: ["assets/plants/special/中华竹/stage01.webp", "assets/plants/special/中华竹/stage02.webp", "assets/plants/special/中华竹/stage03.webp", "assets/plants/special/中华竹/stage04.webp"], withered: "assets/plants/special/中华竹/withered.webp" },
  { id: "special_糖果树", name: "糖果树", en: "Candy Tree", season: "special", type: "tree", days: 4, growMin: 810, challenge: "朝朝暮暮 周而复始", desc: "枝头挂满糖果甜品，甜蜜梦想成真", art: "assets/plants/special/糖果树/stage07.webp", stages: ["assets/plants/special/糖果树/stage01.webp", "assets/plants/special/糖果树/stage02.webp", "assets/plants/special/糖果树/stage03.webp", "assets/plants/special/糖果树/stage04.webp", "assets/plants/special/糖果树/stage05.webp", "assets/plants/special/糖果树/stage06.webp", "assets/plants/special/糖果树/stage07.webp"], withered: "assets/plants/special/糖果树/withered.webp" },
  { id: "special_星空树", name: "星空树", en: "Starry Sky Tree", season: "special", type: "tree", days: 4, growMin: 780, challenge: "早起之鸟", desc: "枝头挂满小星星，夜空许愿之树", art: "assets/plants/special/星空树/stage07.webp", stages: ["assets/plants/special/星空树/stage01.webp", "assets/plants/special/星空树/stage02.webp", "assets/plants/special/星空树/stage03.webp", "assets/plants/special/星空树/stage04.webp", "assets/plants/special/星空树/stage05.webp", "assets/plants/special/星空树/stage06.webp", "assets/plants/special/星空树/stage07.webp"], withered: "assets/plants/special/星空树/withered.webp" },
  { id: "special_布谷鸟钟", name: "布谷鸟钟", en: "Cuckoo Clock", season: "special", type: "tree", days: 5, growMin: 960, challenge: "朝朝暮暮 周而复始", desc: "树干内嵌时钟，是时间的守护者", art: "assets/plants/special/布谷鸟钟/stage07.webp", stages: ["assets/plants/special/布谷鸟钟/stage01.webp", "assets/plants/special/布谷鸟钟/stage02.webp", "assets/plants/special/布谷鸟钟/stage03.webp", "assets/plants/special/布谷鸟钟/stage04.webp", "assets/plants/special/布谷鸟钟/stage05.webp", "assets/plants/special/布谷鸟钟/stage06.webp", "assets/plants/special/布谷鸟钟/stage07.webp"], withered: "assets/plants/special/布谷鸟钟/withered.webp" },
  { id: "special_幽灵菇", name: "幽灵菇", en: "Ghost Mushroom", season: "special", type: "tree", days: 4, growMin: 600, challenge: "万圣节", desc: "半透明的菇伞泛着幽光，像森林里的小幽灵", art: "assets/plants/special/幽灵菇/stage04.webp", stages: ["assets/plants/special/幽灵菇/stage01.webp", "assets/plants/special/幽灵菇/stage02.webp", "assets/plants/special/幽灵菇/stage03.webp", "assets/plants/special/幽灵菇/stage04.webp"], withered: "assets/plants/special/幽灵菇/withered.webp" },
  { id: "special_紫橡树", name: "紫橡树", en: "Purple Oak Tree", season: "special", type: "tree", days: 4, growMin: 720, challenge: "收集四色橡树", desc: "紫色树冠沉稳厚重，像森林深处的一顶华盖", art: "assets/plants/special/紫橡树/stage07.webp", stages: ["assets/plants/special/紫橡树/stage01.webp", "assets/plants/special/紫橡树/stage02.webp", "assets/plants/special/紫橡树/stage03.webp", "assets/plants/special/紫橡树/stage04.webp", "assets/plants/special/紫橡树/stage05.webp", "assets/plants/special/紫橡树/stage06.webp", "assets/plants/special/紫橡树/stage07.webp"], withered: "assets/plants/special/紫橡树/withered.webp" },
  { id: "special_五月蛋糕树", name: "五月蛋糕树", en: "Month 5 Cake Tree", season: "special", type: "tree", days: 4, growMin: 720, challenge: "累计专注", desc: "累计专注满五个月，数字蜡烛和樱桃小花一起把这份坚持点亮", art: "assets/plants/special/五月蛋糕树/stage07.webp", stages: ["assets/plants/special/五月蛋糕树/stage01.webp", "assets/plants/special/五月蛋糕树/stage02.webp", "assets/plants/special/五月蛋糕树/stage03.webp", "assets/plants/special/五月蛋糕树/stage04.webp", "assets/plants/special/五月蛋糕树/stage05.webp", "assets/plants/special/五月蛋糕树/stage06.webp", "assets/plants/special/五月蛋糕树/stage07.webp"], withered: "assets/plants/special/五月蛋糕树/withered.webp" },
  { id: "special_太空树", name: "太空树", en: "Space Tree", season: "special", type: "tree", days: 5, growMin: 990, challenge: "段位赛", desc: "枝干托起一颗半开的橙色星球，像把一小片宇宙种在花园里", art: "assets/plants/special/太空树/stage04.webp", stages: ["assets/plants/special/太空树/stage01.webp", "assets/plants/special/太空树/stage02.webp", "assets/plants/special/太空树/stage03.webp", "assets/plants/special/太空树/stage04.webp"], withered: "assets/plants/special/太空树/withered.webp" },
  { id: "special_仙树", name: "仙树", en: "Fairy Tree", season: "special", type: "tree", days: 5, growMin: 1080, challenge: "段位赛", desc: "云雾缭绕的老树，传说树下许的愿都会发芽", art: "assets/plants/special/仙树/stage07.webp", stages: ["assets/plants/special/仙树/stage01.webp", "assets/plants/special/仙树/stage02.webp", "assets/plants/special/仙树/stage03.webp", "assets/plants/special/仙树/stage04.webp", "assets/plants/special/仙树/stage05.webp", "assets/plants/special/仙树/stage06.webp", "assets/plants/special/仙树/stage07.webp"], withered: "assets/plants/special/仙树/withered.webp" },
  { id: "special_森林精灵", name: "森林精灵", en: "Forest Spirit", season: "special", type: "tree", days: 5, growMin: 1080, challenge: "图鉴收集家", desc: "树中有灵生机勃勃，孕育生命", art: "assets/plants/special/森林精灵/stage04.webp", stages: ["assets/plants/special/森林精灵/stage01.webp", "assets/plants/special/森林精灵/stage02.webp", "assets/plants/special/森林精灵/stage03.webp", "assets/plants/special/森林精灵/stage04.webp"], withered: "assets/plants/special/森林精灵/withered.webp" },
  { id: "special_六月蛋糕树", name: "六月蛋糕树", en: "Month 6 Cake Tree", season: "special", type: "tree", days: 4, growMin: 780, challenge: "累计专注", desc: "累计专注满六个月，奶油、甜甜圈和黄花堆成一场小小的庆祝", art: "assets/plants/special/六月蛋糕树/stage07.webp", stages: ["assets/plants/special/六月蛋糕树/stage01.webp", "assets/plants/special/六月蛋糕树/stage02.webp", "assets/plants/special/六月蛋糕树/stage03.webp", "assets/plants/special/六月蛋糕树/stage04.webp", "assets/plants/special/六月蛋糕树/stage05.webp", "assets/plants/special/六月蛋糕树/stage06.webp", "assets/plants/special/六月蛋糕树/stage07.webp"], withered: "assets/plants/special/六月蛋糕树/withered.webp" },
  { id: "special_水精灵", name: "水精灵", en: "Water Spirit", season: "special", type: "tree", days: 5, growMin: 990, challenge: "段位赛", desc: "蓝色心形树叶，宁静之心", art: "assets/plants/special/水精灵/stage04.webp", stages: ["assets/plants/special/水精灵/stage01.webp", "assets/plants/special/水精灵/stage02.webp", "assets/plants/special/水精灵/stage03.webp", "assets/plants/special/水精灵/stage04.webp"], withered: "assets/plants/special/水精灵/withered.webp" },
  { id: "special_圣代树", name: "圣代树", en: "Sundae Tree", season: "special", type: "tree", days: 4, growMin: 780, challenge: "段位赛", desc: "树上挂满各式甜品，甜食爱好者的天堂", art: "assets/plants/special/圣代树/stage04.webp", stages: ["assets/plants/special/圣代树/stage01.webp", "assets/plants/special/圣代树/stage02.webp", "assets/plants/special/圣代树/stage03.webp", "assets/plants/special/圣代树/stage04.webp"], withered: "assets/plants/special/圣代树/withered.webp" },
  { id: "special_女巫菇", name: "女巫菇", en: "Witch Mushroom", season: "special", type: "tree", days: 4, growMin: 660, challenge: "段位赛", desc: "魔法蘑菇散发幽光，巫师的好伙伴", art: "assets/plants/special/女巫菇/stage07.webp", stages: ["assets/plants/special/女巫菇/stage01.webp", "assets/plants/special/女巫菇/stage02.webp", "assets/plants/special/女巫菇/stage03.webp", "assets/plants/special/女巫菇/stage04.webp", "assets/plants/special/女巫菇/stage05.webp", "assets/plants/special/女巫菇/stage06.webp", "assets/plants/special/女巫菇/stage07.webp"], withered: "assets/plants/special/女巫菇/withered.webp" },
  { id: "special_Lumine", name: "Lumine", en: "Lumine", season: "special", type: "tree", days: 6, growMin: 1560, challenge: "朝朝暮暮 周而复始", desc: "一团会发光的绿色星体，叶片里藏着森林的微光", art: "assets/plants/special/Lumine/stage07.webp", stages: ["assets/plants/special/Lumine/stage01.webp", "assets/plants/special/Lumine/stage02.webp", "assets/plants/special/Lumine/stage03.webp", "assets/plants/special/Lumine/stage04.webp", "assets/plants/special/Lumine/stage05.webp", "assets/plants/special/Lumine/stage06.webp", "assets/plants/special/Lumine/stage07.webp"], withered: "assets/plants/special/Lumine/withered.webp" },
  { id: "special_七月蛋糕树", name: "七月蛋糕树", en: "Month 7 Cake Tree", season: "special", type: "tree", days: 4, growMin: 840, challenge: "累计专注", desc: "累计专注满七个月，水汽和花香绕着粉色蛋糕塔，甜意一层层淌下来", art: "assets/plants/special/七月蛋糕树/stage07.webp", stages: ["assets/plants/special/七月蛋糕树/stage01.webp", "assets/plants/special/七月蛋糕树/stage02.webp", "assets/plants/special/七月蛋糕树/stage03.webp", "assets/plants/special/七月蛋糕树/stage04.webp", "assets/plants/special/七月蛋糕树/stage05.webp", "assets/plants/special/七月蛋糕树/stage06.webp", "assets/plants/special/七月蛋糕树/stage07.webp"], withered: "assets/plants/special/七月蛋糕树/withered.webp" },
  { id: "special_达达雕像", name: "达达雕像", en: "Statue of Tada", season: "special", type: "tree", days: 4, growMin: 810, challenge: "图鉴收集家", desc: "石像头顶悬着一颗水晶球，安静地看着园子", art: "assets/plants/special/达达雕像/stage04.webp", stages: ["assets/plants/special/达达雕像/stage01.webp", "assets/plants/special/达达雕像/stage02.webp", "assets/plants/special/达达雕像/stage03.webp", "assets/plants/special/达达雕像/stage04.webp"], withered: "assets/plants/special/达达雕像/withered.webp" },
  { id: "special_金翅膀", name: "金翅膀", en: "Golden Wings", season: "special", type: "tree", days: 5, growMin: 1200, challenge: "早起之鸟", desc: "金色羽翼环着一团暖光，像有小小的精灵停在花间", art: "assets/plants/special/金翅膀/stage07.webp", stages: ["assets/plants/special/金翅膀/stage01.webp", "assets/plants/special/金翅膀/stage02.webp", "assets/plants/special/金翅膀/stage03.webp", "assets/plants/special/金翅膀/stage04.webp", "assets/plants/special/金翅膀/stage05.webp", "assets/plants/special/金翅膀/stage06.webp", "assets/plants/special/金翅膀/stage07.webp"], withered: "assets/plants/special/金翅膀/withered.webp" },
  { id: "special_许愿树", name: "许愿树", en: "Wishing Tree", season: "special", type: "tree", days: 5, growMin: 1200, challenge: "段位赛", desc: "七彩渐变树叶，绚丽夺目", art: "assets/plants/special/许愿树/stage07.webp", stages: ["assets/plants/special/许愿树/stage01.webp", "assets/plants/special/许愿树/stage02.webp", "assets/plants/special/许愿树/stage03.webp", "assets/plants/special/许愿树/stage04.webp", "assets/plants/special/许愿树/stage05.webp", "assets/plants/special/许愿树/stage06.webp", "assets/plants/special/许愿树/stage07.webp"], withered: "assets/plants/special/许愿树/withered.webp" },
  { id: "special_八月蛋糕树", name: "八月蛋糕树", en: "Month 8 Cake Tree", season: "special", type: "tree", days: 5, growMin: 900, challenge: "累计专注", desc: "累计专注满八个月，两只松鼠守着木纹蛋糕，坚果和奶油堆起坚持的欢喜", art: "assets/plants/special/八月蛋糕树/stage07.webp", stages: ["assets/plants/special/八月蛋糕树/stage01.webp", "assets/plants/special/八月蛋糕树/stage02.webp", "assets/plants/special/八月蛋糕树/stage03.webp", "assets/plants/special/八月蛋糕树/stage04.webp", "assets/plants/special/八月蛋糕树/stage05.webp", "assets/plants/special/八月蛋糕树/stage06.webp", "assets/plants/special/八月蛋糕树/stage07.webp"], withered: "assets/plants/special/八月蛋糕树/withered.webp" },
  { id: "special_九月蛋糕树", name: "九月蛋糕树", en: "Month 9 Cake Tree", season: "special", type: "tree", days: 5, growMin: 960, challenge: "累计专注", desc: "累计专注满九个月，蛋糕上的蜡烛替这段坚持点亮第一簇期待", art: "assets/plants/special/九月蛋糕树/stage07.webp", stages: ["assets/plants/special/九月蛋糕树/stage01.webp", "assets/plants/special/九月蛋糕树/stage02.webp", "assets/plants/special/九月蛋糕树/stage03.webp", "assets/plants/special/九月蛋糕树/stage04.webp", "assets/plants/special/九月蛋糕树/stage05.webp", "assets/plants/special/九月蛋糕树/stage06.webp", "assets/plants/special/九月蛋糕树/stage07.webp"], withered: "assets/plants/special/九月蛋糕树/withered.webp" },
  { id: "special_十月蛋糕树", name: "十月蛋糕树", en: "Month 10 Cake Tree", season: "special", type: "tree", days: 5, growMin: 1020, challenge: "累计专注", desc: "累计专注满十个月，紫色小花围满蛋糕，两个小仙子守着这份甜", art: "assets/plants/special/十月蛋糕树/stage07.webp", stages: ["assets/plants/special/十月蛋糕树/stage01.webp", "assets/plants/special/十月蛋糕树/stage02.webp", "assets/plants/special/十月蛋糕树/stage03.webp", "assets/plants/special/十月蛋糕树/stage04.webp", "assets/plants/special/十月蛋糕树/stage05.webp", "assets/plants/special/十月蛋糕树/stage06.webp", "assets/plants/special/十月蛋糕树/stage07.webp"], withered: "assets/plants/special/十月蛋糕树/withered.webp" },
  { id: "special_云月树", name: "云月树", en: "Cloud Moon Tree", season: "special", type: "tree", days: 5, growMin: 960, challenge: "中秋节", desc: "中秋月圆之夜，树上挂着一轮圆月", art: "assets/plants/special/云月树/stage04.webp", stages: ["assets/plants/special/云月树/stage01.webp", "assets/plants/special/云月树/stage02.webp", "assets/plants/special/云月树/stage03.webp", "assets/plants/special/云月树/stage04.webp"], withered: "assets/plants/special/云月树/withered.webp" },
  { id: "special_幽灵树", name: "幽灵树", en: "Spooky Tree", season: "special", type: "tree", days: 4, growMin: 750, challenge: "夜猫子学习", desc: "鬼怪造型树，万圣节鬼气森森", art: "assets/plants/special/幽灵树/stage04.webp", stages: ["assets/plants/special/幽灵树/stage01.webp", "assets/plants/special/幽灵树/stage02.webp", "assets/plants/special/幽灵树/stage03.webp", "assets/plants/special/幽灵树/stage04.webp"], withered: "assets/plants/special/幽灵树/withered.webp" },
  { id: "special_发财树", name: "发财树", en: "Money Fortune Tree", season: "special", type: "tree", days: 6, growMin: 1440, challenge: "钱多多", desc: "吉祥树招财进宝，办公室标配", art: "assets/plants/special/发财树/stage07.webp", stages: ["assets/plants/special/发财树/stage01.webp", "assets/plants/special/发财树/stage02.webp", "assets/plants/special/发财树/stage03.webp", "assets/plants/special/发财树/stage04.webp", "assets/plants/special/发财树/stage05.webp", "assets/plants/special/发财树/stage06.webp", "assets/plants/special/发财树/stage07.webp"], withered: "assets/plants/special/发财树/withered.webp" },
  { id: "special_绿球", name: "绿球", en: "Greensphere", season: "special", type: "tree", days: 6, growMin: 1320, challenge: "图鉴收集家", desc: "森林核心之心，绿意盎然孕育万物", art: "assets/plants/special/绿球/stage07.webp", stages: ["assets/plants/special/绿球/stage01.webp", "assets/plants/special/绿球/stage02.webp", "assets/plants/special/绿球/stage03.webp", "assets/plants/special/绿球/stage04.webp", "assets/plants/special/绿球/stage05.webp", "assets/plants/special/绿球/stage06.webp", "assets/plants/special/绿球/stage07.webp"], withered: "assets/plants/special/绿球/withered.webp" },
  { id: "special_十一月蛋糕树", name: "十一月蛋糕树", en: "Month 11 Cake Tree", season: "special", type: "tree", days: 5, growMin: 1080, challenge: "累计专注", desc: "累计专注满十一个月，马卡龙一层层垒上蛋糕架，暖意越堆越高", art: "assets/plants/special/十一月蛋糕树/stage07.webp", stages: ["assets/plants/special/十一月蛋糕树/stage01.webp", "assets/plants/special/十一月蛋糕树/stage02.webp", "assets/plants/special/十一月蛋糕树/stage03.webp", "assets/plants/special/十一月蛋糕树/stage04.webp", "assets/plants/special/十一月蛋糕树/stage05.webp", "assets/plants/special/十一月蛋糕树/stage06.webp", "assets/plants/special/十一月蛋糕树/stage07.webp"], withered: "assets/plants/special/十一月蛋糕树/withered.webp" },
  { id: "special_凤凰木", name: "凤凰木", en: "Flame Tree", season: "special", type: "tree", days: 5, growMin: 900, challenge: "段位赛", desc: "满树红花如焰，像一只落在枝头的凤凰", art: "assets/plants/special/凤凰木/stage07.webp", stages: ["assets/plants/special/凤凰木/stage01.webp", "assets/plants/special/凤凰木/stage02.webp", "assets/plants/special/凤凰木/stage03.webp", "assets/plants/special/凤凰木/stage04.webp", "assets/plants/special/凤凰木/stage05.webp", "assets/plants/special/凤凰木/stage06.webp", "assets/plants/special/凤凰木/stage07.webp"], withered: "assets/plants/special/凤凰木/withered.webp" },
  { id: "special_巧克力棉花糖", name: "巧克力棉花糖", en: "Chocolate Marshmallow", season: "special", type: "tree", days: 4, growMin: 810, challenge: "段位赛", desc: "可可色的棉花糖挂满枝头，软乎乎地甜", art: "assets/plants/special/巧克力棉花糖/stage07.webp", stages: ["assets/plants/special/巧克力棉花糖/stage01.webp", "assets/plants/special/巧克力棉花糖/stage02.webp", "assets/plants/special/巧克力棉花糖/stage03.webp", "assets/plants/special/巧克力棉花糖/stage04.webp", "assets/plants/special/巧克力棉花糖/stage05.webp", "assets/plants/special/巧克力棉花糖/stage06.webp", "assets/plants/special/巧克力棉花糖/stage07.webp"], withered: "assets/plants/special/巧克力棉花糖/withered.webp" },
  { id: "special_圣光树", name: "圣光树", en: "Holy Light Tree", season: "special", type: "tree", days: 5, growMin: 1080, challenge: "段位赛", desc: "金色光芒笼罩，神圣光明", art: "assets/plants/special/圣光树/stage07.webp", stages: ["assets/plants/special/圣光树/stage01.webp", "assets/plants/special/圣光树/stage02.webp", "assets/plants/special/圣光树/stage03.webp", "assets/plants/special/圣光树/stage04.webp", "assets/plants/special/圣光树/stage05.webp", "assets/plants/special/圣光树/stage06.webp", "assets/plants/special/圣光树/stage07.webp"], withered: "assets/plants/special/圣光树/withered.webp" },
  { id: "special_夜影树", name: "夜影树", en: "Nightshadow Tree", season: "special", type: "tree", days: 4, growMin: 840, challenge: "段位赛", desc: "深紫近黑的树冠，夜里像一团安静的影子", art: "assets/plants/special/夜影树/stage07.webp", stages: ["assets/plants/special/夜影树/stage01.webp", "assets/plants/special/夜影树/stage02.webp", "assets/plants/special/夜影树/stage03.webp", "assets/plants/special/夜影树/stage04.webp", "assets/plants/special/夜影树/stage05.webp", "assets/plants/special/夜影树/stage06.webp", "assets/plants/special/夜影树/stage07.webp"], withered: "assets/plants/special/夜影树/withered.webp" },
  { id: "special_水珍珠", name: "水珍珠", en: "Water Pearl", season: "special", type: "tree", days: 4, growMin: 840, challenge: "夜猫子学习", desc: "叶尖垂着水珠般的果实，一颗颗亮得像珍珠", art: "assets/plants/special/水珍珠/stage07.webp", stages: ["assets/plants/special/水珍珠/stage01.webp", "assets/plants/special/水珍珠/stage02.webp", "assets/plants/special/水珍珠/stage03.webp", "assets/plants/special/水珍珠/stage04.webp", "assets/plants/special/水珍珠/stage05.webp", "assets/plants/special/水珍珠/stage06.webp", "assets/plants/special/水珍珠/stage07.webp"], withered: "assets/plants/special/水珍珠/withered.webp" },
  { id: "special_星球守护者", name: "星球守护者", en: "Planet Guardian", season: "special", type: "tree", days: 5, growMin: 960, challenge: "地球日", desc: "枝头悬一颗小小的世界", art: "assets/plants/special/星球守护者/stage07.webp", stages: ["assets/plants/special/星球守护者/stage01.webp", "assets/plants/special/星球守护者/stage02.webp", "assets/plants/special/星球守护者/stage03.webp", "assets/plants/special/星球守护者/stage04.webp", "assets/plants/special/星球守护者/stage05.webp", "assets/plants/special/星球守护者/stage06.webp", "assets/plants/special/星球守护者/stage07.webp"], withered: "assets/plants/special/星球守护者/withered.webp" },
  { id: "special_十二月蛋糕树", name: "十二月蛋糕树", en: "Month 12 Cake Tree", season: "special", type: "tree", days: 5, growMin: 1140, challenge: "累计专注", desc: "累计专注满十二个月，纸杯蛋糕堆成小山，给十二个月的坚持收个甜尾巴", art: "assets/plants/special/十二月蛋糕树/stage07.webp", stages: ["assets/plants/special/十二月蛋糕树/stage01.webp", "assets/plants/special/十二月蛋糕树/stage02.webp", "assets/plants/special/十二月蛋糕树/stage03.webp", "assets/plants/special/十二月蛋糕树/stage04.webp", "assets/plants/special/十二月蛋糕树/stage05.webp", "assets/plants/special/十二月蛋糕树/stage06.webp", "assets/plants/special/十二月蛋糕树/stage07.webp"], withered: "assets/plants/special/十二月蛋糕树/withered.webp" },
  { id: "special_巧克力雪境", name: "巧克力雪境", en: "Choco Snowland", season: "special", type: "tree", days: 4, growMin: 720, challenge: "圣诞节", desc: "可可色的雪落满枝头，甜得像是冬天开的玩笑", art: "assets/plants/special/巧克力雪境/stage04.webp", stages: ["assets/plants/special/巧克力雪境/stage01.webp", "assets/plants/special/巧克力雪境/stage02.webp", "assets/plants/special/巧克力雪境/stage03.webp", "assets/plants/special/巧克力雪境/stage04.webp"], withered: "assets/plants/special/巧克力雪境/withered.webp" },
  { id: "special_木制玩具国", name: "木制玩具国", en: "Wooden Toy Land", season: "special", type: "tree", days: 4, growMin: 720, challenge: "夜猫子学习", desc: "齿轮与木马组成的国度，每一片叶子都能上发条", art: "assets/plants/special/木制玩具国/stage04.webp", stages: ["assets/plants/special/木制玩具国/stage01.webp", "assets/plants/special/木制玩具国/stage02.webp", "assets/plants/special/木制玩具国/stage03.webp", "assets/plants/special/木制玩具国/stage04.webp"], withered: "assets/plants/special/木制玩具国/withered.webp" },
  { id: "special_姜饼乐园", name: "姜饼乐园", en: "Gingerbread Wonderland", season: "special", type: "tree", days: 4, growMin: 720, challenge: "月专注，月幸运", desc: "糖霜屋顶、姜饼围墙，空气里都是肉桂的暖香", art: "assets/plants/special/姜饼乐园/stage04.webp", stages: ["assets/plants/special/姜饼乐园/stage01.webp", "assets/plants/special/姜饼乐园/stage02.webp", "assets/plants/special/姜饼乐园/stage03.webp", "assets/plants/special/姜饼乐园/stage04.webp"], withered: "assets/plants/special/姜饼乐园/withered.webp" },
  { id: "special_冬日香料", name: "冬日香料", en: "Winter Spice", season: "special", type: "tree", days: 4, growMin: 720, challenge: "圣诞节", desc: "肉桂与丁香挂在枝头，煮一壶热红酒的冬天", art: "assets/plants/special/冬日香料/stage04.webp", stages: ["assets/plants/special/冬日香料/stage01.webp", "assets/plants/special/冬日香料/stage02.webp", "assets/plants/special/冬日香料/stage03.webp", "assets/plants/special/冬日香料/stage04.webp"], withered: "assets/plants/special/冬日香料/withered.webp" },
  { id: "special_霜愿树", name: "霜愿树", en: "Frostwish Tree", season: "special", type: "tree", days: 4, growMin: 720, challenge: "圣诞节", desc: "枝梢结满霜花，每一朵都替人记着一个愿望", art: "assets/plants/special/霜愿树/stage04.webp", stages: ["assets/plants/special/霜愿树/stage01.webp", "assets/plants/special/霜愿树/stage02.webp", "assets/plants/special/霜愿树/stage03.webp", "assets/plants/special/霜愿树/stage04.webp"], withered: "assets/plants/special/霜愿树/withered.webp" },
  { id: "fairy_TinyTAN-RM·铁线莲", name: "TinyTAN-RM·铁线莲", en: "TinyTAN - RM (Clematis)", season: "special", type: "tree", days: 5, growMin: 990, desc: "铁线莲攀上木架，蓝紫花心像舞台中央的一束光", art: "assets/plants/fairy/TinyTAN-RM·铁线莲/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-RM·铁线莲/stage01.webp", "assets/plants/fairy/TinyTAN-RM·铁线莲/stage02.webp", "assets/plants/fairy/TinyTAN-RM·铁线莲/stage03.webp", "assets/plants/fairy/TinyTAN-RM·铁线莲/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-RM·铁线莲/withered.webp" },
  { id: "fairy_TinyTAN-Jin·酸模", name: "TinyTAN-Jin·酸模", en: "TinyTAN - Jin (Rumex)", season: "special", type: "tree", days: 5, growMin: 990, desc: "酸模叶脉清亮，酸涩里带着草地清晨的气息", art: "assets/plants/fairy/TinyTAN-Jin·酸模/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-Jin·酸模/stage01.webp", "assets/plants/fairy/TinyTAN-Jin·酸模/stage02.webp", "assets/plants/fairy/TinyTAN-Jin·酸模/stage03.webp", "assets/plants/fairy/TinyTAN-Jin·酸模/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-Jin·酸模/withered.webp" },
  { id: "fairy_TinyTAN-SUGA·落叶松", name: "TinyTAN-SUGA·落叶松", en: "TinyTAN - SUGA (Larch)", season: "special", type: "tree", days: 5, growMin: 990, desc: "落叶松针叶柔软，秋天会换上一身温柔的黄", art: "assets/plants/fairy/TinyTAN-SUGA·落叶松/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-SUGA·落叶松/stage01.webp", "assets/plants/fairy/TinyTAN-SUGA·落叶松/stage02.webp", "assets/plants/fairy/TinyTAN-SUGA·落叶松/stage03.webp", "assets/plants/fairy/TinyTAN-SUGA·落叶松/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-SUGA·落叶松/withered.webp" },
  { id: "fairy_TinyTAN-j-hope·毛茛", name: "TinyTAN-j-hope·毛茛", en: "TinyTAN - j-hope (Buttercup)", season: "special", type: "tree", days: 5, growMin: 990, desc: "毛茛花瓣薄得透光，亮黄像一小块阳光", art: "assets/plants/fairy/TinyTAN-j-hope·毛茛/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-j-hope·毛茛/stage01.webp", "assets/plants/fairy/TinyTAN-j-hope·毛茛/stage02.webp", "assets/plants/fairy/TinyTAN-j-hope·毛茛/stage03.webp", "assets/plants/fairy/TinyTAN-j-hope·毛茛/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-j-hope·毛茛/withered.webp" },
  { id: "fairy_TinyTAN-Jimin·绣线菊", name: "TinyTAN-Jimin·绣线菊", en: "TinyTAN - Jimin (Spirea)", season: "special", type: "tree", days: 5, growMin: 990, desc: "绣线菊成簇盛开，细碎白花像落了一身星屑", art: "assets/plants/fairy/TinyTAN-Jimin·绣线菊/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-Jimin·绣线菊/stage01.webp", "assets/plants/fairy/TinyTAN-Jimin·绣线菊/stage02.webp", "assets/plants/fairy/TinyTAN-Jimin·绣线菊/stage03.webp", "assets/plants/fairy/TinyTAN-Jimin·绣线菊/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-Jimin·绣线菊/withered.webp" },
  { id: "fairy_TinyTAN-V·腊梅", name: "TinyTAN-V·腊梅", en: "TinyTAN - V (Wintersweet)", season: "special", type: "tree", days: 5, growMin: 990, desc: "腊梅在寒里开花，香气清冷又固执", art: "assets/plants/fairy/TinyTAN-V·腊梅/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-V·腊梅/stage01.webp", "assets/plants/fairy/TinyTAN-V·腊梅/stage02.webp", "assets/plants/fairy/TinyTAN-V·腊梅/stage03.webp", "assets/plants/fairy/TinyTAN-V·腊梅/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-V·腊梅/withered.webp" },
  { id: "fairy_TinyTAN-Jung Kook·虎皮花", name: "TinyTAN-Jung Kook·虎皮花", en: "TinyTAN - Jung Kook (Tiger Flower)", season: "special", type: "tree", days: 5, growMin: 990, desc: "虎皮花斑纹鲜明，像把野性穿在了花瓣上", art: "assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/stage04.webp", stages: ["assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/stage01.webp", "assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/stage02.webp", "assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/stage03.webp", "assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/stage04.webp"], withered: "assets/plants/fairy/TinyTAN-Jung Kook·虎皮花/withered.webp" },
  { id: "fairy_蓝花楹精灵", name: "蓝花楹精灵", en: "Jacaranda Fairy", season: "special", type: "tree", days: 5, growMin: 990, challenge: "段位赛", desc: "蓝花楹化作的小精灵，抖一抖翅膀就落一场紫雨", art: "assets/plants/fairy/蓝花楹精灵/stage04.webp", stages: ["assets/plants/fairy/蓝花楹精灵/stage01.webp", "assets/plants/fairy/蓝花楹精灵/stage02.webp", "assets/plants/fairy/蓝花楹精灵/stage03.webp", "assets/plants/fairy/蓝花楹精灵/stage04.webp"], withered: "assets/plants/fairy/蓝花楹精灵/withered.webp" },
  { id: "fairy_天竺葵精灵", name: "天竺葵精灵", en: "Geraniums Fairy", season: "special", type: "tree", days: 5, growMin: 990, challenge: "段位赛", desc: "天竺葵香气里醒来的精灵，裙摆是层层的粉", art: "assets/plants/fairy/天竺葵精灵/stage04.webp", stages: ["assets/plants/fairy/天竺葵精灵/stage01.webp", "assets/plants/fairy/天竺葵精灵/stage02.webp", "assets/plants/fairy/天竺葵精灵/stage03.webp", "assets/plants/fairy/天竺葵精灵/stage04.webp"], withered: "assets/plants/fairy/天竺葵精灵/withered.webp" },
];
export const PLANT_BY_ID = new Map(PLANTS.map(p => [p.id, p]));

// 旧存档 id → 新 id：改名、跨季迁移、花树互换都在这里兜住。
export const PLANT_ID_ALIASES = Object.freeze({
  "tnt_TinyTAN-RM·铁线莲": "fairy_TinyTAN-RM·铁线莲",
  "tnt_TinyTAN-Jin·酸模": "fairy_TinyTAN-Jin·酸模",
  "tnt_TinyTAN-SUGA·落叶松": "fairy_TinyTAN-SUGA·落叶松",
  "tnt_TinyTAN-j-hope·毛茛": "fairy_TinyTAN-j-hope·毛茛",
  "tnt_TinyTAN-Jimin·绣线菊": "fairy_TinyTAN-Jimin·绣线菊",
  "tnt_TinyTAN-V·腊梅": "fairy_TinyTAN-V·腊梅",
  "tnt_TinyTAN-Jung Kook·虎皮花": "fairy_TinyTAN-Jung Kook·虎皮花",
  "tnt_蓝花楹精灵": "fairy_蓝花楹精灵",
  "tnt_天竺葵精灵": "fairy_天竺葵精灵",
  "autumn_万圣南瓜": "autumn_南瓜",
  "autumn_咖啡豆马卡龙": "autumn_咖啡马卡龙",
  "autumn_斑点秋海棠": "autumn_波点秋海棠",
  "autumn_月圆树": "special_云月树",
  "autumn_月饼木": "special_月饼树",
  "autumn_桂花树": "autumn_桂花",
  "autumn_桦树": "autumn_白桦",
  "autumn_橙子马卡龙": "autumn_柑橘马卡龙",
  "autumn_水杉": "autumn_落羽杉",
  "autumn_水稻": "autumn_稻穗",
  "autumn_秋之橡树": "autumn_黄橡树",
  "autumn_秋至树": "autumn_黄花风铃木",
  "autumn_秋菊": "autumn_菊花",
  "autumn_稻草人木": "autumn_稻草人",
  "autumn_青提马卡龙": "autumn_麝香葡萄马卡龙",
  "autumn_非洲菊": "autumn_金盏花",
  "autumn_面包树": "autumn_猴面包树",
  "special_Luminie": "special_Lumine",
  "special_七彩花": "special_彩虹花",
  "special_冰晶花": "winter_冰晶雪花草",
  "special_发财丛木": "special_金元宝盆",
  "special_发财竹": "special_发财树",
  "special_仙云鹤来": "special_仙树",
  "special_地球树": "special_星球守护者",
  "special_地球花": "special_地球日树",
  "special_夜光花": "special_许愿花",
  "special_天使树": "winter_冬日星光",
  "special_巧克力蛋糕花": "special_提拉米苏",
  "special_巫术菇": "special_女巫菇",
  "special_幽暗大丽花": "special_夜影树",
  "special_幽灵木": "special_幽灵菇",
  "special_抹茶蛋糕花": "special_抹茶红豆蛋糕",
  "special_时钟树": "special_布谷鸟钟",
  "special_星星树": "special_星空树",
  "special_星星珊瑚": "special_星珊瑚",
  "special_暗夜树": "special_水珍珠",
  "special_曼珠沙华": "special_石蒜",
  "special_柠檬蛋糕花": "special_柠檬蛋糕",
  "special_梨树屋": "autumn_梨树屋",
  "special_森林之心": "special_绿球",
  "special_樱桃蛋糕树": "special_黑森林蛋糕",
  "special_橙碎行星": "special_太空树",
  "special_火焰花": "summer_焰花",
  "special_灯花": "special_灯笼花",
  "special_炫彩木": "special_许愿树",
  "special_独角兽": "special_独角兽树",
  "special_甜品树": "special_圣代树",
  "special_甜甜树": "special_巧克力棉花糖",
  "special_生灵木": "special_森林精灵",
  "special_白晕丛": "winter_雪花灌木",
  "special_紫簇木": "winter_愈创木",
  "special_羽翼精灵": "special_金翅膀",
  "special_草莓巧克力蛋糕花": "special_巧克力草莓蛋糕",
  "special_草莓蛋糕花": "special_草莓戚风蛋糕",
  "special_蓝心木": "special_水精灵",
  "special_蓝莓蛋糕花": "special_蓝莓蛋糕",
  "special_血树": "special_凤凰木",
  "special_辣椒丛": "summer_辣椒丛",
  "special_银杏树": "autumn_银杏",
  "special_鬼木": "special_幽灵树",
  "special_魔法球木": "special_达达雕像",
  "spring_三叶草丛": "spring_四叶草",
  "spring_情人节花束": "summer_朱丽叶玫瑰",
  "spring_春之橡树": "spring_粉橡树",
  "spring_木槿": "spring_台湾扶桑",
  "spring_桃花": "spring_樱花",
  "spring_樱桃起士蛋糕花": "special_樱桃芝士蛋糕",
  "spring_樱花树": "winter_梅花",
  "spring_海棠": "spring_芙蓉",
  "spring_烟柳": "spring_垂柳",
  "spring_爱情树": "spring_情侣树",
  "spring_白玫瑰丛": "spring_白玫瑰",
  "spring_百合": "spring_百合花",
  "spring_粉玫瑰丛": "spring_月季",
  "spring_紫苑花": "spring_蓝花楹",
  "spring_紫藤萝": "spring_紫藤",
  "spring_红玫瑰丛": "spring_玫瑰",
  "spring_茶树": "spring_山茶花",
  "spring_铃兰": "spring_风铃草",
  "spring_雏菊": "spring_波斯菊",
  "spring_风铃花": "spring_桔梗",
  "spring_香薰草": "spring_马鞭草",
  "spring_马蹄莲": "spring_白色马蹄莲",
  "spring_鹅睿兰": "spring_蓝花",
  "summer_仙人掌球": "summer_球形仙人掌",
  "summer_凤梨屋": "summer_菠萝树屋",
  "summer_可可碎纸杯蛋糕": "summer_巧克力碎纸杯蛋糕",
  "summer_向日癸丛": "summer_向日葵",
  "summer_夏之橡树": "summer_橡树",
  "summer_棕榈树": "summer_椰子树",
  "summer_烟花树": "summer_星光树",
  "summer_穗花婆婆纳": "summer_金鱼草",
  "summer_粉妆花": "summer_杜鹃花",
  "summer_红蘑菇": "summer_蘑菇",
  "summer_绣球花": "spring_天竺葵",
  "summer_蒲公英丛": "spring_蒲公英",
  "summer_蓝果荆棘": "winter_杜松",
  "summer_蝴蝶兰": "spring_蝴蝶兰",
  "summer_西瓜屋": "summer_西瓜树屋",
  "summer_西瓜禾": "summer_西瓜",
  "summer_西部仙人掌": "summer_仙人掌",
  "summer_辣椒丛": "summer_辣椒",
  "summer_霸王花": "summer_大王花",
  "winter_冬之橡树": "winter_蓝橡树",
  "winter_冬至树": "winter_暮光守护者",
  "winter_喵喵木": "winter_猫咪树",
  "winter_圣诞铃铛": "winter_槲寄生花环",
  "winter_多肉": "winter_熊掌多肉",
  "winter_小草": "winter_繁茂草",
  "winter_木棉": "winter_红丝棉树",
  "winter_汪汪木": "winter_狗狗树",
  "winter_章鱼木": "winter_章鱼树",
  "winter_绿萝": "winter_黄金绿萝",
  "winter_鸟窝木": "winter_鸟巢"
});

export function stageCountOf(plant) {
  const n = plant && Array.isArray(plant.stages) ? plant.stages.length : 0;
  return n > 0 ? n : 5;
}

/** 每株按自己的段数取阶段名：4 段 种子/发芽/展叶/开花，7 段从种子到开花逐级展开 */
export function stageNamesFor(plant) {
  const n = stageCountOf(plant);
  if (n === 4) return ['种子', '发芽', '展叶', '开花'];
  if (n === 5) return STAGE_NAMES;
  if (n === 6) return ['种子', '发芽', '幼苗', '展叶', '花苞', '开花'];
  if (n === 7) return STAGE_VOCAB.slice();
  if (n === 1) return ['开花'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const idx = Math.round((i * (STAGE_VOCAB.length - 1)) / (n - 1));
    out.push(STAGE_VOCAB[Math.min(STAGE_VOCAB.length - 1, idx)]);
  }
  return out;
}

/** 按已浇灌分钟取第几段（0 基），段数跟随植株 */
export function stageIndexOf(minutes, growMin, stages = 5) {
  const n = Math.max(1, Math.round(Number(stages) || 5));
  const ratio = Math.min(1, Math.max(0, (Number(minutes) || 0) / Math.max(1, Number(growMin) || 1)));
  if (n === 1) return 0;
  return Math.min(n - 1, Math.floor(ratio * n));
}

/** 取某段的立绘；越界自动夹到两端 */
export function stageArtOf(plant, stage) {
  if (!plant) return '';
  if (plant.withered && stage === 'withered') return plant.withered;
  const list = Array.isArray(plant.stages) && plant.stages.length ? plant.stages : [plant.art];
  const i = Math.max(0, Math.min(list.length - 1, Math.round(Number(stage) || 0)));
  return list[i];
}

/** 抽今日种子：0-0.60 当季花草 / 0.60-0.90 当季树木 / 0.90-0.96 其他季节花草 / 0.96-0.99 其他季节树木 / 0.99-1 特殊 */
export function drawSeed(season, rand = Math.random) {
  const r = rand();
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
    // 1% 特殊池只放 TinyTAN 那 7 株仙子（无挑战来源）；挑战奖励与「纯图鉴」的特殊植物都不从这里出，
    // 否则紫橡树、圣诞树这些能绕过档位白拿。
    pool = normalPlants.filter(p => p.season === 'special' && !p.challenge && String(p.id).indexOf('fairy_') === 0);
  }

  return pickOne(pool, rand)
    || pickOne(normalPlants.filter(p => p.season === season), rand)
    || normalPlants[0];
}

export function plantsOfSeason(season) {
  return season === 'all' ? PLANTS : PLANTS.filter(p => p.season === season);
}

/** 还差多少分钟 ≈ 还要几天（按 1 天 = DAY_BUDGET 分钟估） */
export function daysLeft(remainMin) {
  return Math.max(0, Math.ceil(remainMin / DAY_BUDGET));
}

/** 种下后的完成时限：直接用植物库换算出的 days */
export function growDays(plant) {
  if (!plant) return 2;
  return Math.max(1, Math.round(Number(plant.days) || 2));
}

export function growDeadlineAt(plant, plantedAt = Date.now()) {
  return plantedAt + growDays(plant) * DAY_MS;
}

export function plantById(id) {
  if (!id) return null;
  let cur = String(id);
  for (let i = 0; i < 6; i++) {
    const hit = PLANT_BY_ID.get(cur);
    if (hit) return hit;
    const next = PLANT_ID_ALIASES[cur];
    if (!next || next === cur) return null;
    cur = next;
  }
  return PLANT_BY_ID.get(cur) || null;
}

export const CHALLENGE_DAYS_PER_MONTH = 31;
export function challengeDaysForMonth(month) {
  return Math.max(0, Math.round(Number(month) || 0)) * CHALLENGE_DAYS_PER_MONTH;
}

function pickOne(pool, rand = Math.random) {
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

// ---- 节气（保留原实现）----
// 用太阳视黄经反解节气时刻，误差在分钟级，足够判断日期；按年缓存，seasonOf 调用不重复算。
const SOLAR_TERM_SPECS = Object.freeze([
  { id: 'spring', target: 315, month: 2, day: 4 },
  { id: 'summer', target: 45, month: 5, day: 5 },
  { id: 'autumn', target: 135, month: 8, day: 7 },
  { id: 'winter', target: 225, month: 11, day: 7 },
]);
const SOLAR_TERM_CACHE = new Map();
const SOLAR_TERM_BASE_JD = 2440587.5; // 1970-01-01 00:00 UTC 的儒略日
const SOLAR_TERM_DAY_MS = 86400000;
const SOLAR_TERM_RAD = Math.PI / 180;

function normalize360(value) {
  const v = value % 360;
  return v < 0 ? v + 360 : v;
}

/** 太阳视黄经（度），Meeus 低精度公式，适合按日期判断节气 */
function solarLongitude(jd) {
  const t = (jd - 2451545) / 36525;
  const l0 = normalize360(280.46646 + t * (36000.76983 + t * 0.0003032));
  const m = normalize360(357.52911 + t * (35999.05029 - 0.0001537 * t));
  const c = (1.914602 - t * (0.004817 + 0.000014 * t)) * Math.sin(m * SOLAR_TERM_RAD)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * m * SOLAR_TERM_RAD)
    + 0.000289 * Math.sin(3 * m * SOLAR_TERM_RAD);
  const omega = 125.04 - 1934.136 * t;
  return normalize360(l0 + c - 0.00569 - 0.00478 * Math.sin(omega * SOLAR_TERM_RAD));
}

/** 北京时间的节气日期；返回 { year, month, day }，month 为 1-12 */
function solarTermDate(year, spec) {
  let jd = Date.UTC(year, spec.month - 1, spec.day) / SOLAR_TERM_DAY_MS + SOLAR_TERM_BASE_JD;
  for (let i = 0; i < 8; i++) {
    let diff = spec.target - solarLongitude(jd);
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    jd += diff / 0.98564736;
  }
  const beijing = new Date((jd - SOLAR_TERM_BASE_JD) * SOLAR_TERM_DAY_MS + 8 * 3600000);
  return {
    year: beijing.getUTCFullYear(),
    month: beijing.getUTCMonth() + 1,
    day: beijing.getUTCDate(),
  };
}

function solarTermBounds(year) {
  let bounds = SOLAR_TERM_CACHE.get(year);
  if (bounds) return bounds;
  bounds = {};
  for (const spec of SOLAR_TERM_SPECS) {
    const d = solarTermDate(year, spec);
    bounds[spec.id] = d.year * 10000 + d.month * 100 + d.day;
  }
  SOLAR_TERM_CACHE.set(year, bounds);
  return bounds;
}

/** 按中国节气判断当季：立春、立夏、立秋、立冬为四季起点 */
export function seasonOf(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = d.getFullYear();
  const key = year * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const bounds = solarTermBounds(year);
  if (key >= bounds.winter) return 'winter';
  if (key >= bounds.autumn) return 'autumn';
  if (key >= bounds.summer) return 'summer';
  if (key >= bounds.spring) return 'spring';
  return 'winter';
}

/** 种下后的完成时限：直接用植物库换算出的 days，不再按四季统一 2/4/7 天。 */
