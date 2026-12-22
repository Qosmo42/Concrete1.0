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
                    "".join(random.choice(string.ascii_uppercase) for _ in range(2))
                    + "".join(random.choice(string.digits) for _ in range(3))
                )
                if candidate not in Robot._used_names:
                    Robot._used_names.add(candidate)
                    self._name = candidate
                    break
        return self._name

    def reset(self):
        self._name = None
