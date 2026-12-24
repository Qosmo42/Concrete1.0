n = eval(input())
for i in range(n):
    s = input()
    s = set(s.lower().replace(' ', ''))
    if len(s) >= 26:
        print('True')
    else:
        print('False')
