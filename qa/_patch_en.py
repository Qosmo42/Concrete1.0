import io
p = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js'
s = io.open(p, encoding='utf-8').read()
s = s.replace('en: "Jacaranda fairy"', 'en: "Jacaranda Fairy"')
s = s.replace('en: "Geraniums fairy"', 'en: "Geraniums Fairy"')
io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
