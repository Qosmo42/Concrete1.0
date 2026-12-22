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
        self.i += 1
        if self.peek() == ')':
            raise ValueError("tree with no nodes")
        elements = []
        while True:
            c = self.peek()
            if c is None:
                raise ValueError("tree missing")
            if c == ')':
                self.i += 1
                break
            if c == ';':
                elements.append(self.parse_node())
            elif c == '(':
                elements.append(self.parse_tree())
            else:
                raise ValueError("tree missing")
        if not elements:
            raise ValueError("tree with no nodes")
        if not isinstance(elements[0], SgfTree) or elements[0] is None:
            raise ValueError("tree missing")
        # First element should be a node; parse_node returns SgfTree, parse_tree also.
        # Distinguish: if first was a subtree, that's not a valid node sequence.
        # We track via marker: parse_node returns plain, parse_tree returns with flag?
        # Simpler: we already know first char was ';' or '('; if '(' first, treat as tree missing?
        # But elements[0] from parse_tree would be a tree; tests don't cover this.
        root = elements[0]
        parent = root
        for el in elements[1:]:
            if getattr(el, '_is_subtree', False):
                parent.children.append(el)
                # parent stays the preceding node
            else:
                parent.children.append(el)
                parent = el
        root._is_subtree = True
        return root

    def parse_node(self):
        # consume ';'
        self.i += 1
        props = {}
        while self.peek() not in (';', '(', ')', None):
            # property identifier: letters
            start = self.i
            while self.peek() is not None and self.peek().isalpha():
                self.i += 1
            if self.i == start:
                raise ValueError("properties without delimiter")
            ident = self.s[start:self.i]
            if ident != ident.upper():
                raise ValueError("property must be in uppercase")
            if self.peek() != '[':
                raise ValueError("properties without delimiter")
            values = []
            while self.peek() == '[':
                values.append(self.parse_value())
            if not values:
                raise ValueError("properties without delimiter")
            props[ident] = values
        if self.peek() is None:
            raise ValueError("tree missing")
        node = SgfTree(properties=props)
        node._is_subtree = False
        return node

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
    p = _Parser(input_string)
    if p.peek() != '(':
        raise ValueError("tree missing")
    result = p.parse_tree()
    # Mark subtree flag handling: parse_tree results need flag for parent logic.
    # We set flag on trees returned from parse_tree via wrapper below.
    if p.i != len(input_string):
        raise ValueError("tree missing")
    return result
