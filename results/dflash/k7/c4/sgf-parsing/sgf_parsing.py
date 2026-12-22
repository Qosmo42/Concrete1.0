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
        self.pos = 0

    def peek(self):
        return self.s[self.pos] if self.pos < len(self.s) else None

    def parse_tree(self):
        if self.peek() != "(":
            raise ValueError("tree missing")
        self.pos += 1
        nodes = []
        children = []
        while self.peek() == ";":
            nodes.append(self.parse_node())
        while self.peek() == "(":
            children.append(self.parse_tree())
        if self.peek() != ")":
            # If we parsed nothing and hit end / unexpected, distinguish?
            if not nodes and not children:
                # e.g. "(" alone or "(x" -> treat as tree missing? but "()" handled below
                if self.pos >= len(self.s):
                    raise ValueError("tree missing")
                raise ValueError("tree missing")
            raise ValueError("tree missing")
        self.pos += 1  # consume ')'
        if not nodes and not children:
            raise ValueError("tree with no nodes")
        if not nodes:
            # Tree consisting only of child trees: first child becomes root?
            # SGF grammar requires a node first; but handle by promoting?
            # Tests don't cover; treat as tree with no nodes if no node at all in this level?
            # Actually children are separate trees; root should be first child promoted?
            # Keep as: return first child with rest as its children? Simpler: raise
            raise ValueError("tree with no nodes")
        # First node is this tree's node; subsequent nodes are chain of single children
        root = nodes[0]
        # Chain remaining nodes
        current = root
        for node in nodes[1:]:
            child = SgfTree(properties=node.properties)
            current.children.append(child)
            current = child
        # Attach child trees to last node in chain
        current.children.extend(children)
        return root

    def parse_node(self):
        # consume ';'
        self.pos += 1
        props = {}
        while self.peek() is not None and self.peek().isalpha():
            key = self.parse_property_key()
            values = []
            if self.peek() != "[":
                raise ValueError("properties without delimiter")
            while self.peek() == "[":
                values.append(self.parse_value())
            if not values:
                raise ValueError("properties without delimiter")
            props[key] = values
        return SgfTree(properties=props)

    def parse_property_key(self):
        start = self.pos
        while self.peek() is not None and self.peek().isalpha():
            self.pos += 1
        key = self.s[start:self.pos]
        if any(c.islower() for c in key):
            raise ValueError("property must be in uppercase")
        return key

    def parse_value(self):
        # consume '['
        self.pos += 1
        out = []
        while True:
            c = self.peek()
            if c is None:
                raise ValueError("properties without delimiter")
            if c == "]":
                self.pos += 1
                break
            if c == "\\":
                self.pos += 1
                nxt = self.peek()
                if nxt is None:
                    out.append("\\")
                    break
                self.pos += 1
                if nxt == "\n":
                    continue
                if nxt.isspace():
                    out.append(" ")
                else:
                    out.append(nxt)
            elif c == "\n":
                out.append("\n")
                self.pos += 1
            elif c.isspace():
                out.append(" ")
                self.pos += 1
            else:
                out.append(c)
                self.pos += 1
        return "".join(out)


def parse(input_string):
    if not input_string:
        raise ValueError("tree missing")
    parser = _Parser(input_string)
    tree = parser.parse_tree()
    if parser.pos != len(input_string):
        raise ValueError("tree missing")
    return tree
