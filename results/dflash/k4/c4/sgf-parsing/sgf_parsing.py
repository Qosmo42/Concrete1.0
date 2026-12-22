class SgfTree:
    def __init__(self, properties=None, children=None):
        self.properties = properties or {}
        self.children = children or []

    def __eq__(self, other):
        if not isinstance(other, SgfTree):
            return False
        for key, value in self.properties.items():
            if key not in other.properties:
                return False
            if other.properties[key] != value:
                return False
        for key in other.properties.keys():
            if key not in self.properties:
                return False
        if len(self.children) != len(other.children):
            return False
        for child, other_child in zip(self.children, other.children):
            if child != other_child:
                return False
        return True

    def __ne__(self, other):
        return not self == other


class _Parser:
    def __init__(self, s):
        self.s = s
        self.i = 0

    def peek(self):
        return self.s[self.i] if self.i < len(self.s) else None

    def parse_tree(self):
        if self.peek() != '(':
            raise ValueError("tree missing")
        self.i += 1  # '('
        if self.peek() != ';':
            if self.peek() == ')':
                self.i += 1
                raise ValueError("tree with no nodes")
            raise ValueError("tree missing")
        tree = self.parse_node_chain()
        if self.peek() != ')':
            raise ValueError("tree missing")
        self.i += 1
        return tree

    def parse_node_chain(self):
        properties = {}
        self.parse_node(properties)
        tree = SgfTree(properties=properties)
        if self.peek() == ';':
            tree.children = [self.parse_node_chain()]
        elif self.peek() == '(':
            while self.peek() == '(':
                tree.children.append(self.parse_tree())
        return tree

    def parse_node(self, properties):
        # consume ';'
        self.i += 1
        while True:
            c = self.peek()
            if c is None or c in ';()':
                break
            if c.isalpha():
                # read identifier letters
                start = self.i
                while self.peek() is not None and self.peek().isalpha():
                    self.i += 1
                ident = self.s[start:self.i]
                if any(ch.islower() for ch in ident):
                    raise ValueError("property must be in uppercase")
                # must have at least one value
                if self.peek() != '[':
                    raise ValueError("properties without delimiter")
                values = []
                while self.peek() == '[':
                    values.append(self.parse_value())
                properties.setdefault(ident, []).extend(values)
            else:
                # Unexpected char where property expected
                raise ValueError("properties without delimiter")

    def parse_value(self):
        # consume '['
        self.i += 1
        out = []
        while True:
            c = self.peek()
            if c is None:
                raise ValueError("properties without delimiter")
            if c == ']':
                self.i += 1
                break
            if c == '\\':
                self.i += 1
                nxt = self.peek()
                if nxt is None:
                    raise ValueError("properties without delimiter")
                self.i += 1
                if nxt == '\n':
                    pass
                elif nxt.isspace():
                    out.append(' ')
                else:
                    out.append(nxt)
            elif c == '\n':
                out.append('\n')
                self.i += 1
            elif c.isspace():
                out.append(' ')
                self.i += 1
            else:
                out.append(c)
                self.i += 1
        return ''.join(out)


def parse(input_string):
    if not input_string:
        raise ValueError("tree missing")
    parser = _Parser(input_string)
    tree = parser.parse_tree()
    if parser.i != len(input_string):
        raise ValueError("tree missing")
    return tree
