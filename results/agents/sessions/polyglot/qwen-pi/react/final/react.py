"""A basic reactive system.

Cells hold values.  ``InputCell`` values are settable directly, while
``ComputeCell`` values are derived from other cells via a compute function.

When an input cell's value changes, the change is propagated through the
dependency graph so that every affected cell reaches a new stable state.  A
cell's callbacks are only invoked once, after the system has settled, and only
if the cell's value in the new stable state differs from its value in the
previous stable state.
"""


class _Cell:
    """Common bookkeeping shared by every kind of cell."""

    def __init__(self):
        # Cells that read this cell's value.
        self._dependents = set()
        # Cells this cell reads.  Kept as a list so that the order in which
        # inputs are handed to a compute function is preserved.
        self._dependencies = []
        # True while this cell's value is known to be up to date.
        self._clean = True

    def _add_dependency(self, other):
        if other not in self._dependencies:
            self._dependencies.append(other)
        other._dependents.add(self)

    def _invalidate(self):
        """Mark this cell (and everything downstream) as possibly stale."""
        if not self._clean:
            return
        self._clean = False
        for dependent in list(self._dependents):
            dependent._invalidate()

    def _recompute(self):
        """Bring this cell up to date, returning whether its value changed."""
        if self._clean:
            return False

        # Refresh dependencies first; they may change our value too.
        changed = False
        for dependency in self._dependencies:
            if dependency._recompute():
                changed = True

        new_value = self._compute_value()
        if new_value != self._value:
            self._value = new_value
            changed = True

        self._clean = True
        return changed

    def _compute_value(self):
        raise NotImplementedError


class InputCell(_Cell):
    """A cell whose value is set directly."""

    def __init__(self, initial_value):
        super().__init__()
        self._value = initial_value

    @property
    def value(self):
        return self._value

    @value.setter
    def value(self, new_value):
        if new_value == self._value:
            return
        self._value = new_value
        self._invalidate()
        _settle(self)

    def _compute_value(self):
        return self._value


class ComputeCell(_Cell):
    """A cell whose value is computed in terms of other cells."""

    def __init__(self, inputs, compute_function):
        super().__init__()
        self._inputs = list(inputs)
        self._compute_function = compute_function
        self._callbacks = []
        for cell in self._inputs:
            self._add_dependency(cell)
        # Establish the initial value, which also registers us as a dependent
        # of our inputs.
        self._value = None
        self._clean = False
        self._recompute()
        # The initial value is not a change, so it must not be reported to
        # callbacks registered later on.
        self._reported_value = self._value

    @property
    def value(self):
        self._recompute()
        return self._value

    def _compute_value(self):
        return self._compute_function([cell.value for cell in self._inputs])

    def add_callback(self, callback):
        if callback not in self._callbacks:
            self._callbacks.append(callback)

    def remove_callback(self, callback):
        # Removing a callback that was never added (or was already removed) is
        # a no-op.
        try:
            self._callbacks.remove(callback)
        except ValueError:
            pass

    def _fire_callbacks(self):
        if self._reported_value == self._value:
            return
        self._reported_value = self._value
        for callback in list(self._callbacks):
            callback(self.value)


def _settle(cell):
    """Propagate a change from ``cell`` until the system is stable.

    Every cell whose value actually changed is collected first, so that
    callbacks observe a fully settled system and are called at most once per
    change.
    """
    dirty = []
    _collect_dirty(cell, dirty)

    changed = []
    for candidate in dirty:
        if candidate._recompute():
            changed.append(candidate)

    for candidate in changed:
        candidate._fire_callbacks()


def _collect_dirty(cell, seen):
    if cell in seen:
        return
    seen.append(cell)
    for dependent in sorted(cell._dependents, key=id):
        _collect_dirty(dependent, seen)
