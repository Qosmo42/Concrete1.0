import random
import string


class Robot:
    _used_names = set()

    def __init__(self):
        self._name = None

    @property
    def name(self):
        if self._name is None:
            while True:
                candidate = (
                    "".join(random.choices(string.ascii_uppercase, k=2))
                    + "".join(random.choices(string.digits, k=3))
                )
                if candidate not in Robot._used_names:
                    Robot._used_names.add(candidate)
                    self._name = candidate
                    break
        return self._name

    def reset(self):
        # Keep old name in _used_names so a reseeded RNG doesn't
        # immediately reproduce the same name; uniqueness is preserved.
        self._name = None
