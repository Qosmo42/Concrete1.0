# 更快的解法: math.gcd() 是取得最大公因數的函式
# gcd = Greatest Common Divisor
import math
x, y = eval(input())
def compute(x, y):
    return math.gcd(x, y)
print( compute(x, y) )
