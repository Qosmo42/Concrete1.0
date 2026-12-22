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
        # Collect transitive dependents, ordered topologically by depth
        objs = {}
        stack = list(self._dependents)
        while stack:
            cell = stack.pop()
            if id(cell) in objs:
                continue
            objs[id(cell)] = cell
            stack.extend(cell._dependents)
        ordered = sorted(objs.values(), key=lambda c: c._depth)
        changed = []
        for cell in ordered:
            old = cell._value
            new = cell._compute()
            if new != old:
                cell._value = new
                changed.append(cell)
        for cell in changed:
            for cb in list(cell._callbacks):
                cb(cell._value)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        self._depth = 1 + max((getattr(i, "_depth", 0) for i in self._inputs), default=0)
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
