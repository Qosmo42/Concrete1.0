from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

src = Path(r'C:\Users\divin\OneDrive\Desktop\植物库\新植物 III')
files = sorted(src.rglob('*.webp'))
thumb = 170
label_h = 26
cols = 6
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * thumb, rows * (thumb + label_h)), '#eef3ec')
font = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 13)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGBA')
    im.thumbnail((thumb - 12, thumb - 12), Image.Resampling.LANCZOS)
    x = (i % cols) * thumb
    y = (i // cols) * (thumb + label_h)
    cell = Image.new('RGBA', (thumb, thumb), '#f7faf5')
    cell.alpha_composite(im, ((thumb - im.width) // 2, (thumb - im.height) // 2))
    sheet.paste(cell.convert('RGB'), (x, y))
    label = (f.parent.name + '/' + f.stem) if f.parent.name != '新植物 III' else f.stem
    ImageDraw.Draw(sheet).text((x + 5, y + thumb + 3), label, fill='#24452f', font=font)
out = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\new-plants-iii-contact.png')
sheet.save(out)
print(out, sheet.size)
