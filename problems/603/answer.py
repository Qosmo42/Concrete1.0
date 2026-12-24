l = []
for i in range(10):
    l.append(eval(input()))
l = sorted(l, reverse=True)
ll = [str(l[i]) for i in range(3)]
print(' '.join(ll))
