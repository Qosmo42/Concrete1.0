import re

_NUMBER_RE = re.compile(r"^-?\d+$")
_OP_STARTERS = {"plus", "minus", "multiplied", "divided"}


def answer(question):
    if question == "What is?":
        raise ValueError("syntax error")
    if not question.startswith("What is "):
        raise ValueError("unknown operation")
    body = question[len("What is "):]
    if body.endswith("?"):
        body = body[:-1]
    body = body.strip()
    if not body:
        raise ValueError("syntax error")

    tokens = body.split()
    # Parse left-to-right: number (op number)*
    pos = 0

    def parse_number():
        nonlocal pos
        if pos >= len(tokens):
            raise ValueError("syntax error")
        tok = tokens[pos]
        if _NUMBER_RE.match(tok):
            pos += 1
            return int(tok)
        if tok in _OP_STARTERS:
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = parse_number()

    while pos < len(tokens):
        tok = tokens[pos]
        if tok == "plus":
            pos += 1
            operand = parse_number()
            result = result + operand
        elif tok == "minus":
            pos += 1
            operand = parse_number()
            result = result - operand
        elif tok == "multiplied":
            if pos + 1 >= len(tokens) or tokens[pos + 1] != "by":
                raise ValueError("syntax error")
            pos += 2
            operand = parse_number()
            result = result * operand
        elif tok == "divided":
            if pos + 1 >= len(tokens) or tokens[pos + 1] != "by":
                raise ValueError("syntax error")
            pos += 2
            operand = parse_number()
            if operand == 0:
                raise ValueError("syntax error")
            q = abs(result) // abs(operand)
            result = q if (result < 0) == (operand < 0) else -q
        elif _NUMBER_RE.match(tok):
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

    return result
