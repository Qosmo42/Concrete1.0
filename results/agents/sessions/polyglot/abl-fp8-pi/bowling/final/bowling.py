class BowlingGame:
    def __init__(self):
        self._rolls = []

    def _state(self):
        """Return (frame_index, rolls_in_current_frame, tenth_rolls_or_None).
        frame_index 0-8 normal, 9 tenth. If game complete, frame_index=10."""
        idx = 0
        for frame in range(9):
            if idx >= len(self._rolls):
                return frame, []
            if self._rolls[idx] == 10:
                idx += 1
                continue
            if idx + 1 >= len(self._rolls):
                return frame, self._rolls[idx:]
            idx += 2
        # tenth frame
        tenth = self._rolls[idx:]
        if len(tenth) == 0:
            return 9, []
        # determine if complete
        if len(tenth) >= 3:
            return 10, tenth
        if len(tenth) == 2 and tenth[0] != 10 and tenth[0] + tenth[1] < 10:
            return 10, tenth
        return 9, tenth

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"pins must be an integer, got {pins!r}")
        if pins < 0:
            raise ValueError(f"cannot roll negative pins: {pins}")
        if pins > 10:
            raise ValueError(f"cannot roll more than 10 pins: {pins}")

        frame, current = self._state()
        if frame == 10:
            raise ValueError("cannot roll: game already has ten frames")

        if frame < 9:
            if len(current) == 1 and current[0] + pins > 10:
                raise ValueError(f"two rolls in a frame cannot score more than 10 pins: {current[0]} + {pins}")
        else:  # tenth
            if len(current) == 1:
                if current[0] != 10 and current[0] + pins > 10:
                    raise ValueError(f"two rolls in tenth frame cannot score more than 10 pins: {current[0]} + {pins}")
            elif len(current) == 2:
                # third roll
                if current[0] == 10 and current[1] != 10 and current[1] + pins > 10:
                    raise ValueError(f"bonus rolls after a strike in the last frame cannot score more than 10 pins: {current[1]} + {pins}")
                # if first is strike and second is strike, or spare, any 0-10 ok
        self._rolls.append(pins)

    def score(self):
        frame, current = self._state()
        if frame != 10:
            if frame < 9:
                raise ValueError("cannot score an incomplete game")
            raise ValueError("cannot score: bonus rolls for the tenth frame must be rolled first")

        total = 0
        idx = 0
        for _ in range(9):
            if self._rolls[idx] == 10:
                total += 10 + self._rolls[idx+1] + self._rolls[idx+2]
                idx += 1
            elif self._rolls[idx] + self._rolls[idx+1] == 10:
                total += 10 + self._rolls[idx+2]
                idx += 2
            else:
                total += self._rolls[idx] + self._rolls[idx+1]
                idx += 2
        total += sum(self._rolls[idx:])
        return total
