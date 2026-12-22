class Zipper:
    def __init__(self, focus=None, trail=None):
        self._focus = focus
        self._trail = list(trail) if trail else []

    @staticmethod
    def from_tree(tree):
        return Zipper(tree, [])

    def value(self):
        return self._focus["value"] if self._focus is not None else None

    def set_value(self, value):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["value"] = value
        return Zipper(new_focus, self._trail)

    def left(self):
        if self._focus is None or self._focus.get("left") is None:
            return None
        return Zipper(self._focus["left"], self._trail + [(self._focus, "left")])

    def set_left(self, tree):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["left"] = tree
        return Zipper(new_focus, self._trail)

    def right(self):
        if self._focus is None or self._focus.get("right") is None:
            return None
        return Zipper(self._focus["right"], self._trail + [(self._focus, "right")])

    def set_right(self, tree):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["right"] = tree
        return Zipper(new_focus, self._trail)

    def up(self):
        if not self._trail:
            return None
        parent, side = self._trail[-1]
        new_parent = dict(parent)
        new_parent[side] = self._focus
        return Zipper(new_parent, self._trail[:-1])

    def to_tree(self):
        node = self._focus
        for parent, side in reversed(self._trail):
            new_parent = dict(parent)
            new_parent[side] = node
            node = new_parent
        return node
