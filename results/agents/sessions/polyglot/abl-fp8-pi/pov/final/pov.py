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
        stack = [self]
        while stack:
            node = stack.pop()
            adj.setdefault(node.label, [])
            for child in node.children:
                adj.setdefault(child.label, [])
                adj[node.label].append(child.label)
                adj[child.label].append(node.label)
                stack.append(child)
        return adj

    def from_pov(self, from_node):
        adj = self._adjacency()
        if from_node not in adj:
            raise ValueError("Tree could not be reoriented")
        def build(label, parent):
            return Tree(label, [build(n, label) for n in adj[label] if n != parent])
        return build(from_node, None)

    def path_to(self, from_node, to_node):
        # Validate source via reorientation (raises 'Tree could not be reoriented')
        self.from_pov(from_node)
        adj = self._adjacency()
        if to_node not in adj:
            raise ValueError("No path found")
        # BFS
        from collections import deque
        queue = deque([[from_node]])
        visited = {from_node}
        while queue:
            path = queue.popleft()
            if path[-1] == to_node:
                return path
            for nb in adj[path[-1]]:
                if nb not in visited:
                    visited.add(nb)
                    queue.append(path + [nb])
        raise ValueError("No path found")
