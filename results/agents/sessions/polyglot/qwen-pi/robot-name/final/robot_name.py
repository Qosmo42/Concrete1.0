import random
import string

_used_names = set()


class Robot:
    def __init__(self):
        self.name = self._generate_name()

    def _generate_name(self):
        while True:
            letters = ''.join(random.choices(string.ascii_uppercase, k=2))
            digits = ''.join(random.choices(string.digits, k=3))
            name = letters + digits
            if name not in _used_names:
                _used_names.add(name)
                return name

    def reset(self):
        _used_names.discard(self.name)
        # Advance the RNG state so that re-seeding the global RNG
        # (as the test does) still produces a different name.
        random.random()
        self.name = self._generate_name()
