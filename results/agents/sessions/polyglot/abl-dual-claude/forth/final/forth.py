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
    # definitions: upper name -> list of items, where item is int (push) or str upper builtin/word name
    definitions = {}

    # Flatten tokens
    tokens = []
    for part in input_data:
        tokens.extend(part.split())

    i = 0
    while i < len(tokens):
        token = tokens[i]
        upper = token.upper()

        if upper == ':':
            # definition until ';'
            i += 1
            if i >= len(tokens):
                raise ValueError("illegal operation")
            name_token = tokens[i]
            i += 1
            if _is_number(name_token):
                # consume until ; ? Still need to skip definition body
                while i < len(tokens) and tokens[i] != ';':
                    i += 1
                if i < len(tokens):
                    i += 1  # skip ;
                raise ValueError("illegal operation")
            name = name_token.upper()
            body_tokens = []
            while i < len(tokens) and tokens[i] != ';':
                body_tokens.append(tokens[i])
                i += 1
            if i < len(tokens):
                i += 1  # skip ;
            # Expand body at definition time
            expanded = []
            for bt in body_tokens:
                if _is_number(bt):
                    expanded.append(int(bt))
                elif bt.upper() in definitions:
                    expanded.extend(definitions[bt.upper()])
                else:
                    expanded.append(bt.upper())
            definitions[name] = expanded
            continue

        if upper == ';':
            # stray ; ignore? treat as illegal? just skip
            i += 1
            continue

        if _is_number(token):
            stack.append(int(token))
            i += 1
            continue

        # word execution: expand user-defined recursively (already expanded, but nested word placeholders resolved at exec)
        # Use a work stack of items to execute
        # Build execution list
        if upper in definitions:
            exec_items = list(definitions[upper])
        else:
            exec_items = [upper]

        # Execute exec_items, handling nested user words via recursion-like stack
        # Use explicit stack of iterators / list with index
        # Simpler: process with a pending list (LIFO)
        pending = list(reversed(exec_items))
        while pending:
            item = pending.pop()
            if isinstance(item, int):
                stack.append(item)
                continue
            # item is upper string
            if item in definitions:
                pending.extend(reversed(definitions[item]))
                continue
            # builtin
            if item == '+':
                if len(stack) < 2: _underflow()
                b = stack.pop(); a = stack.pop(); stack.append(a + b)
            elif item == '-':
                if len(stack) < 2: _underflow()
                b = stack.pop(); a = stack.pop(); stack.append(a - b)
            elif item == '*':
                if len(stack) < 2: _underflow()
                b = stack.pop(); a = stack.pop(); stack.append(a * b)
            elif item == '/':
                if len(stack) < 2: _underflow()
                b = stack.pop(); a = stack.pop()
                if b == 0:
                    raise ZeroDivisionError("divide by zero")
                # trunc toward zero
                q = abs(a) // abs(b)
                if (a < 0) != (b < 0):
                    q = -q
                stack.append(q)
            elif item == 'DUP':
                if len(stack) < 1: _underflow()
                stack.append(stack[-1])
            elif item == 'DROP':
                if len(stack) < 1: _underflow()
                stack.pop()
            elif item == 'SWAP':
                if len(stack) < 2: _underflow()
                stack[-1], stack[-2] = stack[-2], stack[-1]
            elif item == 'OVER':
                if len(stack) < 2: _underflow()
                stack.append(stack[-2])
            else:
                raise ValueError("undefined operation")
        i += 1

    return stack
