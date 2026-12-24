s = input()
c = input()
def compute(s, c):
    return s.count(c)
print(f'{c} occurs {compute(s, c)} time(s)')
