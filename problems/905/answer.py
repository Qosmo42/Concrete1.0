file = input()
s = input()
print('=== Before the deletion')
with open(file, "r", encoding="utf-8") as f:
    content = f.read()
print(content)
print('=== After the deletion')
with open(file, "w", encoding="utf-8") as f:
    content = content.replace(s, '')
    f.write(content)
print(content)
