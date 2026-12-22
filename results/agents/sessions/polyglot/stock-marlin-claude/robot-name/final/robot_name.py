import random
import string


class Robot:
    _used_names = set()

    def __init__(self):
        self._name = None

    @property
    def name(self):
        if self._name is None:
            self._name = self._generate_unique_name()
        return self._name

    @classmethod
    def _generate_unique_name(cls):
        # Never reuse a name that has ever been issued. This guarantees
        # uniqueness among existing robots, and also makes reset()
        # produce a different name even if the RNG is reseeded to the
        # same state (the first candidate will be seen as used).
        while True:
            candidate = (
                "".join(random.choices(string.ascii_uppercase, k=2))
                + "".join(random.choices(string.digits, k=3))
            )
            if candidate not in cls._used_names:
                cls._used_names.add(candidate)
                return candidate

    def reset(self):
        self._name = None
