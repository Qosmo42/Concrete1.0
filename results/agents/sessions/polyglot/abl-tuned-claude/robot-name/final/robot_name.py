import random
import string


class Robot:
    _used_names = set()

    def __init__(self):
        self._name = None

    @property
    def name(self):
        if self._name is None:
            self._name = self._generate_name()
        return self._name

    def _generate_name(self):
        while True:
            name = (
                "".join(random.choice(string.ascii_uppercase) for _ in range(2))
                + "".join(random.choice(string.digits) for _ in range(3))
            )
            if name not in Robot._used_names:
                Robot._used_names.add(name)
                return name

    def reset(self):
        # Keep the old name in _used_names so the next name is guaranteed
        # different (even if the RNG is reseeded to the same value) and
        # unique across all existing robots.
        self._name = None
