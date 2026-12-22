import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def evaluate(input_data):
    stack = []
    definitions = {}  # upper name -> list of tokens (expanded)

    def need(n):
        if len(stack) < n:
            raise StackUnderflowError("Insufficient number of items in stack")

    def execute_token(token):
        # numbers
        if _is_number(token):
            stack.append(int(token))
            return
        upper = token.upper()
        # user-defined takes precedence
        if upper in definitions:
            for t in definitions[upper]:
                execute_token(t)
            return
        if upper == '+':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a + b)
        elif upper == '-':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a - b)
        elif upper == '*':
            need(2); b = stack.pop(); a = stack.pop(); stack.append(a * b)
        elif upper == '/':
            need(2)
            b = stack.pop(); a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            stack.append(abs(a) // abs(b) * (1 if (a < 0) == (b < 0) else -1))
        elif upper == 'DUP':
            need(1); stack.append(stack[-1])
        elif upper == 'DROP':
            need(1); stack.pop()
        elif upper == 'SWAP':
            need(2); stack[-1], stack[-2] = stack[-2], stack[-1]
        elif upper == 'OVER':
            need(2); stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    tokens = []
    for item in input_data:
        tokens.extend(item.split())

    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token == ':':
            i += 1
            if i >= len(tokens):
                raise ValueError("undefined operation")
            name = tokens[i]; i += 1
            if _is_number(name):
                raise ValueError("illegal operation")
            body = []
            while i < len(tokens) and tokens[i] != ';':
                body.append(tokens[i]); i += 1
            if i < len(tokens):
                i += 1  # skip ;
            # Expand user-defined words at definition time (snapshot)
            expanded = []
            for t in body:
                if not _is_number(t) and t.upper() in definitions:
                    expanded.extend(definitions[t.upper()])
                else:
                    expanded.append(t)
            definitions[name.upper()] = expanded
        elif token == ';':
            i += 1
        else:
            execute_token(token)
            i += 1
    return stack
