# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 1
# Question: 1.2 - Text Forensics & Password Policy Auditor

text = input("Enter a paragraph: ")
pwd = input("Enter a candidate password: ")

words = text.split()
clean = [w.strip(".,!?;:\"'()").lower() for w in words]
# a sentence ends at . ! ? followed by a space/end (so "a@b.com" is not split)
sentence_count = sum(c in ".!?" and (i + 1 == len(text) or text[i + 1].isspace())
                     for i, c in enumerate(text))
if text.strip() and text.rstrip()[-1] not in ".!?":
    sentence_count += 1

upper = sum(c.isupper() for c in text)
lower = sum(c.islower() for c in text)
digits = sum(c.isdigit() for c in text)
spaces = sum(c.isspace() for c in text)
special = len(text) - upper - lower - digits - spaces

palindromes = sorted({w for w in clean if len(w) > 1 and w == w[::-1]})
reversed_words = " ".join(w[::-1] for w in words)


def mask(word):
    w = word.strip(",;")
    if "@" in w:                                   # email masking
        local, domain = w.split("@", 1)
        return local[0] + "*" * (len(local) - 1) + "@" + domain
    if w.isdigit() and len(w) >= 10:               # phone masking
        return "*" * (len(w) - 4) + w[-4:]
    return word


masked = " ".join(mask(w) for w in words)

print("\n===== TEXT REPORT =====")
print("Word count      :", len(words))
print("Sentence count  :", sentence_count)
print(f"Uppercase: {upper} | Lowercase: {lower} | Digits: {digits} | Special: {special} | Spaces: {spaces}")
print("Palindrome words:", palindromes if palindromes else "None")
print("Reversed words  :", reversed_words)
print("Masked preview  :", masked)

rules = [
    ("Length >= 10", len(pwd) >= 10),
    ("Has upper & lower case", any(c.isupper() for c in pwd) and any(c.islower() for c in pwd)),
    ("Has a digit", any(c.isdigit() for c in pwd)),
    ("Has a symbol", any(not c.isalnum() and not c.isspace() for c in pwd)),
    ("No spaces", " " not in pwd),
]
score = sum(ok for _, ok in rules)

print("\n===== PASSWORD AUDIT =====")
for name, ok in rules:
    print(f"{'PASS' if ok else 'FAIL'} - {name}")
level = "Weak" if score <= 2 else "Medium" if score <= 4 else "Strong"
print(f"Strength score: {score}/5 ({level})")
