import copy


class Zipper:
    def __init__(self, focus, trail=None):
        self._focus = focus
        self._trail = trail if trail is not None else []  # list of (parent_dict, direction)

    @staticmethod
    def from_tree(tree):
        if tree is None:
            return None
        return Zipper(copy.deepcopy(tree), [])

    def value(self):
        return self._focus["value"]

    def set_value(self, value):
        new_focus = dict(self._focus)
        new_focus["value"] = value
        return Zipper(new_focus, list(self._trail))

    def left(self):
        child = self._focus.get("left")
        if child is None:
            return None
        return Zipper(child, self._trail + [(self._focus, "left")])

    def set_left(self, tree):
        new_focus = dict(self._focus)
        new_focus["left"] = copy.deepcopy(tree)
        return Zipper(new_focus, list(self._trail))

    def right(self):
        child = self._focus.get("right")
        if child is None:
            return None
        return Zipper(child, self._trail + [(self._focus, "right")])

    def set_right(self, tree):
        new_focus = dict(self._focus)
        new_focus["right"] = copy.deepcopy(tree)
        return Zipper(new_focus, list(self._trail))

    def up(self):
        if not self._trail:
            return None
        parent, direction = self._trail[-1]
        new_parent = dict(parent)
        new_parent[direction] = self._focus
        return Zipper(new_parent, self._trail[:-1])

    def to_tree(self):
        node = self._focus
        for parent, direction in reversed(self._trail):
            new_parent = dict(parent)
            new_parent[direction] = node
            node = new_parent
        return node
