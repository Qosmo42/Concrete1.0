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


def parse(input_string):
    if not input_string:
        raise ValueError("tree missing")
    pos = 0
    n = len(input_string)

    def peek():
        return input_string[pos] if pos < n else ''

    def parse_value():
        nonlocal pos
        # peek == '['
        pos += 1
        out = []
        while pos < n:
            c = input_string[pos]
            if c == '\\':
                if pos + 1 >= n:
                    raise ValueError("properties without delimiter")
                nxt = input_string[pos + 1]
                if nxt == '\n':
                    pass
                elif nxt.isspace():
                    out.append(' ')
                else:
                    out.append(nxt)
                pos += 2
            elif c == ']':
                pos += 1
                return ''.join(out)
            elif c == '\n':
                out.append('\n')
                pos += 1
            elif c.isspace():
                out.append(' ')
                pos += 1
            else:
                out.append(c)
                pos += 1
        raise ValueError("properties without delimiter")

    def parse_node():
        nonlocal pos
        # peek == ';'
        pos += 1
        props = {}
        while pos < n and input_string[pos].isalpha():
            start = pos
            while pos < n and input_string[pos].isalpha():
                pos += 1
            ident = input_string[start:pos]
            if ident != ident.upper():
                raise ValueError("property must be in uppercase")
            if pos >= n or input_string[pos] != '[':
                raise ValueError("properties without delimiter")
            values = []
            while pos < n and input_string[pos] == '[':
                values.append(parse_value())
            if not values:
                raise ValueError("properties without delimiter")
            props[ident] = values
        return props

    def parse_tree():
        nonlocal pos
        if pos >= n or input_string[pos] != '(':
            raise ValueError("tree missing")
        pos += 1
        nodes = []
        while pos < n and input_string[pos] == ';':
            nodes.append(parse_node())
        if not nodes:
            if pos < n and input_string[pos] == ')':
                raise ValueError("tree with no nodes")
            raise ValueError("tree missing")
        # Merge consecutive nodes into chain: first is root, rest are single-child chain
        # Build from last to first
        children = []
        # Parse child subtrees first? They belong to last node in sequence.
        # Actually grammar: '(' node+ subtree* ')' where subtrees are children of last node.
        # So parse subtrees now, attach to last node, then chain backwards.
        while pos < n and input_string[pos] == '(':
            children.append(parse_tree())
        if pos >= n or input_string[pos] != ')':
            raise ValueError("tree missing")
        pos += 1
        # Build chain
        tree = SgfTree(properties=nodes[-1], children=children)
        for props in reversed(nodes[:-1]):
            tree = SgfTree(properties=props, children=[tree])
        return tree

    result = parse_tree()
    if pos != n:
        raise ValueError("tree missing")
    return result
