def answer(question):
    if not question.startswith("What is"):
        raise ValueError("unknown operation")
    body = question[len("What is"):]
    if body.startswith(" "):
        body = body[1:]
    if body.endswith("?"):
        body = body[:-1]
    tokens = body.split()
    if not tokens:
        raise ValueError("syntax error")

    def is_number(tok):
        try:
            int(tok)
            return True
        except ValueError:
            return False

    def is_op_start(tok):
        return tok in ("plus", "minus", "multiplied", "divided")

    if not is_number(tokens[0]):
        if is_op_start(tokens[0]):
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        tok = tokens[i]
        if tok == "plus":
            op = "+"; i += 1
        elif tok == "minus":
            op = "-"; i += 1
        elif tok in ("multiplied", "divided"):
            if i + 1 >= len(tokens) or tokens[i + 1] != "by":
                raise ValueError("syntax error")
            op = "*" if tok == "multiplied" else "/"
            i += 2
        elif is_number(tok):
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")

        if i >= len(tokens):
            raise ValueError("syntax error")
        if not is_number(tokens[i]):
            if is_op_start(tokens[i]):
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
            q = abs(result) // abs(operand)
            if (result < 0) != (operand < 0):
                q = -q
            result = q
    return result
