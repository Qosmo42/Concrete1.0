import re

_NUMBER_RE = re.compile(r"^-?\d+$")
_SINGLE_OPS = {"plus": lambda a, b: a + b, "minus": lambda a, b: a - b}
_DOUBLE_OPS = {
    "multiplied": lambda a, b: a * b,
    "divided": lambda a, b: _div(a, b),
}


def _div(a, b):
    if b == 0:
        raise ValueError("syntax error")
    q = abs(a) // abs(b)
    return q if (a < 0) == (b < 0) else -q


def answer(question):
    if question == "What is?":
        raise ValueError("syntax error")
    if not question.startswith("What is "):
        raise ValueError("unknown operation")
    body = question[len("What is "):]
    if body.endswith("?"):
        body = body[:-1]
    else:
        raise ValueError("syntax error")
    tokens = body.split()
    if not tokens:
        raise ValueError("syntax error")

    # Expect a number first.
    if not _NUMBER_RE.match(tokens[0]):
        if tokens[0] in _SINGLE_OPS or tokens[0] in _DOUBLE_OPS:
            raise ValueError("syntax error")
        raise ValueError("unknown operation")
    result = int(tokens[0])
    i = 1

    while i < len(tokens):
        # Expect an operation.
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

        # Expect a number after the operation.
        if i >= len(tokens):
            raise ValueError("syntax error")
        if not _NUMBER_RE.match(tokens[i]):
            if tokens[i] in _SINGLE_OPS or tokens[i] in _DOUBLE_OPS:
                raise ValueError("syntax error")
            raise ValueError("unknown operation")
        result = op(result, int(tokens[i]))
        i += 1

    return result
