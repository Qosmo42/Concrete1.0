# 基本的運算思維
x, y = eval(input())
def compute(x, y):
    while y != 0:
        tmp = y
        y = x % y
        x = tmp
    return x
print( compute(x, y) )
