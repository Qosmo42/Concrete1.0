import csv, json, collections, pathlib

root = pathlib.Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
csv_path = pathlib.Path(r"C:\Users\divin\Doubao\chats\2026-09-02\new-chat\apk_unpack\Forest-5.36.0_cn\植物图鉴\960图-树种对照.csv")

rows = list(csv.DictReader(csv_path.open("r", encoding="utf-8-sig")))
counter = collections.defaultdict(collections.Counter)
for r in rows:
    cn = (r.get("中文名") or "").strip()
    en = (r.get("英文名") or "").strip()
    if cn and en:
        counter[cn][en] += 1
from_csv = {cn: c.most_common(1)[0][0] for cn, c in counter.items()}

manual = {
    "玫瑰": "Rose",
    "康乃馨": "Carnation",
    "蝴蝶兰": "Moth Orchid",
    "桔梗": "Balloon Flower",
    "白玫瑰": "White Rose",
    "鸢尾": "Iris",
    "仙客来": "Cyclamen",
    "风铃草": "Bellflower",
    "文心兰": "Dancing Lady Orchid",
    "月季": "Chinese Rose",
    "芙蓉": "Hibiscus",
    "鸡蛋花": "Frangipani",
    "樱花": "Cherry Blossom",
    "紫藤": "Wisteria",
    "竹子": "Bamboo",
    "粉橡树": "Pink Oak Tree",
    "仙人掌": "Cactus",
    "西瓜": "Watermelon",
    "向日葵": "Sunflower",
    "大王花": "Rafflesia",
    "虞美人": "Corn Poppy",
    "朱丽叶玫瑰": "Juliet Rose",
    "昙花": "Epiphyllum",
    "金鱼草": "Snapdragon",
    "大丽花": "Dahlia",
    "天堂鸟": "Bird of Paradise",
    "杜鹃花": "Azalea",
    "焰花": "Flame Flower",
    "大花葱": "Allium",
    "辣椒": "Chili Pepper",
    "香蕉树": "Banana Tree",
    "星光树": "Starlight Tree",
    "西瓜树屋": "Watermelon Tree House",
    "金盏花": "Marigold",
    "芦苇": "Reed",
    "柑橘马卡龙": "Citrus Macaron",
    "麝香葡萄马卡龙": "Muscat Macaron",
    "咖啡马卡龙": "Coffee Macaron",
    "波点秋海棠": "Polka Dot Begonia",
    "稻草人": "Scarecrow",
    "银杏": "Ginkgo",
    "枫树": "Maple Tree",
    "猴面包树": "Baobab",
    "黄橡树": "Yellow Oak Tree",
    "梨树屋": "Pear Tree House",
    "桂花": "Osmanthus",
    "黄花风铃木": "Golden Trumpet Tree",
    "白桦": "White Birch",
    "猫尾柳": "Pussy Willow",
    "熊掌多肉": "Bear Paw Succulent",
    "槲寄生花环": "Mistletoe Wreath",
    "雪滴花": "Snowdrop",
    "冰晶雪花草": "Ice Crystal Snow Grass",
    "杜松": "Juniper",
    "草莓马卡龙": "Strawberry Macaron",
    "黄金绿萝": "Golden Pothos",
    "雪松": "Cedar",
    "花树": "Flowering Tree",
    "树屋": "Tree House",
    "鸟巢": "Bird Nest",
    "章鱼树": "Octopus Tree",
    "迎客松": "Welcoming Pine",
    "圣诞树": "Christmas Tree",
    "梅花": "Plum Blossom",
    "鹿角蕨": "Staghorn Fern",
    "柿子树": "Persimmon Tree",
    "红丝棉树": "Red Silk Cotton Tree",
    "地球日树": "Earth Day Tree",
    "彩虹花": "Rainbow Flower",
    "星珊瑚": "Star Coral",
    "提拉米苏": "Tiramisu",
    "抹茶红豆蛋糕": "Matcha Red Bean Cake",
    "柠檬蛋糕": "Lemon Cake",
    "黑森林蛋糕": "Black Forest Cake",
    "独角兽树": "Unicorn Tree",
    "灯笼花": "Chinese Lantern",
    "月饼树": "Mooncake Tree",
    "许愿花": "Wishing Flower",
    "金元宝盆": "Golden Ingot Pot",
    "石蒜": "Red Spider Lily",
    "星空树": "Starry Sky Tree",
    "布谷鸟钟": "Cuckoo Clock",
    "紫橡树": "Purple Oak Tree",
    "五月蛋糕树": "May Cake Tree",
    "太空树": "Space Tree",
    "仙树": "Fairy Tree",
    "六月蛋糕树": "June Cake Tree",
    "水精灵": "Water Spirit",
    "女巫菇": "Witch Mushroom",
    "Lumine": "Lumine",
    "七月蛋糕树": "July Cake Tree",
    "八月蛋糕树": "August Cake Tree",
    "九月蛋糕树": "September Cake Tree",
    "十月蛋糕树": "October Cake Tree",
    "十一月蛋糕树": "November Cake Tree",
    "凤凰木": "Flame Tree",
    "巧克力棉花糖": "Chocolate Marshmallow",
    "圣光树": "Holy Light Tree",
    "夜影树": "Nightshadow Tree",
    "水珍珠": "Water Pearl",
    "星球守护者": "Planet Guardian",
    "十二月蛋糕树": "December Cake Tree",
    "木制玩具国": "Wooden Toy Land",
    "姜饼乐园": "Gingerbread Wonderland",
    "冬日香料": "Winter Spice",
    "霜愿树": "Frostwish Tree",
}

plants = []
for line in (root / "qa/plant-names.txt").read_text(encoding="utf-8").splitlines():
    pid, name, season = line.split("|")
    if name in from_csv:
        en = from_csv[name]
        src = "csv"
    elif name in manual:
        en = manual[name]
        src = "manual"
    else:
        en, src = "", "missing"
    plants.append({"id": pid, "name": name, "en": en, "source": src})

missing = [p["name"] for p in plants if not p["en"]]
print("total", len(plants), "csv", sum(1 for p in plants if p["source"] == "csv"),
      "manual", sum(1 for p in plants if p["source"] == "manual"), "missing", len(missing))
if missing:
    print("缺失:", " / ".join(missing))
(root / "qa/plant-en.json").write_text(json.dumps(plants, ensure_ascii=False, indent=2), encoding="utf-8")
