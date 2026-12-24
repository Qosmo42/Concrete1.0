n = eval(input())
num = 0
for i in range(1, n + 1):
    for j in range(1, i + 1):
        num = i * j
        print(f'{num:>4}', end="")
    print()
