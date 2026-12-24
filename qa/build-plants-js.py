# -*- coding: utf-8 -*-
"""阶段 2：按 186 株重建 plants.js（每株独立段数 + 枯萎态 + 旧 id 别名）。"""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
QA = ROOT / "qa"
build = json.loads((QA / "plants-186.json").read_text(encoding="utf-8"))
diff = list(csv.DictReader((QA / "r84-图鉴与素材命名分类差异.csv").open(encoding="utf-8-sig")))
chmap = {x["name"]: x["challenges"][0] for x in json.loads((QA / "r83-special-challenge-map.json").read_text(encoding="utf-8"))}

# 旧图鉴
js = (ROOT / "app/data/plants.js").read_text(encoding="utf-8")
old = []
for line in js.splitlines():
    if "{ id:" not in line:
        continue
    g = lambda f: (re.search(rf"{f}: ['\"]([^'\"]*)['\"]", line) or [None, ""])[1]
    pid, name = g("id"), g("name")
    if not name or pid in ("spring", "summer", "autumn", "winter", "special"):
        continue
    dm, gm = re.search(r"days: (\d+)", line), re.search(r"growMin: (\d+)", line)
    old.append({"id": pid, "name": name, "season": g("season"), "type": g("type"),
                "days": int(dm.group(1)) if dm else 2, "growMin": int(gm.group(1)) if gm else 180,
                "desc": g("desc"), "challengeMonth": g("challengeMonth"), "challengeOnly": "challengeOnly: true" in line})
old_by_name = {p["name"]: p for p in old}
folder_of_old = {}
for row in diff:
    if row["文件夹"]:
        folder_of_old[row["图鉴名"]] = row["文件夹"].split("_", 1)[1]

# 新植物：days / growMin / desc
NEW = {
    "郁金香": (2, 195, "杯状花冠在春光里举起，像一排彩色小酒杯"),
    "抹茶纸杯蛋糕": (2, 300, "抹茶奶油配一层薄薄的糖霜，清苦里回甘"),
    "杏花": (3, 420, "早春先花后叶，粉白一片，沾衣欲湿杏花雨"),
    "天堂鸟": (2, 240, "橙蓝相间的花冠像振翅的极乐鸟，热烈又自由"),
    "灌木丛": (2, 165, "低矮密实的枝叶，是花园里最安静的底色"),
    "猫尾柳": (2, 180, "毛茸茸的花穗翘成猫尾，风一吹就轻轻摇"),
    "雪松": (4, 720, "针叶层层平展，雪压枝头也不改苍翠"),
    "花树": (4, 600, "满树繁花不分季节地开着，像一场停在枝头的春天"),
    "树屋": (3, 480, "木板与枝叶搭起的小屋，藏着童年的秘密基地"),
    "柠檬树": (3, 450, "青黄果实挂满枝头，风里都是清冽的酸香"),
    "三胞胎": (4, 660, "三株并肩长成，共用一片树荫和一份热闹"),
    "彩虹桉": (4, 780, "树皮剥落处露出青黄粉紫，像被雨洗过的彩虹"),
    "月亮树": (4, 600, "夜色里结出弯弯的月亮，枝头悬着一整片安静"),
    "紫橡树": (4, 720, "紫色树冠沉稳厚重，像森林深处的一顶华盖"),
    "仙树": (6, 1080, "云雾缭绕的老树，传说树下许的愿都会发芽"),
    "中华竹": (4, 600, "一节一节向上，风过时沙沙作响，清瘦有节"),
    "巧克力雪境": (5, 900, "可可色的雪落满枝头，甜得像是冬天开的玩笑"),
    "木制玩具国": (5, 960, "齿轮与木马组成的国度，每一片叶子都能上发条"),
    "姜饼乐园": (5, 1020, "糖霜屋顶、姜饼围墙，空气里都是肉桂的暖香"),
    "冬日香料": (5, 1080, "肉桂与丁香挂在枝头，煮一壶热红酒的冬天"),
    "霜愿树": (5, 1140, "枝梢结满霜花，每一朵都替人记着一个愿望"),
    "TinyTAN-RM·铁线莲": (3, 360, "铁线莲攀上木架，蓝紫花心像舞台中央的一束光"),
    "TinyTAN-Jin·酸模": (3, 360, "酸模叶脉清亮，酸涩里带着草地清晨的气息"),
    "TinyTAN-SUGA·落叶松": (3, 360, "落叶松针叶柔软，秋天会换上一身温柔的黄"),
    "TinyTAN-j-hope·毛茛": (3, 360, "毛茛花瓣薄得透光，亮黄像一小块阳光"),
    "TinyTAN-Jimin·绣线菊": (3, 360, "绣线菊成簇盛开，细碎白花像落了一身星屑"),
    "TinyTAN-V·腊梅": (3, 360, "腊梅在寒里开花，香气清冷又固执"),
    "TinyTAN-Jung Kook·虎皮花": (3, 360, "虎皮花斑纹鲜明，像把野性穿在了花瓣上"),
    "蓝花楹精灵": (3, 360, "蓝花楹化作的小精灵，抖一抖翅膀就落一场紫雨"),
    "天竺葵精灵": (3, 360, "天竺葵香气里醒来的精灵，裙摆是层层的粉"),
}
DEFAULT = {"flower": (2, 210), "tree": (4, 600)}


def q(s: str) -> str:
    return '"' + s.replace('\\', '\\\\').replace('"', '\\"') + '"'


rows = []
aliases = {"special_辣椒丛": "summer_辣椒丛"}
for b in build:
    name, season, typ = b["name"], b["season"], b["type"]
    o = old_by_name.get(name)
    if not o:
        for old_name, folder in folder_of_old.items():
            if folder == name and old_name in old_by_name:
                o = old_by_name[old_name]
                break
    days, grow = (o["days"], o["growMin"]) if o else (NEW[name][0], NEW[name][1]) if name in NEW else DEFAULT[typ]
    desc = (o["desc"] if o and o["desc"] else (NEW[name][2] if name in NEW else f"「{name}」的专属立绘，随专注一点点长成"))
    challenge = b["challenge"] or (chmap.get(o["name"], "") if o else "")
    extra = ""
    if o and o.get("challengeMonth"):
        extra = f', challengeMonth: {o["challengeMonth"]}, challengeOnly: true'
    if challenge:
        extra += f", challenge: {q(challenge)}"
    rows.append({
        "id": f"{season}_{name}", "name": name, "season": season, "type": typ,
        "days": days, "growMin": grow, "extra": extra, "desc": desc,
        "stages": b["stages"], "withered": b["withered"], "gid": b["gid"],
    })
    if o and o["id"] != f"{season}_{name}":
        aliases[o["id"]] = f"{season}_{name}"

rows.sort(key=lambda r: (["spring", "summer", "autumn", "winter", "special", "fairy"].index(r["season"]), r["type"], r["gid"]))

lines = []
for r in rows:
    lines.append(
        f'  {{ id: {q(r["id"])}, name: {q(r["name"])}, season: {q(r["season"])}, type: {q(r["type"])}, '
        f'days: {r["days"]}, growMin: {r["growMin"]}{r["extra"]}, desc: {q(r["desc"])}, '
        f'art: {q(r["stages"][-1])}, stages: {json.dumps(r["stages"], ensure_ascii=False)}, '
        f'withered: {q(r["withered"])} }},'
    )

alias_lines = ",\n".join(f"  {q(k)}: {q(v)}" for k, v in sorted(aliases.items()))

header = '''// 图鉴数据：以「TomaPlan植物原始素材」的 186 个阶段文件夹为准重建。
// 每株自带段数与逐段立绘：stages 是正常生长段（最后一张为开花/完成态），withered 是超时失败立绘。
// 段数不统一（4 段或 7 段为主），所有显示进度的地方都要按 plant.stages.length 取图。
export const DAY_BUDGET = 180;
export const DAY_MS = 86400000;
export const GARDEN_LIMITS = Object.freeze({ flower: 180, tree: 60 });
export const GARDEN_DECOR_TOTAL_MAX = 240;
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
  { id: 'fairy', name: '仙子' },
];

export const PLANTS = [
'''

footer = '''];
export const PLANT_BY_ID = new Map(PLANTS.map(p => [p.id, p]));

// 旧存档 id → 新 id：改名、跨季迁移、花树互换都在这里兜住。
export const PLANT_ID_ALIASES = Object.freeze({
''' + alias_lines + '''
});

export function stageCountOf(plant) {
  const n = plant && Array.isArray(plant.stages) ? plant.stages.length : 0;
  return n > 0 ? n : 5;
}

/** 每株按自己的段数从词库等距取阶段名；4 段是 种子/发芽/展叶/开花，7 段是 种子/发芽/幼苗/展叶/抽枝/花苞/开花 */
export function stageNamesFor(plant) {
  const n = stageCountOf(plant);
  if (n === 5) return STAGE_NAMES;
  if (n === 1) return ['开花'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const idx = n === 1 ? STAGE_VOCAB.length - 1 : Math.round((i * (STAGE_VOCAB.length - 1)) / (n - 1));
    out.push(STAGE_VOCAB[idx]);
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
  const normalPlants = PLANTS.filter(p => !p.challengeOnly && p.season !== 'fairy');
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
  const raw = String(id);
  return PLANT_BY_ID.get(raw) || PLANT_BY_ID.get(PLANT_ID_ALIASES[raw] || '') || null;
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
'''

# 保留原文件 209-279 行的节气实现
orig = js.splitlines()
sect = "\n".join(orig[208:280])
(ROOT / "app/data/plants.js").write_text(header + "\n".join(lines) + "\n" + footer + sect + "\n", encoding="utf-8")
print("plants", len(rows), "aliases", len(aliases))
print("by season", {s: sum(1 for r in rows if r["season"] == s) for s in ["spring", "summer", "autumn", "winter", "special", "fairy"]})
