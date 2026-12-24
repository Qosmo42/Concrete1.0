from pathlib import Path

p = Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\modules\forest\view.css')
text = p.read_text(encoding='utf-8')
marker = '/* 月度挑战：蛋糕树解锁面板 */'
first = text.find(marker)
second = text.find(marker, first + 1)
if second < 0:
    print('no duplicate')
else:
    end = text.find('\n@media (max-width: 1120px) {', second)
    if end < 0:
        raise RuntimeError('media marker missing')
    text = text[:second] + text[end + 1:]
    p.write_text(text, encoding='utf-8')
    print('removed duplicate chars', end + 1 - second)
