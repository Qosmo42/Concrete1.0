with open("data.txt", "a", encoding="utf-8") as f:
    f.write('\n')
    for i in range(5):
        f.write(input() + '\n')
with open("data.txt", "r", encoding="utf-8") as f:
    print('Append completed!')
    print('Content of "data.txt":')
    print(f.read())
