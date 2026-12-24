a = eval(input())
sum = 0
for n in range(1, a+1):
    if n % 5 == 0:
        sum += n
print(sum)
