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
        nodes = []
        while self.peek() == ';':
            nodes.append(self.parse_node())
        children = []
        while self.peek() == '(':
            children.append(self.parse_tree())
        if self.peek() != ')':
            # If no nodes and no children and missing? e.g. "("
            if not nodes and not children:
                raise ValueError("tree with no nodes")
            raise ValueError("tree missing")
        self.i += 1
        if not nodes:
            raise ValueError("tree with no nodes")
        # First node is this tree, rest are children (chain)
        root = nodes[0]
        # Chain subsequent nodes as single-child descendants
        for node in nodes[1:]:
            # node becomes child of previous
            # Build chain: previous node's children should be [node] plus ??? 
            # But children parsed after all nodes belong to last node.
            # Handle below.
            pass
        # Build chain properly
        # nodes[0] root, nodes[1] child of root, etc. Children (subtrees) attach to last node.
        current = root
        for node in nodes[1:]:
            current.children.append(node)
            current = node
        current.children.extend(children)
        return root

    def parse_node(self):
        # expect ';'
        self.i += 1  # ';'
        props = {}
        while self.peek() is not None and self.peek().isalpha():
            # property identifier
            start = self.i
            while self.peek() is not None and self.peek().isalpha():
                self.i += 1
            ident = self.s[start:self.i]
            if any(c.islower() for c in ident):
                raise ValueError("property must be in uppercase")
            if self.peek() != '[':
                raise ValueError("properties without delimiter")
            values = []
            while self.peek() == '[':
                values.append(self.parse_value())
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
                break
            if c == '\\':
                self.i += 1
                nxt = self.peek()
                if nxt is None:
                    raise ValueError("properties without delimiter")
                self.i += 1
                if nxt == '\n':
                    pass
                elif nxt in ' \t\r\f\v':
                    out.append(' ')
                else:
                    out.append(nxt)
            elif c == '\n':
                out.append('\n')
                self.i += 1
            elif c in ' \t\r\f\v':
                out.append(' ')
                self.i += 1
            else:
                out.append(c)
                self.i += 1
        return ''.join(out)


def parse(input_string):
    if not input_string or not input_string.strip():
        raise ValueError("tree missing")
    # Must start with '(' (no optional whitespace assumed)
    if input_string[0] != '(':
        raise ValueError("tree missing")
    parser = _Parser(input_string)
    tree = parser.parse_tree()
    if parser.i != len(input_string):
        raise ValueError("tree missing")
    return tree
