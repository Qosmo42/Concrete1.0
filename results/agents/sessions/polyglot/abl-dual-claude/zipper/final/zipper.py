import copy


class Zipper:
    def __init__(self, focus, crumbs=()):
        # focus: node dict or None
        # crumbs: tuple of (parent_value, direction, sibling)
        #   direction is 'left' or 'right' indicating focus is that child
        self._focus = focus
        self._crumbs = crumbs

    @staticmethod
    def from_tree(tree):
        if tree is None:
            return None
        return Zipper(copy.deepcopy(tree), ())

    def value(self):
        return self._focus["value"] if self._focus is not None else None

    def set_value(self, value):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["value"] = value
        return Zipper(new_focus, self._crumbs)

    def left(self):
        if self._focus is None or self._focus.get("left") is None:
            return None
        crumb = (self._focus["value"], "left", self._focus.get("right"))
        return Zipper(self._focus["left"], self._crumbs + (crumb,))

    def set_left(self, tree):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["left"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def right(self):
        if self._focus is None or self._focus.get("right") is None:
            return None
        crumb = (self._focus["value"], "right", self._focus.get("left"))
        return Zipper(self._focus["right"], self._crumbs + (crumb,))

    def set_right(self, tree):
        if self._focus is None:
            return None
        new_focus = dict(self._focus)
        new_focus["right"] = copy.deepcopy(tree)
        return Zipper(new_focus, self._crumbs)

    def up(self):
        if not self._crumbs:
            return None
        parent_value, direction, sibling = self._crumbs[-1]
        if direction == "left":
            parent = {"value": parent_value, "left": self._focus, "right": sibling}
        else:
            parent = {"value": parent_value, "left": sibling, "right": self._focus}
        return Zipper(parent, self._crumbs[:-1])

    def to_tree(self):
        if self._focus is None:
            return None
        node = self._focus
        for parent_value, direction, sibling in reversed(self._crumbs):
            if direction == "left":
                node = {"value": parent_value, "left": node, "right": sibling}
            else:
                node = {"value": parent_value, "left": sibling, "right": node}
        return copy.deepcopy(node)
