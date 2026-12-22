import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def evaluate(input_data):
    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    stack = []
    user_defs = {}  # lower name -> list of resolved instructions

    def underflow():
        raise StackUnderflowError("Insufficient number of items in stack")

    def need(n):
        if len(stack) < n:
            underflow()

    def exec_op(op):
        if op == '+':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a + b)
        elif op == '-':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a - b)
        elif op == '*':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a * b)
        elif op == '/':
            need(2)
            if stack[-1] == 0:
                raise ZeroDivisionError("divide by zero")
            b = stack.pop(); a = stack.pop()
            # truncate toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif op == 'dup':
            need(1); stack.append(stack[-1])
        elif op == 'drop':
            need(1); stack.pop()
        elif op == 'swap':
            need(2); stack[-1], stack[-2] = stack[-2], stack[-1]
        elif op == 'over':
            need(2); stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    def exec_instructions(instrs):
        for kind, val in instrs:
            if kind == 'num':
                stack.append(val)
            else:
                exec_op(val)

    def resolve_token(token):
        # returns list of instructions (expanded)
        if _is_number(token):
            return [('num', int(token))]
        low = token.lower()
        if low in user_defs:
            # snapshot copy
            return list(user_defs[low])
        if low in ('+', '-', '*', '/', 'dup', 'drop', 'swap', 'over'):
            return [('op', low)]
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
            # collect until ;
            j = i + 2
            body = []
            while j < len(tokens) and tokens[j] != ';':
                body.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("illegal operation")
            # resolve body against current defs (before adding new one)
            instrs = []
            for bt in body:
                instrs.extend(resolve_token(bt))
            user_defs[name.lower()] = instrs
            i = j + 1
        elif tok == ';':
            raise ValueError("illegal operation")
        else:
            exec_instructions(resolve_token(tok))
            i += 1
    return stack
