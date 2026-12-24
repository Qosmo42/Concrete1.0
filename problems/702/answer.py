t1 = tuple()
t2 = tuple()
print('Create tuple1:')
while True:
    n = eval(input())
    if n == -9999: break
    t1 += (n,)
print('Create tuple2:')
while True:
    n = eval(input())
    if n == -9999: break
    t2 += (n,)
t = t1 + t2
print(f'Combined tuple before sorting: {t}')
print(f'Combined list after sorting: {sorted(t)}')
