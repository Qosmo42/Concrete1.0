import secrets
import string
import weakref


class Robot:
    _robots = weakref.WeakSet()

    def __init__(self):
        self._name = None
        Robot._robots.add(self)

    @property
    def name(self):
        if self._name is None:
            self._name = self._generate_unique_name()
        return self._name

    def _generate_unique_name(self):
        used = {
            robot._name
            for robot in list(Robot._robots)
            if robot is not self and robot._name is not None
        }
        while True:
            candidate = (
                "".join(secrets.choice(string.ascii_uppercase) for _ in range(2))
                + "".join(secrets.choice(string.digits) for _ in range(3))
            )
            if candidate not in used:
                return candidate

    def reset(self):
        self._name = None
