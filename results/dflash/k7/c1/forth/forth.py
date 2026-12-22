import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def _require(stack, n):
    if len(stack) < n:
        raise StackUnderflowError("Insufficient number of items in stack")

def _div(a, b):
    if b == 0:
        raise ZeroDivisionError("divide by zero")
    # trunc toward zero
    q = abs(a) // abs(b)
    if (a < 0) != (b < 0):
        q = -q
    return q

def evaluate(input_data):
    stack = []
    # user definitions: upper name -> list of resolved tokens
    # resolved token: ('num', int) or ('builtin', upper_name)
    definitions = {}

    def execute_resolved(resolved):
        for kind, val in resolved:
            if kind == 'num':
                stack.append(val)
            else:
                _exec_builtin(val)

    def _exec_builtin(name):
        if name == '+':
            _require(stack, 2)
            b = stack.pop(); a = stack.pop()
            stack.append(a + b)
        elif name == '-':
            _require(stack, 2)
            b = stack.pop(); a = stack.pop()
            stack.append(a - b)
        elif name == '*':
            _require(stack, 2)
            b = stack.pop(); a = stack.pop()
            stack.append(a * b)
        elif name == '/':
            _require(stack, 2)
            b = stack.pop(); a = stack.pop()
            stack.append(_div(a, b))
        elif name == 'DUP':
            _require(stack, 1)
            stack.append(stack[-1])
        elif name == 'DROP':
            _require(stack, 1)
            stack.pop()
        elif name == 'SWAP':
            _require(stack, 2)
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif name == 'OVER':
            _require(stack, 2)
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    builtins = {'+', '-', '*', '/', 'DUP', 'DROP', 'SWAP', 'OVER'}

    # Flatten all input into token stream, preserving order
    tokens = []
    for chunk in input_data:
        tokens.extend(chunk.split())

    i = 0
    while i < len(tokens):
        token = tokens[i]
        upper = token.upper()
        if upper == ':':
            # definition
            if i + 1 >= len(tokens):
                raise ValueError("illegal operation")
            name_token = tokens[i+1]
            if _is_number(name_token):
                raise ValueError("illegal operation")
            name = name_token.upper()
            # collect until ;
            j = i + 2
            body_tokens = []
            while j < len(tokens) and tokens[j] != ';':
                body_tokens.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("illegal operation")
            # Resolve body at definition time (snapshot)
            resolved = []
            for bt in body_tokens:
                if _is_number(bt):
                    resolved.append(('num', int(bt)))
                elif bt.upper() in definitions:
                    # expand previous definition (snapshot)
                    resolved.extend(definitions[bt.upper()])
                elif bt.upper() in builtins:
                    resolved.append(('builtin', bt.upper()))
                else:
                    raise ValueError("undefined operation")
            definitions[name] = resolved
            i = j + 1
            continue
        elif upper == ';':
            # stray ; - treat as illegal? ignore? Raise ValueError
            raise ValueError("illegal operation")
        elif _is_number(token):
            stack.append(int(token))
        elif upper in definitions:
            execute_resolved(definitions[upper])
        elif upper in builtins:
            _exec_builtin(upper)
        else:
            raise ValueError("undefined operation")
        i += 1

    return stack
