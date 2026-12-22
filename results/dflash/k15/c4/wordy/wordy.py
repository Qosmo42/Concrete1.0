import re

_NUMBER_RE = re.compile(r"^-?\d+$")
_SINGLE_OPS = {"plus", "minus"}
_DOUBLE_OPS = {"multiplied", "divided"}


def answer(question):
    if not question.startswith("What is"):
        raise ValueError("unknown operation")
    body = question[len("What is"):].strip()
    if body.endswith("?"):
        body = body[:-1].strip()
    if not body:
        raise ValueError("syntax error")

    tokens = body.split()
    pos = 0

    def parse_number():
        nonlocal pos
        if pos >= len(tokens):
            raise ValueError("syntax error")
        tok = tokens[pos]
        if _NUMBER_RE.match(tok):
            pos += 1
            return int(tok)
        if tok in _SINGLE_OPS or tok in _DOUBLE_OPS:
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = parse_number()

    while pos < len(tokens):
        tok = tokens[pos]
        if tok in _SINGLE_OPS:
            op = tok
            pos += 1
        elif tok in _DOUBLE_OPS:
            if pos + 1 >= len(tokens) or tokens[pos + 1] != "by":
                raise ValueError("syntax error")
            op = tok
            pos += 2
        elif _NUMBER_RE.match(tok):
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

        operand = parse_number()

        if op == "plus":
            result += operand
        elif op == "minus":
            result -= operand
        elif op == "multiplied":
            result *= operand
        elif op == "divided":
            result = int(result / operand)

    return result
