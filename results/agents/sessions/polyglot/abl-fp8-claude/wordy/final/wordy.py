import re

_NUMBER_RE = re.compile(r"^-?\d+$")
_SINGLE_OPS = {"plus": "+", "minus": "-"}
_DOUBLE_OPS = {"multiplied": "*", "divided": "/"}


def answer(question):
    if not question.startswith("What is"):
        raise ValueError("unknown operation")
    body = question[len("What is"):].lstrip()
    if body.endswith("?"):
        body = body[:-1]
    else:
        raise ValueError("syntax error")
    tokens = body.split()
    if not tokens:
        raise ValueError("syntax error")

    # Parse left-to-right: number (op number)*
    result = None
    i = 0
    expect_number = True
    pending_op = None

    while i < len(tokens):
        token = tokens[i]
        if expect_number:
            if _NUMBER_RE.match(token):
                value = int(token)
                if result is None:
                    result = value
                else:
                    if pending_op == "+":
                        result += value
                    elif pending_op == "-":
                        result -= value
                    elif pending_op == "*":
                        result *= value
                    elif pending_op == "/":
                        result = int(result / value)
                pending_op = None
                expect_number = False
                i += 1
            elif token in _SINGLE_OPS or token in _DOUBLE_OPS:
                raise ValueError("syntax error")
            else:
                # A word where a number is expected: if it's a known
                # operation handled above it's syntax; otherwise unknown.
                raise ValueError("syntax error")
        else:
            # Expect an operation
            if token in _SINGLE_OPS:
                pending_op = _SINGLE_OPS[token]
                expect_number = True
                i += 1
            elif token in _DOUBLE_OPS:
                if i + 1 < len(tokens) and tokens[i + 1] == "by":
                    pending_op = _DOUBLE_OPS[token]
                    expect_number = True
                    i += 2
                else:
                    raise ValueError("syntax error")
            elif _NUMBER_RE.match(token):
                raise ValueError("syntax error")
            else:
                raise ValueError("unknown operation")

    if expect_number:
        # Ended after an operation, missing operand
        raise ValueError("syntax error")
    return result
