class StackUnderflowError(Exception):
    """Exception raised when Stack is not full.
       message: explanation of the error.
    """
    def __init__(self, message):
        self.message = message
        super().__init__(message)


def _is_number(token):
    body = token[1:] if token.startswith("-") else token
    return len(body) > 0 and body.isdigit()


def evaluate(input_data):
    stack = []
    definitions = {}

    def pop_stack(count):
        if len(stack) < count:
            raise StackUnderflowError("Insufficient number of items in stack")

    def execute(tokens, defs):
        for token in tokens:
            word = token.upper()

            if _is_number(token):
                stack.append(int(token))
                continue

            if word in defs:
                body, body_defs = defs[word]
                # Execute a snapshot of the body together with the definitions
                # that were in effect when the word was defined, so that
                # references inside the body resolve to those definitions.
                execute(list(body), body_defs)
                continue

            if word == "+":
                pop_stack(2)
                b = stack.pop()
                a = stack.pop()
                stack.append(a + b)
            elif word == "-":
                pop_stack(2)
                b = stack.pop()
                a = stack.pop()
                stack.append(a - b)
            elif word == "*":
                pop_stack(2)
                b = stack.pop()
                a = stack.pop()
                stack.append(a * b)
            elif word == "/":
                pop_stack(2)
                b = stack.pop()
                a = stack.pop()
                if b == 0:
                    raise ZeroDivisionError("divide by zero")
                stack.append(int(a / b))
            elif word == "DUP":
                pop_stack(1)
                stack.append(stack[-1])
            elif word == "DROP":
                pop_stack(1)
                stack.pop()
            elif word == "SWAP":
                pop_stack(2)
                b = stack.pop()
                a = stack.pop()
                stack.append(b)
                stack.append(a)
            elif word == "OVER":
                pop_stack(2)
                second = stack[-2]
                stack.append(second)
            else:
                raise ValueError("undefined operation")

    for line in input_data:
        tokens = line.split()
        if not tokens:
            continue

        if tokens[0].upper() == ":":
            if len(tokens) < 2:
                raise ValueError("illegal operation")
            name = tokens[1]
            if _is_number(name):
                raise ValueError("illegal operation")
            if len(tokens) < 3 or tokens[-1] != ";":
                raise ValueError("illegal operation")
            definitions[name.upper()] = (list(tokens[2:-1]), dict(definitions))
        else:
            execute(tokens, definitions)

    return stack
