class BowlingGame:
    def __init__(self):
        self._rolls = []

    def _state(self):
        """Return (frame_index, rolls_in_current_frame, complete)."""
        rolls = self._rolls
        idx = 0
        for frame in range(9):
            if idx >= len(rolls):
                return frame, [], False
            if rolls[idx] == 10:
                idx += 1
                continue
            if idx + 1 >= len(rolls):
                return frame, rolls[idx:], False
            idx += 2
        # Tenth frame
        remaining = rolls[idx:]
        if not remaining:
            return 9, [], False
        if len(remaining) == 1:
            return 9, remaining, False
        if len(remaining) == 2:
            if remaining[0] == 10 or remaining[0] + remaining[1] == 10:
                return 9, remaining, False
            return 9, remaining, True
        if len(remaining) >= 3:
            return 9, remaining, True
        return 9, remaining, False

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"pins must be an integer, got {pins!r}")
        if pins < 0:
            raise ValueError(f"cannot roll negative pins: {pins}")
        if pins > 10:
            raise ValueError(f"cannot roll more than 10 pins: {pins}")

        frame, current, complete = self._state()
        if complete:
            raise ValueError("game is already complete, cannot roll again")

        if frame < 9:
            if len(current) == 1:
                if current[0] + pins > 10:
                    raise ValueError(
                        f"two rolls in a frame cannot score more than 10 pins: "
                        f"{current[0]} + {pins}"
                    )
        else:
            if len(current) == 1:
                if current[0] != 10 and current[0] + pins > 10:
                    raise ValueError(
                        f"two rolls in the tenth frame cannot score more than 10 pins: "
                        f"{current[0]} + {pins}"
                    )
            elif len(current) == 2:
                # Only reachable if first was strike or spare
                if current[0] == 10 and current[1] != 10 and current[1] + pins > 10:
                    raise ValueError(
                        f"bonus rolls after a strike in the tenth frame cannot score "
                        f"more than 10 pins when the first bonus is not a strike: "
                        f"{current[1]} + {pins}"
                    )
        self._rolls.append(pins)

    def score(self):
        frame, _current, complete = self._state()
        if not complete:
            raise ValueError("cannot score an incomplete game")
        rolls = self._rolls
        total = 0
        idx = 0
        for _ in range(9):
            if rolls[idx] == 10:
                total += 10 + rolls[idx + 1] + rolls[idx + 2]
                idx += 1
            elif rolls[idx] + rolls[idx + 1] == 10:
                total += 10 + rolls[idx + 2]
                idx += 2
            else:
                total += rolls[idx] + rolls[idx + 1]
                idx += 2
        total += sum(rolls[idx:])
        return total
