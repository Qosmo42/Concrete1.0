from json import dumps


class Tree:
    def __init__(self, label, children=None):
        self.label = label
        self.children = children if children is not None else []

    def __dict__(self):
        return {self.label: [c.__dict__() for c in sorted(self.children)]}

    def __str__(self, indent=None):
        return dumps(self.__dict__(), indent=indent)

    def __lt__(self, other):
        return self.label < other.label

    def __eq__(self, other):
        return self.__dict__() == other.__dict__()

    def from_pov(self, from_node):
        # Build undirected adjacency: id(node) -> (node, [neighbors])
        adjacency = {}

        def collect(node):
            adjacency[id(node)] = (node, list(node.children))
            for child in node.children:
                collect(child)
                adjacency[id(child)][1].append(node)

        collect(self)

        target = None
        for node, _ in adjacency.values():
            if node.label == from_node:
                target = node
                break
        if target is None:
            raise ValueError("Tree could not be reoriented")

        def build(node, parent):
            new_node = Tree(node.label)
            for neighbor in adjacency[id(node)][1]:
                if neighbor is not parent:
                    new_node.children.append(build(neighbor, node))
            return new_node

        return build(target, None)

    def path_to(self, from_node, to_node):
        rerooted = self.from_pov(from_node)

        def search(node, path):
            path = path + [node.label]
            if node.label == to_node:
                return path
            for child in node.children:
                result = search(child, path)
                if result is not None:
                    return result
            return None

        result = search(rerooted, [])
        if result is None:
            raise ValueError("No path found")
        return result
