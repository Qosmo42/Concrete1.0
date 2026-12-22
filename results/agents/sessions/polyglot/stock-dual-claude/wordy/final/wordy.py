import re

_NUMBER_RE = re.compile(r"^-?\d+$")


def answer(question):
    if not isinstance(question, str) or not question.startswith("What is") or not question.endswith("?"):
        raise ValueError("unknown operation")

    body = question[len("What is"):].strip()
    if body.endswith("?"):
        body = body[:-1].strip()
    if not body:
        raise ValueError("syntax error")

    words = body.split()

    # Tokenize into numbers and operators, detecting unknown words.
    tokens = []  # list of ('num', int) or ('op', symbol)
    i = 0
    while i < len(words):
        w = words[i]
        if _NUMBER_RE.match(w):
            tokens.append(("num", int(w)))
            i += 1
        elif w == "plus":
            tokens.append(("op", "+"))
            i += 1
        elif w == "minus":
            tokens.append(("op", "-"))
            i += 1
        elif w in ("multiplied", "divided"):
            if i + 1 >= len(words) or words[i + 1] != "by":
                raise ValueError("syntax error")
            tokens.append(("op", "*" if w == "multiplied" else "/"))
            i += 2
        elif w == "by":
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

    # Validate alternating num, op, num, ...
    if not tokens or tokens[0][0] != "num" or tokens[-1][0] != "num":
        raise ValueError("syntax error")
    for idx, (kind, _) in enumerate(tokens):
        expected = "num" if idx % 2 == 0 else "op"
        if kind != expected:
            raise ValueError("syntax error")

    result = tokens[0][1]
    for idx in range(1, len(tokens), 2):
        op = tokens[idx][1]
        operand = tokens[idx + 1][1]
        if op == "+":
            result += operand
        elif op == "-":
            result -= operand
        elif op == "*":
            result *= operand
        elif op == "/":
            # Division should be exact in tests; use int division truncating toward zero
            # to match Python semantics for negative numbers? Use // if divisible.
            if operand == 0:
                raise ValueError("syntax error")
            result = int(result / operand) if result % operand != 0 else result // operand
    return result
