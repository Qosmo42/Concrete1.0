s = input()
a = len(s)
b = s.isalnum()
c = 0
for char in s:
    if char.isupper(): c = 1
if a >= 8 and b == True and c == 1:
    print('Valid password')
else:
    print('Invalid password')
