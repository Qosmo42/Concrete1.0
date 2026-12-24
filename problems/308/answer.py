n = eval(input())
for i in range(n):
    sum = 0
    num = input()
    for char in num:
        sum += int(char)
    print(f'Sum of all digits of {num} is {sum}')
