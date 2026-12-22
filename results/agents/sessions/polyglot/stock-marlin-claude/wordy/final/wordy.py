import re

_NUMBER_RE = re.compile(r"^-?\d+$")


def _is_number(token):
    return bool(_NUMBER_RE.match(token))


def _trunc_div(a, b):
    if b == 0:
        raise ValueError("syntax error")
    q = abs(a) // abs(b)
    return q if (a < 0) == (b < 0) else -q


def answer(question):
    if not isinstance(question, str) or not question.startswith("What is") or not question.endswith("?"):
        raise ValueError("unknown operation")

    inner = question[len("What is"):-1].strip()
    if not inner:
        raise ValueError("syntax error")

    tokens = inner.split()
    if not tokens:
        raise ValueError("syntax error")

    # Expect: number (op number)*
    if not _is_number(tokens[0]):
        raise ValueError("syntax error")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        op_token = tokens[i]
        if op_token == "plus":
            op = "+"
            i += 1
        elif op_token == "minus":
            op = "-"
            i += 1
        elif op_token in ("multiplied", "divided"):
            if i + 1 >= len(tokens) or tokens[i + 1] != "by":
                raise ValueError("syntax error")
            op = "*" if op_token == "multiplied" else "/"
            i += 2
        elif _is_number(op_token):
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

        if i >= len(tokens) or not _is_number(tokens[i]):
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
            result = _trunc_div(result, operand)

    return result
