l = []
for i in range(10):
    l.append(eval(input()))
l.remove(max(l))
l.remove(min(l))
print(sum(l))
print(f'{sum(l)/len(l):.2f}')
