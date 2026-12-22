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
    if not input_string or not input_string.startswith("("):
        raise ValueError("tree missing")
    pos = [0]
    tree, pos[0] = _parse_tree(input_string, pos[0])
    if pos[0] != len(input_string):
        raise ValueError("tree missing")
    return tree


def _parse_tree(s, pos):
    # s[pos] == '('
    pos += 1
    nodes = []
    while pos < len(s) and s[pos] == ";":
        node, pos = _parse_node(s, pos)
        nodes.append(node)
    if not nodes:
        raise ValueError("tree with no nodes")
    children = []
    while pos < len(s) and s[pos] == "(":
        child, pos = _parse_tree(s, pos)
        children.append(child)
    if pos >= len(s) or s[pos] != ")":
        raise ValueError("tree missing")
    pos += 1
    # First node is the tree itself; subsequent nodes are chained as
    # single-child descendants.
    root = nodes[0]
    for node in nodes[1:]:
        root.children.append(node)
        root = node
    # Children parsed after the node sequence belong to the last node.
    root.children.extend(children)
    return nodes[0], pos


def _parse_node(s, pos):
    # s[pos] == ';'
    pos += 1
    properties = {}
    while pos < len(s) and s[pos].isalpha():
        start = pos
        while pos < len(s) and s[pos].isalpha():
            pos += 1
        ident = s[start:pos]
        if ident != ident.upper():
            raise ValueError("property must be in uppercase")
        if pos >= len(s) or s[pos] != "[":
            raise ValueError("properties without delimiter")
        values = []
        while pos < len(s) and s[pos] == "[":
            value, pos = _parse_value(s, pos)
            values.append(value)
        properties[ident] = values
    return SgfTree(properties=properties), pos


def _parse_value(s, pos):
    # s[pos] == '['
    pos += 1
    out = []
    while pos < len(s):
        c = s[pos]
        if c == "]":
            return "".join(out), pos + 1
        if c == "\\":
            if pos + 1 >= len(s):
                out.append("\\")
                pos += 1
                continue
            nxt = s[pos + 1]
            if nxt == "\n":
                pass
            elif nxt.isspace():
                out.append(" ")
            else:
                out.append(nxt)
            pos += 2
            continue
        if c == "\n":
            out.append("\n")
        elif c.isspace():
            out.append(" ")
        else:
            out.append(c)
        pos += 1
    raise ValueError("properties without delimiter")
