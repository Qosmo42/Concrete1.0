# a 是 amount, r 是 rate，m 是 month
a = eval(input())
r = eval(input())
m = eval(input())
print('Month \t  Amount')
for i in range(1, m + 1):
    a += a * r / 1200
    print(f'{i:>3} \t {a:.2f}')
