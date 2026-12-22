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
            return
        self._value = new_value
        _propagate(self)

    def _add_dependent(self, cell):
        if cell not in self._dependents:
            self._dependents.append(cell)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        self._depth = 1 + max((getattr(i, "_depth", 0) for i in self._inputs), default=0)
        self._value = self._compute()
        for inp in self._inputs:
            inp._add_dependent(self)

    def _compute(self):
        return self._compute_function([inp.value for inp in self._inputs])

    @property
    def value(self):
        return self._value

    def add_callback(self, callback):
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def remove_callback(self, callback):
        if callback in self._callbacks:
            self._callbacks.remove(callback)

    def _add_dependent(self, cell):
        if cell not in self._dependents:
            self._dependents.append(cell)


def _propagate(source):
    # Collect all downstream compute cells
    seen = set()
    stack = list(source._dependents)
    affected = []
    while stack:
        cell = stack.pop()
        if id(cell) in seen:
            continue
        seen.add(id(cell))
        affected.append(cell)
        stack.extend(cell._dependents)
    # Topological order by depth (inputs have smaller depth than dependents)
    affected.sort(key=lambda c: c._depth)
    changed = []
    for cell in affected:
        old = cell._value
        new = cell._compute()
        if new != old:
            cell._value = new
            changed.append(cell)
    # Fire callbacks only after stable state reached, once per changed cell
    for cell in changed:
        for cb in list(cell._callbacks):
            cb(cell._value)
