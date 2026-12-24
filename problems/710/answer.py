d = dict()
while True:
    key = input('Key: ')
    if key == 'end': break
    value = input('Value: ')
    d[key] = value
k = input('Search key: ')
print(k in d)
