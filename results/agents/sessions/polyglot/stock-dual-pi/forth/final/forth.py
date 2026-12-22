import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')
_BUILTINS = {'+', '-', '*', '/', 'dup', 'drop', 'swap', 'over'}

def _is_number(tok):
    return bool(_NUMBER_RE.match(tok))

def _underflow():
    raise StackUnderflowError("Insufficient number of items in stack")

def evaluate(input_data):
    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    stack = []
    # user definitions: name (lower) -> list of resolved tokens (numbers as int? keep string, builtins lower, expanded user defs flattened)
    definitions = {}

    def execute_token(tok):
        # tok is resolved: number string, builtin lower, or ??? user defs already expanded at definition time, so no user names remain
        if _is_number(tok):
            stack.append(int(tok))
            return
        low = tok.lower()
        if low == '+':
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a + b)
        elif low == '-':
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a - b)
        elif low == '*':
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop(); stack.append(a * b)
        elif low == '/':
            if len(stack) < 2: _underflow()
            b = stack.pop(); a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif low == 'dup':
            if len(stack) < 1: _underflow()
            stack.append(stack[-1])
        elif low == 'drop':
            if len(stack) < 1: _underflow()
            stack.pop()
        elif low == 'swap':
            if len(stack) < 2: _underflow()
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif low == 'over':
            if len(stack) < 2: _underflow()
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == ':':
            if i + 1 >= len(tokens):
                raise ValueError("illegal operation")
            name = tokens[i+1]
            if _is_number(name):
                raise ValueError("illegal operation")
            # collect body until ;
            body = []
            j = i + 2
            while j < len(tokens) and tokens[j] != ';':
                body.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("illegal operation")
            # resolve body against current definitions (snapshot)
            resolved = []
            for bt in body:
                if _is_number(bt):
                    resolved.append(bt)
                elif bt.lower() in definitions:
                    resolved.extend(definitions[bt.lower()])
                elif bt.lower() in _BUILTINS:
                    resolved.append(bt.lower())
                else:
                    raise ValueError("undefined operation")
            definitions[name.lower()] = resolved
            i = j + 1
        elif tok == ';':
            raise ValueError("illegal operation")
        elif _is_number(tok):
            stack.append(int(tok))
            i += 1
        elif tok.lower() in definitions:
            for rt in definitions[tok.lower()]:
                execute_token(rt)
            i += 1
        elif tok.lower() in _BUILTINS:
            execute_token(tok)
            i += 1
        else:
            raise ValueError("undefined operation")
    return stack
