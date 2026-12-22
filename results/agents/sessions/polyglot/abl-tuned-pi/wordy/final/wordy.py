def answer(question):
    if not question.startswith("What is "):
        # "What is?" has no trailing space content; treat as syntax error
        if question == "What is?":
            raise ValueError("syntax error")
        raise ValueError("unknown operation")
    if not question.endswith("?"):
        raise ValueError("syntax error")
    body = question[len("What is "):-1].strip()
    if not body:
        raise ValueError("syntax error")
    tokens = body.split()

    def is_number(tok):
        try:
            int(tok)
            return True
        except ValueError:
            return False

    ops_single = {"plus", "minus"}
    ops_double = {"multiplied", "divided"}

    # Expect number
    if not is_number(tokens[0]):
        # Leading operation or other word -> syntax error for known ops, else unknown
        if tokens[0] in ops_single or tokens[0] in ops_double or tokens[0] == "by":
            raise ValueError("syntax error")
        raise ValueError("unknown operation")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        # Expect operation
        tok = tokens[i]
        if is_number(tok):
            raise ValueError("syntax error")
        if tok in ops_single:
            op = tok
            i += 1
        elif tok in ops_double:
            if i + 1 >= len(tokens) or tokens[i + 1] != "by":
                raise ValueError("syntax error")
            op = tok
            i += 2
        elif tok == "by":
            raise ValueError("syntax error")
        else:
            raise ValueError("unknown operation")
        # Expect number
        if i >= len(tokens):
            raise ValueError("syntax error")
        if not is_number(tokens[i]):
            raise ValueError("syntax error")
        operand = int(tokens[i])
        i += 1
        if op == "plus":
            result += operand
        elif op == "minus":
            result -= operand
        elif op == "multiplied":
            result *= operand
        elif op == "divided":
            result = result // operand if result % operand == 0 else int(result / operand)
    return result
