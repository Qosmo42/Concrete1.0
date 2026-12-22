import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def evaluate(input_data):
    # Tokenize all inputs together
    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    stack = []
    # user-defined words: name (lowercase) -> list of expanded tokens (numbers/builtins/names)
    definitions = {}

    def require(n):
        if len(stack) < n:
            raise StackUnderflowError("Insufficient number of items in stack")

    def execute_token(token):
        # token already lowercased for words; numbers unaffected
        if _is_number(token):
            stack.append(int(token))
            return
        # user-defined first (can override builtins)
        if token in definitions:
            for t in definitions[token]:
                execute_token(t)
            return
        if token == '+':
            require(2)
            b = stack.pop(); a = stack.pop()
            stack.append(a + b)
        elif token == '-':
            require(2)
            b = stack.pop(); a = stack.pop()
            stack.append(a - b)
        elif token == '*':
            require(2)
            b = stack.pop(); a = stack.pop()
            stack.append(a * b)
        elif token == '/':
            require(2)
            b = stack.pop(); a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif token == 'dup':
            require(1)
            stack.append(stack[-1])
        elif token == 'drop':
            require(1)
            stack.pop()
        elif token == 'swap':
            require(2)
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif token == 'over':
            require(2)
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    i = 0
    while i < len(tokens):
        raw = tokens[i]
        token = raw.lower()
        if token == ':':
            # definition
            if i + 1 >= len(tokens):
                raise ValueError("undefined operation")
            name = tokens[i+1].lower()
            if _is_number(name):
                raise ValueError("illegal operation")
            # collect body until ';'
            body = []
            j = i + 2
            while j < len(tokens) and tokens[j].lower() != ';':
                body.append(tokens[j].lower())
                j += 1
            if j >= len(tokens):
                raise ValueError("undefined operation")
            # Expand user-defined words using current definitions (snapshot)
            expanded = []
            for t in body:
                if t in definitions:
                    expanded.extend(definitions[t])
                else:
                    expanded.append(t)
            definitions[name] = expanded
            i = j + 1
        elif token == ';':
            # stray ; ignore? treat as undefined? ignore
            i += 1
        else:
            execute_token(token)
            i += 1
    return stack
