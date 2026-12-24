a = eval(input())
b = eval(input())
def compute(a, b):
    sum = 0
    for n in range(a, b + 1):
        sum += n
    return sum
print( compute(a, b) )
