import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(token):
    return bool(_NUMBER_RE.match(token))

def evaluate(input_data):
    stack = []
    # user_words: lowercased name -> list of resolved ops
    # op is ('num', int) or ('builtin', name_lower)
    user_words = {}

    def require(n):
        if len(stack) < n:
            raise StackUnderflowError("Insufficient number of items in stack")

    def exec_ops(ops):
        for kind, val in ops:
            if kind == 'num':
                stack.append(val)
            else:
                _exec_builtin(val)

    def _exec_builtin(name):
        if name == '+':
            require(2); b = stack.pop(); a = stack.pop(); stack.append(a + b)
        elif name == '-':
            require(2); b = stack.pop(); a = stack.pop(); stack.append(a - b)
        elif name == '*':
            require(2); b = stack.pop(); a = stack.pop(); stack.append(a * b)
        elif name == '/':
            require(2)
            b = stack.pop(); a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            # trunc toward zero
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
        elif name == 'dup':
            require(1); stack.append(stack[-1])
        elif name == 'drop':
            require(1); stack.pop()
        elif name == 'swap':
            require(2); stack[-1], stack[-2] = stack[-2], stack[-1]
        elif name == 'over':
            require(2); stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")

    builtins = {'+', '-', '*', '/', 'dup', 'drop', 'swap', 'over'}

    def resolve_token(token):
        """Return list of ops for a token at definition time."""
        if _is_number(token):
            return [('num', int(token))]
        low = token.lower()
        if low in user_words:
            # snapshot copy
            return list(user_words[low])
        if low in builtins:
            return [('builtin', low)]
        raise ValueError("undefined operation")

    tokens = []
    for chunk in input_data:
        tokens.extend(chunk.split())

    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == ':':
            # next token is name
            if i + 1 >= len(tokens):
                raise ValueError("undefined operation")
            name = tokens[i+1]
            if _is_number(name):
                raise ValueError("illegal operation")
            # collect body until ;
            body = []
            j = i + 2
            while j < len(tokens) and tokens[j] != ';':
                body.append(tokens[j])
                j += 1
            # resolve body now (snapshot)
            resolved = []
            for bt in body:
                resolved.extend(resolve_token(bt))
            user_words[name.lower()] = resolved
            i = j + 1  # skip ;
            continue
        elif tok == ';':
            # stray ; ignore?
            i += 1
            continue
        elif _is_number(tok):
            stack.append(int(tok))
        else:
            low = tok.lower()
            if low in user_words:
                exec_ops(user_words[low])
            elif low in builtins:
                _exec_builtin(low)
            else:
                raise ValueError("undefined operation")
        i += 1
    return stack
