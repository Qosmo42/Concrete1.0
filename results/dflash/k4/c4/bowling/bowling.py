class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-8 normal, 9 tenth
        self._current = []  # rolls in current normal frame
        self._tenth = []  # rolls in tenth frame
        self._complete = False

    def roll(self, pins):
        if self._complete:
            raise ValueError("cannot roll: game already has ten frames")
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"invalid roll: {pins!r} is not an integer number of pins")
        if pins < 0:
            raise ValueError(f"invalid roll: {pins} pins is negative")
        if pins > 10:
            raise ValueError(f"invalid roll: {pins} pins exceeds 10")

        if self._frame < 9:
            if not self._current:
                self._rolls.append(pins)
                if pins == 10:
                    self._frame += 1
                else:
                    self._current = [pins]
            else:
                if self._current[0] + pins > 10:
                    raise ValueError(
                        f"invalid roll: {self._current[0]} + {pins} exceeds 10 pins in a frame"
                    )
                self._rolls.append(pins)
                self._current = []
                self._frame += 1
        else:
            # Tenth frame
            if len(self._tenth) == 0:
                self._tenth = [pins]
                self._rolls.append(pins)
            elif len(self._tenth) == 1:
                first = self._tenth[0]
                if first < 10 and first + pins > 10:
                    raise ValueError(
                        f"invalid roll: {first} + {pins} exceeds 10 pins in the tenth frame"
                    )
                self._tenth.append(pins)
                self._rolls.append(pins)
                if first < 10 and first + pins < 10:
                    self._complete = True
            elif len(self._tenth) == 2:
                first, second = self._tenth
                if first == 10 and second < 10 and second + pins > 10:
                    raise ValueError(
                        f"invalid fill ball: {second} + {pins} exceeds 10 pins after a strike in the tenth frame"
                    )
                # If first < 10, second roll must have made a spare (otherwise game would be complete)
                self._tenth.append(pins)
                self._rolls.append(pins)
                self._complete = True
            else:
                raise ValueError("cannot roll: tenth frame already complete")

    def score(self):
        if not self._complete:
            raise ValueError("cannot score: game is not complete")
        total = 0
        i = 0
        rolls = self._rolls
        for frame in range(9):
            if rolls[i] == 10:  # strike
                total += 10 + rolls[i + 1] + rolls[i + 2]
                i += 1
            elif rolls[i] + rolls[i + 1] == 10:  # spare
                total += 10 + rolls[i + 2]
                i += 2
            else:
                total += rolls[i] + rolls[i + 1]
                i += 2
        # Tenth frame: sum of its rolls
        total += sum(rolls[i:])
        return total
