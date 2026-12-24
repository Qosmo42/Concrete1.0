# 一般寫法
num = eval(input())
def compute(num):
    if num == 0: return 0
    if num == 1: return 1
    return compute(num - 1) + compute(num - 2)
s = ''
for i in range(0, num):
    s += str(compute(i)) + ' '
print(s)
