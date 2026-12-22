import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')
_BUILTINS = {'+', '-', '*', '/', 'DUP', 'DROP', 'SWAP', 'OVER'}

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def _underflow():
    raise StackUnderflowError("Insufficient number of items in stack")

def evaluate(input_data):
    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    stack = []
    definitions = {}  # upper name -> expanded list of tokens (numbers or builtin/word names upper)

    def execute_token(token):
        # token is uppercased word or number string
        if _is_number(token):
            stack.append(int(token))
            return
        if token in definitions:
            for t in definitions[token]:
                execute_token(t)
            return
        if token == '+':
            if len(stack) < 2: _underflow()
            b, a = stack.pop(), stack.pop()
            stack.append(a + b)
        elif token == '-':
            if len(stack) < 2: _underflow()
            b, a = stack.pop(), stack.pop()
            stack.append(a - b)
        elif token == '*':
            if len(stack) < 2: _underflow()
            b, a = stack.pop(), stack.pop()
            stack.append(a * b)
        elif token == '/':
            if len(stack) < 2: _underflow()
            b, a = stack.pop(), stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif token == 'DUP':
            if len(stack) < 1: _underflow()
            stack.append(stack[-1])
        elif token == 'DROP':
            if len(stack) < 1: _underflow()
            stack.pop()
        elif token == 'SWAP':
            if len(stack) < 2: _underflow()
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif token == 'OVER':
            if len(stack) < 2: _underflow()
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    i = 0
    while i < len(tokens):
        raw = tokens[i]
        upper = raw.upper()
        if upper == ':':
            if i + 1 >= len(tokens):
                raise ValueError("illegal operation")
            name_raw = tokens[i + 1]
            name = name_raw.upper()
            if _is_number(name_raw):
                raise ValueError("illegal operation")
            # collect until ;
            j = i + 2
            body = []
            while j < len(tokens) and tokens[j].upper() != ';':
                body.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("illegal operation")
            # Expand user-defined words using current definitions
            expanded = []
            for t in body:
                if _is_number(t):
                    expanded.append(t)
                elif t.upper() in definitions:
                    expanded.extend(definitions[t.upper()])
                else:
                    expanded.append(t.upper())
            definitions[name] = expanded
            i = j + 1
            continue
        elif upper == ';':
            # stray ; ignore? treat as illegal? Not tested
            i += 1
            continue
        else:
            execute_token(upper if not _is_number(raw) else raw)
            i += 1
    return stack
