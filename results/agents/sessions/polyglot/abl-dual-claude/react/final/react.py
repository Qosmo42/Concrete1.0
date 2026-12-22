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
            # Still propagate? No change, downstream unchanged. Skip.
            # But to be safe if equal, nothing changes.
            self._value = new_value
            return
        self._value = new_value
        # Collect downstream compute cells
        seen = set()
        stack = list(self._dependents)
        downstream = []
        while stack:
            cell = stack.pop()
            if id(cell) in seen:
                continue
            seen.add(id(cell))
            downstream.append(cell)
            stack.extend(cell._dependents)
        # Topological order by depth
        downstream.sort(key=lambda c: c._depth)
        old_values = {id(c): c.value for c in downstream}
        for cell in downstream:
            cell._recompute()
        # Fire callbacks after stable state
        for cell in downstream:
            if cell.value != old_values[id(cell)]:
                for cb in list(cell._callbacks):
                    cb(cell.value)


class ComputeCell:
    def __init__(self, inputs, compute_function):
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        self._dependents = []
        self._depth = 1 + max((getattr(i, "_depth", 0) for i in self._inputs), default=0)
        self.value = self._compute_function([i.value for i in self._inputs])
        for inp in self._inputs:
            inp._dependents.append(self)

    def _recompute(self):
        self.value = self._compute_function([i.value for i in self._inputs])

    def add_callback(self, callback):
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def remove_callback(self, callback):
        if callback in self._callbacks:
            self._callbacks.remove(callback)
