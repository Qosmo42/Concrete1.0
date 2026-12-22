import re

_NUMBER_RE = re.compile(r"^-?\d+$")
_SINGLE_OPS = {"plus": "+", "minus": "-"}
_DOUBLE_OPS = {"multiplied": "*", "divided": "/"}


def answer(question):
    if not question.startswith("What is"):
        raise ValueError("unknown operation")
    body = question[len("What is"):].strip()
    if body.endswith("?"):
        body = body[:-1]
    tokens = body.split()
    if not tokens:
        raise ValueError("syntax error")

    if not _NUMBER_RE.match(tokens[0]):
        if tokens[0] in _SINGLE_OPS or tokens[0] in _DOUBLE_OPS:
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        token = tokens[i]
        if token in _SINGLE_OPS:
            op = _SINGLE_OPS[token]
            i += 1
        elif token in _DOUBLE_OPS:
            if i + 1 >= len(tokens) or tokens[i + 1] != "by":
                raise ValueError("syntax error")
            op = _DOUBLE_OPS[token]
            i += 2
        elif _NUMBER_RE.match(token):
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

        if i >= len(tokens) or not _NUMBER_RE.match(tokens[i]):
            raise ValueError("syntax error")
        operand = int(tokens[i])
        i += 1

        if op == "+":
            result += operand
        elif op == "-":
            result -= operand
        elif op == "*":
            result *= operand
        elif op == "/":
            # Truncate toward zero (tests use exact divisions)
            quotient = abs(result) // abs(operand)
            if (result < 0) != (operand < 0):
                quotient = -quotient
            result = quotient

    return result
