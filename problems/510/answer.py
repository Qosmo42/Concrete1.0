# 簡易寫法
num = eval(input())
def compute(num):
    l = [0,1]
    if num > 2:
        for i in range(num-2): 
            l.append(l[-2] + l[-1])
    return l

l = compute(num)
for n in l:
    print(n, end=" ")
