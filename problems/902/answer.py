sum = 0
with open("read.txt", "r", encoding="utf-8") as f:
    s = f.read()
    for n in s.split(' '):
        sum += int(n)
print(sum)
