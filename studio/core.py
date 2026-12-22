"""egeberkina 风格生图核心：配方、提示词构建、约束检查、后期颗粒。
2026-12-21 v2重学蒸馏:230张逐张看。"""
from dataclasses import dataclass, field

STYLE_BASE = (
    "vertical photograph shot on expired film, extremely heavy color grain, "
    "blurry imperfect, one bold geometric motif (circle triangle arc or single beam of light), "
    "extreme scale contrast, background is one flat saturated color field with no realistic scenery detail, "
    "deep blue versus burnt orange/salmon pink plus black and white only, "
    "horizontal motion-blur streaks, double exposure, huge negative space, dreamlike, "
    "no normal medium shot, no clean CG detail"
)

RULES = [
    "先定几何母题(圆/三角/弧/一线光/一柱光/放射纹),再放人;没有几何不行",
    "尺度两极:人物极小1-3%或特写占满被遮挡拖影破坏;禁止正常中景站姿",
    "背景一整块纯色/人群纹理/火墙;场景压成色块几何,不画写实场景细节",
    "两色+黑白;或全黑白只留一个彩色点(蓝牙/蓝纽扣式)",
    "只借风格配方，不照抄样片构图模板；场景按具体人物/IP各自设计",
    "双色对撞：深蓝 vs 橙红/粉红，几乎不用中间色；服装 plain 黑/白，把彩色留给脸和背景",
    "重彩色胶片颗粒、画面糊、平涂色块、主体极小或被遮挡，不做干净CG细节",
    "人像：正脸闭嘴，抬头仰视可张嘴；眼神有意图有焦点，不发呆，不必钉镜头",
    "人像距离灵活：远/中/近都行；正脸靠遮挡/框景/压顶玩花样，不能干干净净大头照",
    "服装 plain 不要过度设计抢戏；沙丘人物穿蒸馏服露头发，不要头巾",
    "视线逻辑成立：看的东西在正前方，人群同向一起看，不围圈、不分散、不各看各的",
    "氛围对题：末日压暗去粉加风雪，不浪漫；动作带情绪（跪、扶肩、呆住）",
    "人少聚团（群像约5人）；画不对的标志物干脆不画，要画按参考图结构和比例",
    "行星发动机：宽扁金字塔山形、圆形环基座、顶部穹顶、斜坡面、前方火焰开口，光柱细长冲出画面",
]

DISTANCES = {
    "远景": "extreme wide shot, tiny human silhouettes, vast empty sky",
    "中景": "medium shot waist-up, face small in frame",
    "中近景": "medium close-up chest-up, face about one third of frame height",
    "特写": "close-up, head tilted, face off-center cropped by frame edge, foreground occlusion streaking across face",
}
GAZES = {
    "正脸闭嘴": "front-facing, mouth firmly closed, eyes with intent",
    "仰头": "head tilted back looking up at a shared object ahead, mouth slightly open in awe",
    "俯视": "head bowed, eyes lifting, mouth closed",
    "侧脸": "profile, head bowed, gaze sideways with intent, mouth closed",
    "背后": "view from behind, backs to camera, all facing the same direction, heads slightly tilted up",
}
MOODS = {
    "仪式": "solemn ritual atmosphere",
    "末日悲壮": "solemn tragic doomsday atmosphere, dark storm sky, blowing snow, quiet grief, not romantic",
    "压迫": "tense confrontational atmosphere",
    "敬畏": "shared reverent awe, everyone looking at the same thing ahead",
}

@dataclass
class Brief:
    subject: str
    scene: str
    distance: str = "中近景"
    gaze: str = "正脸闭嘴"
    mood: str = "仪式"
    palette: str = "deep blue and burnt orange"
    extra: str = ""

    def prompt(self) -> str:
        parts = [STYLE_BASE, DISTANCES.get(self.distance, self.distance),
                 GAZES.get(self.gaze, self.gaze), MOODS.get(self.mood, self.mood),
                 f"palette: {self.palette}", self.subject, self.scene]
        if self.extra:
            parts.append(self.extra)
        return ", ".join(p.strip() for p in parts if p.strip())

    def checklist(self) -> list:
        return list(RULES)

def postprocess(src, dst, grain=0.15, color=1.25, contrast=1.1, brightness=1.0, max_w=820):
    """后期：饱和/对比/重颗粒，压成样片质感。返回输出路径。"""
    from PIL import Image, ImageEnhance
    im = Image.open(src).convert("RGB")
    im.thumbnail((max_w, int(max_w * 1.78)))
    im = ImageEnhance.Color(im).enhance(color)
    im = ImageEnhance.Contrast(im).enhance(contrast)
    im = ImageEnhance.Brightness(im).enhance(brightness)
    noise = Image.effect_noise(im.size, 40).convert("L")
    im = Image.blend(im, Image.merge("RGB", (noise, noise, noise)), grain)
    im.save(dst, quality=84)
    return dst

PRESETS = {
    "沙丘2-骑沙虫": Brief("tiny lone rider silhouette on the crest of a colossal sandworm",
                          "pink-orange sand streaming sideways, vast deep blue sky two thirds of frame",
                          "远景", "背后", "仪式"),
    "沙丘2-契妮特写": Brief("desert woman warrior, dark hair windswept, plain dark stillsuit with nose tube, no head covering",
                            "scarf streaking across lower face, flat salmon-pink sky",
                            "特写", "俯视", "压迫"),
    "流浪地球-五人看木星": Brief("only five orange-suited rescuers standing close on cracked dark ice, one kneeling, one holding a shoulder",
                                  "colossal Jupiter looming through dark storm clouds directly ahead, blowing snow",
                                  "远景", "背后", "末日悲壮"),
    "流浪地球-行星发动机": Brief("only five orange-suited rescuers on cracked dark ice",
                                  "colossal planetary engine: wide flat pyramid mountain, circular ring base, central dome shooting an extremely tall thin beam beyond top of frame, fire in front opening, Jupiter in dark storm sky",
                                  "远景", "背后", "末日悲壮"),
    "复联5-毁灭博士长桌": Brief("masked tyrant in dark green hooded cloak and riveted silver mask",
                                "alone at far end of impossibly long banquet table in stone castle, cold blue window light, orange candle glow",
                                "远景", "正脸闭嘴", "压迫"),
}
