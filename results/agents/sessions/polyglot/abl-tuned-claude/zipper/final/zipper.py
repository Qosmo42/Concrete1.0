import copy


class Zipper:
    def __init__(self, focus, crumbs=()):
        self._focus = focus
        self._crumbs = tuple(crumbs)

    @staticmethod
    def from_tree(tree):
        if tree is None:
            return None
        return Zipper(copy.deepcopy(tree), ())

    def value(self):
        return self._focus["value"]

    def set_value(self, value):
        new_focus = dict(self._focus)
        new_focus["value"] = value
        return Zipper(new_focus, self._crumbs)

    def left(self):
        child = self._focus.get("left")
        if child is None:
            return None
        crumb = (self._focus["value"], self._focus.get("right"), "left")
        return Zipper(child, self._crumbs + (crumb,))

    def set_left(self, tree):
        new_focus = dict(self._focus)
        new_focus["left"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def right(self):
        child = self._focus.get("right")
        if child is None:
            return None
        crumb = (self._focus["value"], self._focus.get("left"), "right")
        return Zipper(child, self._crumbs + (crumb,))

    def set_right(self, tree):
        new_focus = dict(self._focus)
        new_focus["right"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def up(self):
        if not self._crumbs:
            return None
        parent_value, sibling, direction = self._crumbs[-1]
        if direction == "left":
            parent = {"value": parent_value, "left": self._focus, "right": sibling}
        else:
            parent = {"value": parent_value, "left": sibling, "right": self._focus}
        return Zipper(parent, self._crumbs[:-1])

    def to_tree(self):
        node = self._focus
        for parent_value, sibling, direction in reversed(self._crumbs):
            if direction == "left":
                node = {"value": parent_value, "left": node, "right": sibling}
            else:
                node = {"value": parent_value, "left": sibling, "right": node}
        return copy.deepcopy(node)
