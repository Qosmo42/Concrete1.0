def answer(question):
    if not isinstance(question, str) or not question.startswith("What is") or not question.endswith("?"):
        raise ValueError("unknown operation")
    inner = question[len("What is"): -1].strip()
    if not inner:
        raise ValueError("syntax error")
    tokens = inner.split()
    # Parse left to right
    def is_number(tok):
        try:
            int(tok)
            return True
        except ValueError:
            return False

    # First token must be number
    if not is_number(tokens[0]):
        # If it's a known/unknown word? e.g. "plus" -> syntax error per tests
        # Any non-number first -> syntax error (prefix notation)
        raise ValueError("syntax error")

    result = int(tokens[0])
    i = 1
    while i < len(tokens):
        # Expect operation
        op_token = tokens[i]
        if op_token in ("plus", "minus"):
            op = op_token
            i += 1
        elif op_token in ("multiplied", "divided"):
            # need "by"
            if i + 1 >= len(tokens) or tokens[i+1] != "by":
                raise ValueError("syntax error")
            op = op_token
            i += 2
        elif is_number(op_token):
            raise ValueError("syntax error")
        else:
            # unknown word as operation
            raise ValueError("unknown operation")
        # Expect number
        if i >= len(tokens):
            raise ValueError("syntax error")
        if not is_number(tokens[i]):
            # If it's an operation word, syntax error; if unknown word? 
            # e.g. "7 plus multiplied" -> syntax error (tested)
            # Unknown word in operand position likely syntax error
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
            # integer division; tests use exact division
            result = int(result / operand) if operand != 0 else (_ for _ in ()).throw(ZeroDivisionError("division by zero"))
            # Use // but careful with negative exact division: // works for exact
            # Actually above int() truncates toward zero, // floors; for exact both same.
    return result
