import copy


class Zipper:
    def __init__(self, focus, crumbs=None):
        self._focus = focus
        self._crumbs = list(crumbs) if crumbs else []

    @staticmethod
    def from_tree(tree):
        if tree is None:
            return None
        return Zipper(copy.deepcopy(tree), [])

    def value(self):
        return self._focus["value"]

    def set_value(self, value):
        new_focus = copy.deepcopy(self._focus)
        new_focus["value"] = value
        return Zipper(new_focus, self._crumbs)

    def left(self):
        child = self._focus.get("left")
        if child is None:
            return None
        return Zipper(child, self._crumbs + [(self._focus, "left")])

    def set_left(self, tree):
        new_focus = copy.deepcopy(self._focus)
        new_focus["left"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def right(self):
        child = self._focus.get("right")
        if child is None:
            return None
        return Zipper(child, self._crumbs + [(self._focus, "right")])

    def set_right(self, tree):
        new_focus = copy.deepcopy(self._focus)
        new_focus["right"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def up(self):
        if not self._crumbs:
            return None
        parent, direction = self._crumbs[-1]
        new_parent = copy.deepcopy(parent)
        new_parent[direction] = self._focus
        return Zipper(new_parent, self._crumbs[:-1])

    def to_tree(self):
        node = self._focus
        for parent, direction in reversed(self._crumbs):
            new_parent = copy.deepcopy(parent)
            new_parent[direction] = node
            node = new_parent
        return copy.deepcopy(node)
