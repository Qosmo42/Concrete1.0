import re

class StackUnderflowError(Exception):
    pass

_BUILTINS = {"+", "-", "*", "/", "DUP", "DROP", "SWAP", "OVER"}
_NUM_RE = re.compile(r"^-?\d+$")

def _is_number(tok):
    return bool(_NUM_RE.match(tok))

def _underflow():
    raise StackUnderflowError("Insufficient number of items in stack")

def _exec_op(op, stack):
    if op in ("+", "-", "*", "/"):
        if len(stack) < 2:
            _underflow()
        b = stack.pop(); a = stack.pop()
        if op == "+":
            stack.append(a + b)
        elif op == "-":
            stack.append(a - b)
        elif op == "*":
            stack.append(a * b)
        else:
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
    elif op == "DUP":
        if len(stack) < 1:
            _underflow()
        stack.append(stack[-1])
    elif op == "DROP":
        if len(stack) < 1:
            _underflow()
        stack.pop()
    elif op == "SWAP":
        if len(stack) < 2:
            _underflow()
        stack[-1], stack[-2] = stack[-2], stack[-1]
    elif op == "OVER":
        if len(stack) < 2:
            _underflow()
        stack.append(stack[-2])

def _exec_body(body, stack):
    for kind, val in body:
        if kind == "num":
            stack.append(val)
        else:
            _exec_op(val, stack)

def evaluate(input_data):
    tokens = []
    for chunk in input_data:
        tokens.extend(chunk.split())
    stack = []
    definitions = {}  # upper name -> flat body list
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == ":":
            i += 1
            if i >= len(tokens):
                raise ValueError("undefined operation")
            name = tokens[i]; i += 1
            if _is_number(name):
                # consume until ; to keep? raise immediately
                raise ValueError("illegal operation")
            body = []
            while i < len(tokens) and tokens[i] != ";":
                t = tokens[i]; i += 1
                if _is_number(t):
                    body.append(("num", int(t)))
                elif t.upper() in definitions:
                    body.extend(definitions[t.upper()])
                elif t.upper() in _BUILTINS:
                    body.append(("op", t.upper()))
                else:
                    raise ValueError("undefined operation")
            # consume ;
            if i < len(tokens):
                i += 1
            definitions[name.upper()] = body
        elif tok == ";":
            i += 1
        elif _is_number(tok):
            stack.append(int(tok)); i += 1
        elif tok.upper() in definitions:
            _exec_body(definitions[tok.upper()], stack); i += 1
        elif tok.upper() in _BUILTINS:
            _exec_op(tok.upper(), stack); i += 1
        else:
            raise ValueError("undefined operation")
    return stack
