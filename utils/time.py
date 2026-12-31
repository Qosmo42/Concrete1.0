# utils/time.py
import re

class TimeConverter:
    """
    Converts a time string like '10m', '2h', '3d' into seconds.
    """

    TIME_UNITS = {
        "s": 1,
        "m": 60,
        "h": 3600,
        "d": 86400,
        "w": 604800
    }

    @staticmethod
    def convert(time_str: str) -> int | None:
        """
        Convert a string into seconds.

        Args:
            time_str (str): A time string like '10m', '2h', '3d'.

        Returns:
            int: Number of seconds, or None if invalid.
        """
        time_str = time_str.strip().lower()
        pattern = r"^(\d+)([smhdw])$"
        match = re.match(pattern, time_str)

        if not match:
            return None

        amount, unit = match.groups()
        seconds = int(amount) * TimeConverter.TIME_UNITS.get(unit, 0)
        return seconds if seconds > 0 else None