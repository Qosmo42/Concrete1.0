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
        # expect '('
        if self.peek() != '(':
            raise ValueError("tree missing")
        self.i += 1
        if self.peek() == ')':
            raise ValueError("tree with no nodes")
        if self.peek() != ';':
            # e.g. "(...)" without node, or malformed
            raise ValueError("tree with no nodes")
        root = self.parse_node()
        last = root
        while True:
            c = self.peek()
            if c == ';':
                node = self.parse_node()
                last.children.append(node)
                last = node
            elif c == '(':
                child = self.parse_tree()
                last.children.append(child)
                # last remains? Subsequent ';' nodes are children of previous node,
                # but after a subtree, a ';' would be sibling? In SGF, sequence
                # after subtree: nodes belong to ??? Typically subtrees are last.
                # Keep last as the node before subtree for ';' handling; but
                # if ';' follows '(' subtree, it should be child of last (pre-subtree)
                # Actually grammar: tree = '(' node+ tree* ')' so ';' only before trees.
                # So keep last unchanged.
            elif c == ')':
                self.i += 1
                return root
            else:
                raise ValueError("tree missing")

    def parse_node(self):
        # expect ';'
        if self.peek() != ';':
            raise ValueError("tree missing")
        self.i += 1
        props = {}
        while self.peek() is not None and self.peek() not in ';()':
            # property identifier
            start = self.i
            while self.peek() is not None and self.peek().isalpha():
                self.i += 1
            ident = self.s[start:self.i]
            if not ident:
                raise ValueError("properties without delimiter")
            if any(ch.islower() for ch in ident):
                raise ValueError("property must be in uppercase")
            if self.peek() != '[':
                raise ValueError("properties without delimiter")
            values = []
            while self.peek() == '[':
                values.append(self.parse_value())
            if not values:
                raise ValueError("properties without delimiter")
            props[ident] = values
        return SgfTree(properties=props)

    def parse_value(self):
        # expect '['
        self.i += 1
        out = []
        while True:
            c = self.peek()
            if c is None:
                raise ValueError("properties without delimiter")
            if c == ']':
                self.i += 1
                return ''.join(out)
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


def parse(input_string):
    if not input_string:
        raise ValueError("tree missing")
    p = _Parser(input_string)
    tree = p.parse_tree()
    if p.i != len(input_string):
        raise ValueError("tree missing")
    return tree
