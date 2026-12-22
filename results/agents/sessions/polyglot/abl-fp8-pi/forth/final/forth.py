import re

class StackUnderflowError(Exception):
    pass

_NUMBER_RE = re.compile(r'^-?\d+$')

def _is_number(tok):
    return bool(_NUMBER_RE.match(tok))

def evaluate(input_data):
    if isinstance(input_data, str):
        input_data = [input_data]
    tokens = []
    for part in input_data:
        tokens.extend(str(part).split())

    stack = []
    # user-defined: upper name -> list of tokens (already expanded for user words at def time)
    user_words = {}

    def need(n):
        if len(stack) < n:
            raise StackUnderflowError("Insufficient number of items in stack")

    def execute_token(tok):
        upper = tok.upper()
        if _is_number(tok):
            stack.append(int(tok))
            return
        if upper in user_words:
            for t in user_words[upper]:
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
            q = abs(a) // abs(b)
            if (a < 0) != (b < 0):
                q = -q
            stack.append(q)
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
            # collect until ;
            body = []
            j = i + 2
            while j < len(tokens) and tokens[j] != ';':
                body.append(tokens[j])
                j += 1
            if j >= len(tokens):
                raise ValueError("undefined operation")
            # Expand user-defined words at definition time (snapshot)
            expanded = []
            for t in body:
                if not _is_number(t) and t.upper() in user_words:
                    expanded.extend(user_words[t.upper()])
                else:
                    expanded.append(t)
            user_words[name.upper()] = expanded
            i = j + 1
        elif tok == ';':
            # stray ; ignore? treat as undefined? ignore
            i += 1
        else:
            execute_token(tok)
            i += 1
    return stack
