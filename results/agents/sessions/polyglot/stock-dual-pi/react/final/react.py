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
    objs = []
    seen_ids = set()
    stack = list(source._dependents)
    while stack:
        cell = stack.pop()
        if id(cell) in seen_ids:
            continue
        seen_ids.add(id(cell))
        objs.append(cell)
        stack.extend(cell._dependents)

    objs.sort(key=lambda c: c._depth)
    old_values = {id(c): c._value for c in objs}
    for cell in objs:
        cell._value = cell._compute()
    for cell in objs:
        if cell._value != old_values[id(cell)]:
            for cb in list(cell._callbacks):
                cb(cell._value)
