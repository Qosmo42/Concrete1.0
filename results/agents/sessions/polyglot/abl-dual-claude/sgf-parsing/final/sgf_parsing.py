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
    pos = [0]

    def peek():
        return input_string[pos[0]] if pos[0] < len(input_string) else ""

    def parse_value():
        # assume peek() == '['
        pos[0] += 1
        out = []
        while pos[0] < len(input_string):
            c = input_string[pos[0]]
            pos[0] += 1
            if c == "\\":
                if pos[0] >= len(input_string):
                    out.append("\\")
                    break
                nxt = input_string[pos[0]]
                pos[0] += 1
                if nxt == "\n":
                    pass
                elif nxt.isspace():
                    out.append(" ")
                else:
                    out.append(nxt)
            elif c == "]":
                return "".join(out)
            elif c == "\n":
                out.append("\n")
            elif c.isspace():
                out.append(" ")
            else:
                out.append(c)
        raise ValueError("properties without delimiter")

    def parse_node():
        # assume peek() == ';'
        pos[0] += 1
        props = {}
        while peek() not in ("", ";", "(", ")"):
            # parse key: letters
            start = pos[0]
            while peek().isalpha():
                pos[0] += 1
            key = input_string[start:pos[0]]
            if not key:
                raise ValueError("properties without delimiter")
            if any(ch.islower() for ch in key):
                raise ValueError("property must be in uppercase")
            if peek() != "[":
                raise ValueError("properties without delimiter")
            values = []
            while peek() == "[":
                values.append(parse_value())
            if not values:
                raise ValueError("properties without delimiter")
            props[key] = values
        return SgfTree(properties=props)

    def parse_tree():
        if peek() != "(":
            raise ValueError("tree missing")
        pos[0] += 1
        if peek() == ")":
            raise ValueError("tree with no nodes")
        if peek() != ";":
            raise ValueError("tree missing")
        nodes = []
        while peek() == ";":
            nodes.append(parse_node())
        if not nodes:
            raise ValueError("tree with no nodes")
        children = []
        while peek() == "(":
            children.append(parse_tree())
        if peek() != ")":
            raise ValueError("tree missing")
        pos[0] += 1
        # Merge chain of single-child nodes: first node is root,
        # subsequent nodes in same tree become nested children.
        root = nodes[0]
        current = root
        for node in nodes[1:]:
            current.children.append(node)
            current = node
        # Attach child trees to last node in chain
        current.children.extend(children)
        return root

    result = parse_tree()
    if pos[0] != len(input_string):
        raise ValueError("tree missing")
    return result
