k = eval(input())
for i in range(k):
    s = input()
    l = [float(n) for n in s.split(' ')]
    l = sorted(l)
    print(f'{l[-1] - l[0]:.2f}')
