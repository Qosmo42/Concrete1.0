file = input()
n = eval(input())
with open(file, "r", encoding="utf-8") as f:
    content = f.read()
    content = content.replace('\n', ' ')
    l_word = content.split(' ')
    s_word = sorted(set(l_word))
    for word in s_word:
        if l_word.count(word) == n:
            print(word)
