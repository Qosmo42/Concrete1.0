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

    def peek():
        return input_string[pos[0]] if pos[0] < len(input_string) else ""

    def parse_value():
        # peek == '['
        pos[0] += 1
        out = []
        while True:
            if pos[0] >= len(input_string):
                raise ValueError("properties without delimiter")
            ch = input_string[pos[0]]
            pos[0] += 1
            if ch == "\\":
                if pos[0] >= len(input_string):
                    raise ValueError("properties without delimiter")
                nxt = input_string[pos[0]]
                pos[0] += 1
                if nxt == "\n":
                    continue
                if nxt.isspace():
                    out.append(" ")
                else:
                    out.append(nxt)
            elif ch == "]":
                break
            elif ch == "\n":
                out.append("\n")
            elif ch.isspace():
                out.append(" ")
            else:
                out.append(ch)
        return "".join(out)

    def parse_node():
        # peek == ';'
        pos[0] += 1
        props = {}
        while peek().isalpha():
            start = pos[0]
            while peek().isalpha():
                pos[0] += 1
            ident = input_string[start:pos[0]]
            if ident != ident.upper():
                raise ValueError("property must be in uppercase")
            if peek() != "[":
                raise ValueError("properties without delimiter")
            values = []
            while peek() == "[":
                values.append(parse_value())
            props[ident] = values
        return SgfTree(properties=props)

    def parse_tree():
        # peek == '('
        pos[0] += 1
        if peek() == ")":
            raise ValueError("tree with no nodes")
        if peek() != ";":
            raise ValueError("tree with no nodes")
        first = parse_node()
        last = first
        while peek() in (";", "("):
            if peek() == ";":
                node = parse_node()
                last.children.append(node)
                last = node
            else:
                subtree = parse_tree()
                last.children.append(subtree)
        if peek() != ")":
            raise ValueError("tree missing")
        pos[0] += 1
        return first

    result = parse_tree()
    if pos[0] != len(input_string):
        raise ValueError("tree missing")
    return result
