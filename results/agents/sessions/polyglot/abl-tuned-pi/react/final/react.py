class InputCell:
    def __init__(self, initial_value):
        self._value = initial_value
        self._dependents = []

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, new_value):
        if new_value == self._value:
            # Still need? No change, downstream unchanged.
            self._value = new_value
            return
        self._value = new_value
        _propagate(self)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._dependents = []
        self._callbacks = []
        for inp in self._inputs:
            inp._dependents.append(self)
        self._value = self._compute()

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


def _propagate(source):
    # Collect transitive dependents
    affected = []
    seen = set()
    stack = list(source._dependents)
    while stack:
        cell = stack.pop()
        if id(cell) in seen:
            continue
        seen.add(id(cell))
        affected.append(cell)
        stack.extend(cell._dependents)

    if not affected:
        return

    # Topological order: dependencies before dependents
    ordered = []
    visited = set()
    temp = set()

    def visit(cell):
        if id(cell) in visited:
            return
        if id(cell) in temp:
            return  # cycle guard
        temp.add(id(cell))
        for inp in cell._inputs:
            if id(inp) in seen:
                visit(inp)
        temp.discard(id(cell))
        visited.add(id(cell))
        ordered.append(cell)

    for cell in affected:
        visit(cell)

    old_values = {}
    for cell in ordered:
        old_values[id(cell)] = cell._value
        cell._value = cell._compute()

    for cell in ordered:
        if cell._value != old_values[id(cell)]:
            for cb in list(cell._callbacks):
                cb(cell._value)
