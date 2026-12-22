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
            return
        self._value = new_value
        _propagate(self)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        for inp in self._inputs:
            inp._dependents.append(self)
        self._value = self._compute()

    def _compute(self):
        return self._compute_function([inp.value for inp in self._inputs])

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, new_value):
        # Internal use only; propagation handles updates.
        self._value = new_value

    def add_callback(self, callback):
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def remove_callback(self, callback):
        if callback in self._callbacks:
            self._callbacks.remove(callback)


def _propagate(source):
    # Collect all downstream compute cells, then topo-sort so each cell
    # is recomputed only after all its (downstream) dependencies.
    objs, seen = [], set()
    stack = list(source._dependents)
    while stack:
        c = stack.pop()
        if id(c) in seen:
            continue
        seen.add(id(c))
        objs.append(c)
        stack.extend(c._dependents)

    ordered, visited = [], set()
    def visit(cell):
        if id(cell) in visited:
            return
        visited.add(id(cell))
        for inp in cell._inputs:
            if id(inp) in seen:
                visit(inp)
        ordered.append(cell)
    for c in objs:
        visit(c)

    old_values = {id(c): c._value for c in ordered}
    for c in ordered:
        c._value = c._compute()
    for c in ordered:
        if c._value != old_values[id(c)]:
            for cb in list(c._callbacks):
                cb(c._value)
