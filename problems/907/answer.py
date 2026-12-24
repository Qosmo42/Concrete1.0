file = input()
count_line = 0
count_word = 0
count_char = 0
with open(file, "r", encoding="utf-8") as f:
    for line in f:
        count_line += 1
        count_word += len(line.split(' '))
        count_char += len(line.replace(' ', '').replace('\n', ''))
print(f'{count_line} line(s)')
print(f'{count_word} word(s)')
print(f'{count_char} character(s)')
