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

    def parse_text():
        # consume '['
        pos[0] += 1
        out = []
        while pos[0] < len(input_string):
            ch = input_string[pos[0]]
            if ch == "\\":
                if pos[0] + 1 >= len(input_string):
                    out.append("\\")
                    pos[0] += 1
                    break
                nxt = input_string[pos[0] + 1]
                if nxt == "\n":
                    pass  # removed
                elif nxt.isspace():
                    out.append(" ")
                else:
                    out.append(nxt)
                pos[0] += 2
            elif ch == "]":
                pos[0] += 1
                return "".join(out)
            elif ch == "\n":
                out.append("\n")
                pos[0] += 1
            elif ch.isspace():
                out.append(" ")
                pos[0] += 1
            else:
                out.append(ch)
                pos[0] += 1
        raise ValueError("properties without delimiter")

    def parse_node():
        # consume ';'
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
                values.append(parse_text())
            props[ident] = values
        return SgfTree(properties=props)

    def parse_tree():
        # consume '('
        pos[0] += 1
        if peek() == ")":
            raise ValueError("tree with no nodes")
        if peek() != ";":
            raise ValueError("tree missing")
        root = parse_node()
        last = root
        while True:
            ch = peek()
            if ch == ";":
                node = parse_node()
                last.children.append(node)
                last = node
            elif ch == "(":
                child = parse_tree()
                last.children.append(child)
                # branches are siblings under same parent; last stays parent
            elif ch == ")":
                pos[0] += 1
                return root
            else:
                raise ValueError("tree missing")

    result = parse_tree()
    if pos[0] != len(input_string):
        raise ValueError("tree missing")
    return result
