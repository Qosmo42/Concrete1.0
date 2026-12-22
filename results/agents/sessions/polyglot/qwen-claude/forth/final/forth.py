class StackUnderflowError(Exception):
    """Exception raised when Stack is not full.
       message: explanation of the error.
    """

    def __init__(self, message):
        self.message = message


def _is_number(token):
    """Return True if the token is a (possibly negative) integer literal."""
    body = token[1:] if token.startswith("-") else token
    return bool(body) and body.isdigit()


def _tokenize(line):
    """Split a line of Forth source into tokens on whitespace."""
    return line.split()


def _execute(tokens, definitions, stack):
    """Execute a list of tokens against the given definitions and stack."""
    for token in tokens:
        word = token.upper()

        if word == ":":
            # Word definition: : name body... ;
            if len(tokens) < 3:
                raise ValueError("illegal operation")
            name = tokens[1].upper()
            if _is_number(tokens[1]):
                raise ValueError("illegal operation")
            try:
                end = tokens.index(";", 2)
            except ValueError:
                raise ValueError("illegal operation")
            definitions[name] = tokens[2:end]
            tokens = tokens[:1] + tokens[end + 1:]
            continue

        if _is_number(token):
            stack.append(int(token))
            continue

        if word in definitions:
            _execute(definitions[word], definitions, stack)
            continue

        if word == "+":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            b = stack.pop()
            a = stack.pop()
            stack.append(a + b)
        elif word == "-":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            b = stack.pop()
            a = stack.pop()
            stack.append(a - b)
        elif word == "*":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            b = stack.pop()
            a = stack.pop()
            stack.append(a * b)
        elif word == "/":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            b = stack.pop()
            a = stack.pop()
            if b == 0:
                raise ZeroDivisionError("divide by zero")
            stack.append(int(a / b))
        elif word == "DUP":
            if len(stack) < 1:
                raise StackUnderflowError("Insufficient number of items in stack")
            stack.append(stack[-1])
        elif word == "DROP":
            if len(stack) < 1:
                raise StackUnderflowError("Insufficient number of items in stack")
            stack.pop()
        elif word == "SWAP":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            stack[-1], stack[-2] = stack[-2], stack[-1]
        elif word == "OVER":
            if len(stack) < 2:
                raise StackUnderflowError("Insufficient number of items in stack")
            stack.append(stack[-2])
        else:
            raise ValueError("undefined operation")


def evaluate(input_data):
    """Evaluate a list of Forth source lines and return the final stack."""
    definitions = {}
    stack = []
    for line in input_data:
        _execute(_tokenize(line), definitions, stack)
    return stack