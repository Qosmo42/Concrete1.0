x = eval(input())
def compute(x):
    if x <= 1: return 'Not Prime'
    result = 'Prime'
    for i in range(2, x):
        if x % i == 0: 
            result = 'Not Prime'
            break
    return result
print( compute(x) )
