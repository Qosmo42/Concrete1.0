l = []
sum = count = 0
for i in range(12):
    l.append(eval(input()))
for index, j in enumerate(l):
    print(f'{l[index]:>3}', end='')
    count += 1
    if count % 3 == 0: print()
    if index % 2 == 0: sum += l[index]
print(sum)
