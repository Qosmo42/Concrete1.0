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

    def _adjacency(self):
        adj = {}
        def visit(node):
            adj.setdefault(node.label, [])
            for child in node.children:
                adj[node.label].append(child.label)
                adj.setdefault(child.label, []).append(node.label)
                visit(child)
        visit(self)
        return adj

    def from_pov(self, from_node):
        adj = self._adjacency()
        if from_node not in adj:
            raise ValueError("Tree could not be reoriented")

        def build(label, parent):
            return Tree(label, [build(neighbor, label) for neighbor in adj[label] if neighbor != parent])

        return build(from_node, None)

    def path_to(self, from_node, to_node):
        # Reorienting raises "Tree could not be reoriented" if source missing
        rerooted = self.from_pov(from_node)

        def dfs(node, path):
            path = path + [node.label]
            if node.label == to_node:
                return path
            for child in node.children:
                result = dfs(child, path)
                if result is not None:
                    return result
            return None

        result = dfs(rerooted, [])
        if result is None:
            raise ValueError("No path found")
        return result
