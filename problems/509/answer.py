# 基本的運算思維
x, y = eval(input())
m, n = eval(input())
q = y * n
p = x * n + y * m
def compute(p, q):
    while q != 0:
        tmp = q
        q = p % q
        p = tmp
    return p
gcd = compute(p, q)
print( f'{x}/{y} + {m}/{n} = {p / gcd:.0f}/{ q / gcd:.0f}' )
