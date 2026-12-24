color_dict = dict()
while True:
    key = input('Key: ')
    if key == 'end': break
    value = input('Value: ')
    color_dict[key] = value
for k, v in sorted(color_dict.items()):
    print(f'{k}: {v}')
