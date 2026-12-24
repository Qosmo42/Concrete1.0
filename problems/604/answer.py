d = dict()
for i in range(10):
    index = eval(input())
    if index not in d: d[index] = 1
    else: d[index] += 1
l = sorted(d.items(), key=lambda x:x[1], reverse=True)
print(l[0][0])
print(l[0][1])
