import re, json
p = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\msn-weather.html"
s = open(p, encoding="utf-8", errors="replace").read()
scripts = re.findall(r"<script[^>]*>(.*?)</script>", s, re.S)
d = json.loads(scripts[8])
w = d["WeatherData"]["_@STATE@_"]
print(json.dumps(w["currentCondition"], ensure_ascii=False, indent=1)[:2500])
print("---forecast0---")
print(json.dumps(w["forecast"][0], ensure_ascii=False, indent=1)[:1800])
print("---location---")
print(json.dumps(w["currentLocation"], ensure_ascii=False, indent=1))
print("---lastUpdated---", w["lastUpdated"])
