class InputCell:
    def __init__(self, initial_value):
        self._value = initial_value
        self._dependents = []
        self._depth = 0

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, new_value):
        if new_value == self._value:
            # Still propagate? No change, downstream cannot change.
            # Keep _value updated (same) and skip.
            self._value = new_value
            return
        self._value = new_value
        _propagate(self)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        self._depth = 1 + max((getattr(i, "_depth", 0) for i in self._inputs), default=0)
        self._value = self._compute()
        for inp in self._inputs:
            inp._dependents.append(self)

    @property
    def value(self):
        return self._value

    def _compute(self):
        return self._compute_function([inp.value for inp in self._inputs])

    def _recompute(self):
        self._value = self._compute()

    def add_callback(self, callback):
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def remove_callback(self, callback):
        if callback in self._callbacks:
            self._callbacks.remove(callback)


def _propagate(source):
    # Collect all transitive dependents
    seen = set()
    stack = list(source._dependents)
    cells = []
    while stack:
        cell = stack.pop()
        if id(cell) in seen:
            continue
        seen.add(id(cell))
        cells.append(cell)
        stack.extend(cell._dependents)
    # Topological order by depth (dependencies have smaller depth)
    cells.sort(key=lambda c: c._depth)
    old_values = {id(c): c._value for c in cells}
    for cell in cells:
        cell._recompute()
    # Fire callbacks only after stable, once, if changed
    for cell in cells:
        if cell._value != old_values[id(cell)]:
            for cb in list(cell._callbacks):
                cb(cell._value)
