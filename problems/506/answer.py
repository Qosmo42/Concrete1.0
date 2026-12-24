# 參考圖片: https://www.liveism.com/images/live-math-iconcept-online_600x315_i8142_6.jpg
a = eval(input())
b = eval(input())
c = eval(input())
def compute(a, b, c):
    check = b**2 - 4*a*c
    if check < 0: return 'Your equation has no root.'
    elif check == 0:
        return f'{-b / 2*a:.1f}'
    else:
        x1 = (-b + (b**2 - 4*a*c)**0.5) / (2*a)
        x2 = (-b - (b**2 - 4*a*c)**0.5) / (2*a)
        return f'{x1:.1f}, {x2:.1f}'
print( compute(a, b, c) )
