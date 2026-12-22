def answer(question):
    if not question.endswith("?"):
        raise ValueError("syntax error")
    q = question[:-1].strip()
    if not q.startswith("What is"):
        raise ValueError("unknown operation")
    rest = q[len("What is"):].strip()
    if not rest:
        raise ValueError("syntax error")
    tokens = rest.split()
    if not tokens:
        raise ValueError("syntax error")

    def is_number(tok):
        try:
            int(tok)
            return True
        except ValueError:
            return False

    known_ops = {"plus", "minus", "multiplied", "divided"}

    # First token must be a number
    if not is_number(tokens[0]):
        if tokens[0] in known_ops:
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        # Expect operation
        tok = tokens[i]
        if is_number(tok):
            raise ValueError("syntax error")
        if tok == "plus":
            op = "+"
            i += 1
        elif tok == "minus":
            op = "-"
            i += 1
        elif tok in ("multiplied", "divided"):
            if i + 1 >= len(tokens) or tokens[i + 1] != "by":
                raise ValueError("syntax error")
            op = "*" if tok == "multiplied" else "/"
            i += 2
        elif tok in known_ops:
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")
        # Expect operand
        if i >= len(tokens):
            raise ValueError("syntax error")
        if not is_number(tokens[i]):
            if tokens[i] in known_ops or tokens[i] == "by":
                raise ValueError("syntax error")
            raise ValueError("unknown operation")
        operand = int(tokens[i])
        i += 1
        if op == "+":
            result += operand
        elif op == "-":
            result -= operand
        elif op == "*":
            result *= operand
        elif op == "/":
            if operand == 0:
                raise ValueError("syntax error")
            result = int(result / operand)
    return result
