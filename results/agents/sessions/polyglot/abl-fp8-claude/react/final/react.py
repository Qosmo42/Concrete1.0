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
            # Still propagate? No change, so downstream unchanged.
            # Keep simple: return early to avoid spurious work.
            # But if equal, values identical anyway.
            self._value = new_value
            return
        self._value = new_value
        self._propagate()

    def _propagate(self):
        seen = {}
        stack = list(self._dependents)
        while stack:
            cell = stack.pop()
            if id(cell) in seen:
                continue
            seen[id(cell)] = cell
            stack.extend(cell._dependents)
        ordered = sorted(seen.values(), key=lambda c: c._depth)
        old_values = {id(c): c._value for c in ordered}
        for cell in ordered:
            cell._recompute()
        for cell in ordered:
            if cell._value != old_values[id(cell)]:
                for cb in list(cell._callbacks):
                    cb(cell._value)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        self._depth = 1 + max((getattr(inp, "_depth", 0) for inp in self._inputs), default=0)
        for inp in self._inputs:
            inp._dependents.append(self)
        self._value = self._compute()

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
