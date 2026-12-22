import random
import string


class Robot:
    _used_names = set()

    def __init__(self):
        self._name = None
        self._previous_name = None

    @property
    def name(self):
        if self._name is None:
            while True:
                candidate = (
                    random.choice(string.ascii_uppercase)
                    + random.choice(string.ascii_uppercase)
                    + "".join(random.choice(string.digits) for _ in range(3))
                )
                if candidate not in Robot._used_names and candidate != self._previous_name:
                    break
            Robot._used_names.add(candidate)
            self._name = candidate
        return self._name

    def reset(self):
        if self._name is not None:
            Robot._used_names.discard(self._name)
            self._previous_name = self._name
            self._name = None
