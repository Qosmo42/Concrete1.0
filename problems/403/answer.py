a = eval(input())
b = eval(input())
count = 0
sum = 0
for n in range(a, b + 1):
    if n % 4 == 0 or n % 9 == 0:
        print(f'{n:<4}', end="")
        count += 1
        sum += n
        if count % 10 == 0: print()
print()
print(count)
print(sum)
