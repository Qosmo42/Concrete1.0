def answer(question):
    if not question.startswith("What is"):
        raise ValueError("unknown operation")
    if not question.endswith("?"):
        raise ValueError("syntax error")
    body = question[len("What is"):-1].strip()
    if not body:
        raise ValueError("syntax error")
    tokens = body.split()
    if not tokens:
        raise ValueError("syntax error")

    ops = {"plus": "+", "minus": "-"}
    multi_ops = {"multiplied": "*", "divided": "/"}

    def parse_number(idx):
        if idx >= len(tokens):
            raise ValueError("syntax error")
        tok = tokens[idx]
        if tok in ops or tok in multi_ops or tok == "by":
            raise ValueError("syntax error")
        try:
            return int(tok), idx + 1
        except ValueError:
            raise ValueError("unknown operation")

    result, idx = parse_number(0)

    while idx < len(tokens):
        tok = tokens[idx]
        if tok in ops:
            op = ops[tok]
            idx += 1
        elif tok in multi_ops:
            if idx + 1 >= len(tokens) or tokens[idx + 1] != "by":
                raise ValueError("syntax error")
            op = multi_ops[tok]
            idx += 2
        elif tok == "by":
            raise ValueError("syntax error")
        else:
            # A number here means two numbers in a row; a word means unknown op
            if tok.lstrip("-").isdigit():
                raise ValueError("syntax error")
            raise ValueError("unknown operation")
        operand, idx = parse_number(idx)
        if op == "+":
            result += operand
        elif op == "-":
            result -= operand
        elif op == "*":
            result *= operand
        elif op == "/":
            if operand == 0:
                raise ValueError("syntax error")
            # truncating integer division
            q = abs(result) // abs(operand)
            if (result < 0) != (operand < 0):
                q = -q
            result = q
    return result
