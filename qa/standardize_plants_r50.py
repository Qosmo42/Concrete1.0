from pathlib import Path
import shutil
from PIL import Image, ImageFilter

ROOT = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2')
PLANTS = ROOT / 'app' / 'assets' / 'plants'
SRC = Path(r'C:\Users\divin\OneDrive\Desktop\植物库\新植物 III')
BACKUP = ROOT / 'qa' / 'backup-plants-r50-pre512'
MARKER = ROOT / 'qa' / '.plants-r50-512'

# 新图 → 应用内季节目录；秋之橡树是替换旧图，其余是净新增
NEW_MAP = {
    '青提马卡龙.webp': 'autumn',
    '秋之橡树.webp': 'autumn',
    '西瓜屋.webp': 'summer',
    '雪滴花.webp': 'winter',
    '银叶菊.webp': 'winter',
    '樱桃起士蛋糕花.webp': 'spring',
    '羽翼精灵.webp': 'special',
    'Luminie.webp': 'special',
    '斑点秋海棠.webp': 'autumn',
    '草莓马卡龙.webp': 'winter',
    '草莓纸杯蛋糕.webp': 'winter',
    '橙碎行星.webp': 'special',
    '橙子马卡龙.webp': 'autumn',
    '凤梨屋.webp': 'summer',
    '鸡蛋花.webp': 'spring',
    '咖啡豆马卡龙.webp': 'autumn',
    '可可碎纸杯蛋糕.webp': 'summer',
    '辣椒丛.webp': 'special',
    '蓝莓马卡龙.webp': 'autumn',
    '蓝莓纸杯蛋糕.webp': 'autumn',
    '绿萝.webp': 'winter',
    '木槿.webp': 'spring',
    '柠檬纸杯蛋糕.webp': 'summer',
}
for month in ['五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']:
    NEW_MAP[month + '蛋糕树.webp'] = 'special'


def standardize(src: Path, dst: Path):
    im = Image.open(src).convert('RGBA')
    # 清理半透明杂边，统一留白，按 alpha 实际主体裁切
    alpha = im.getchannel('A').point(lambda a: 0 if a < 10 else a)
    im.putalpha(alpha)
    bbox = alpha.getbbox()
    if not bbox:
        raise RuntimeError('empty alpha: ' + str(src))
    im = im.crop(bbox)

    max_side = 472
    scale = min(max_side / im.width, max_side / im.height)
    size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
    im = im.resize(size, Image.Resampling.LANCZOS)
    # 512 画布，底部对齐；旧图从 256 放大时用轻度锐化补足边缘
    im = im.filter(ImageFilter.UnsharpMask(radius=1.15, percent=115, threshold=2))
    canvas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    x = (512 - im.width) // 2
    y = 500 - im.height
    canvas.alpha_composite(im, (x, y))
    canvas.save(dst, 'WEBP', quality=92, alpha_quality=100, method=6)


def main():
    if MARKER.exists():
        files = list(PLANTS.rglob('*.webp'))
        if len(files) == 164 and all(Image.open(f).size == (512, 512) for f in files):
            print('already-standardized', len(files))
            return
        raise RuntimeError('marker exists but asset check failed')

    if not BACKUP.exists():
        shutil.copytree(PLANTS, BACKUP)
    print('backup', BACKUP)

    # 先处理分类迁移，避免 special 目录残留未引用资源
    for name in ['梨树屋', '银杏树']:
        old = PLANTS / 'special' / (name + '.webp')
        new = PLANTS / 'autumn' / (name + '.webp')
        if old.exists():
            new.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(old, new)
            old.unlink()

    for filename, season in NEW_MAP.items():
        src = SRC / filename
        if not src.exists() and (SRC / '蛋糕树' / filename).exists():
            src = SRC / '蛋糕树' / filename
        dst = PLANTS / season / filename
        if not src.exists():
            raise RuntimeError('missing source: ' + str(src))
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
    print('new-assets', len(NEW_MAP))

    files = sorted(PLANTS.rglob('*.webp'))
    print('total-before', len(files))
    for f in files:
        tmp = f.with_suffix('.r50.webp')
        standardize(f, tmp)
        tmp.replace(f)
    print('total-after', len(list(PLANTS.rglob('*.webp'))))
    MARKER.write_text('512x512', encoding='utf-8')


if __name__ == '__main__':
    main()
