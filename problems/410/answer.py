star = 1
n = space = eval(input())
for i in range(n):
    for j in range(space - 1):
        print(' ', end="")
    space -= 1
    for k in range(star):
        print('*', end="")
    star += 2
    print()
