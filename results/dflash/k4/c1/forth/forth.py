import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def _underflow():
    raise StackUnderflowError("Insufficient number of items in stack")

def evaluate(input_data):
    stack = []
    # user definitions: name (upper) -> list of expanded tokens (numbers as int? store strings upper for builtins, numbers as int marker)
    # Store as list of tuples: ('num', int) or ('word', UPPER)
    definitions = {}

    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    i = 0
    while i < len(tokens):
        token = tokens[i]
        upper = token.upper()
        if upper == ':':
            # definition
            i += 1
            if i >= len(tokens):
                break
            name_token = tokens[i]
            i += 1
            name = name_token.upper()
            if _is_number(name_token):
                raise ValueError("illegal operation")
            body_tokens = []
            while i < len(tokens) and tokens[i] != ';':
                body_tokens.append(tokens[i])
                i += 1
            if i < len(tokens) and tokens[i] == ';':
                i += 1
            # Expand body using current definitions / builtins
            expanded = []
            for bt in body_tokens:
                if _is_number(bt):
                    expanded.append(('num', int(bt)))
                elif bt.upper() in definitions:
                    expanded.extend(definitions[bt.upper()])
                elif bt.upper() in ('+', '-', '*', '/', 'DUP', 'DROP', 'SWAP', 'OVER'):
                    expanded.append(('word', bt.upper()))
                else:
                    raise ValueError("undefined operation")
            definitions[name] = expanded
            continue
        elif upper == ';':
            # stray ; ignore?
            i += 1
            continue
        else:
            # execute single token
            if _is_number(token):
                stack.append(int(token))
            elif upper in definitions:
                # execute expanded
                for kind, val in definitions[upper]:
                    if kind == 'num':
                        stack.append(val)
                    else:
                        _exec_builtin(val, stack)
            elif upper in ('+', '-', '*', '/', 'DUP', 'DROP', 'SWAP', 'OVER'):
                _exec_builtin(upper, stack)
            else:
                raise ValueError("undefined operation")
            i += 1
    return stack

def _exec_builtin(word, stack):
    if word == 'DUP':
        if len(stack) < 1:
            _underflow()
        stack.append(stack[-1])
    elif word == 'DROP':
        if len(stack) < 1:
            _underflow()
        stack.pop()
    elif word == 'SWAP':
        if len(stack) < 2:
            _underflow()
        stack[-1], stack[-2] = stack[-2], stack[-1]
    elif word == 'OVER':
        if len(stack) < 2:
            _underflow()
        stack.append(stack[-2])
    elif word in ('+', '-', '*', '/'):
        if len(stack) < 2:
            _underflow()
        b = stack.pop()
        a = stack.pop()
        if word == '+':
            stack.append(a + b)
        elif word == '-':
            stack.append(a - b)
        elif word == '*':
            stack.append(a * b)
        elif word == '/':
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
