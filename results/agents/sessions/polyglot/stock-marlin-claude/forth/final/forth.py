import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def _underflow():
    raise StackUnderflowError("Insufficient number of items in stack")

def evaluate(input_data):
    tokens = " ".join(input_data).split()
    # user-defined words: upper name -> list of tokens (expanded at definition time)
    user_words = {}
    stack = []

    def execute_token(token):
        # token is uppercased word or number string
        if _is_number(token):
            stack.append(int(token))
            return
        if token in user_words:
            for t in user_words[token]:
                execute_token(t)
            return
        if token == "+":
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a + b)
        elif token == "-":
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a - b)
        elif token == "*":
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a * b)
        elif token == "/":
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif token == "DUP":
            if len(stack) < 1: _underflow()
            stack.append(stack[-1])
        elif token == "DROP":
            if len(stack) < 1: _underflow()
            stack.pop()
        elif token == "SWAP":
            if len(stack) < 2: _underflow()
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif token == "OVER":
            if len(stack) < 2: _underflow()
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    i = 0
    while i < len(tokens):
        raw = tokens[i]
        if raw == ":":
            if i + 1 >= len(tokens):
                raise ValueError("illegal operation")
            name_raw = tokens[i+1]
            if _is_number(name_raw):
                raise ValueError("illegal operation")
            name = name_raw.upper()
            # collect until ;
            j = i + 2
            body_raw = []
            while j < len(tokens) and tokens[j] != ";":
                body_raw.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("illegal operation")
            # Expand user-defined words at definition time (snapshot)
            expanded = []
            for t in body_raw:
                if _is_number(t):
                    expanded.append(t)
                elif t.upper() in user_words:
                    expanded.extend(user_words[t.upper()])
                else:
                    expanded.append(t.upper())
            user_words[name] = expanded
            i = j + 1
        elif raw == ";":
            raise ValueError("illegal operation")
        else:
            execute_token(raw.upper() if not _is_number(raw) else raw)
            i += 1
    return stack
