class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-9
        self._current = []  # rolls in current frame (frames 0-8)
        self._tenth = []  # rolls in 10th frame
        self._complete = False

    def roll(self, pins):
        if self._complete:
            raise ValueError("cannot roll after game is complete")
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("pins cannot be negative")
        if pins > 10:
            raise ValueError("pins cannot be more than 10")

        if self._frame < 9:
            if len(self._current) == 1 and self._current[0] != 10:
                if self._current[0] + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 points")
            self._rolls.append(pins)
            self._current.append(pins)
            if pins == 10 or len(self._current) == 2:
                self._frame += 1
                self._current = []
        else:
            # 10th frame
            if len(self._tenth) == 1:
                if self._tenth[0] != 10 and self._tenth[0] + pins > 10:
                    raise ValueError("two rolls in the tenth frame cannot score more than 10 points")
            elif len(self._tenth) == 2:
                first, second = self._tenth
                if first == 10 and second != 10 and second + pins > 10:
                    raise ValueError("bonus rolls after a strike in the tenth frame cannot score more than 10 points")
                # if first==10 and second==10, pins 0-10 ok
                # if spare, pins 0-10 ok
                # open case already complete, handled above
            self._rolls.append(pins)
            self._tenth.append(pins)
            if len(self._tenth) == 2 and self._tenth[0] != 10 and self._tenth[0] + self._tenth[1] < 10:
                self._complete = True
            elif len(self._tenth) == 3:
                self._complete = True

    def score(self):
        if not self._complete:
            raise ValueError("game is not complete")
        total = 0
        idx = 0
        for frame in range(9):
            if self._rolls[idx] == 10:  # strike
                total += 10 + self._rolls[idx + 1] + self._rolls[idx + 2]
                idx += 1
            elif self._rolls[idx] + self._rolls[idx + 1] == 10:  # spare
                total += 10 + self._rolls[idx + 2]
                idx += 2
            else:
                total += self._rolls[idx] + self._rolls[idx + 1]
                idx += 2
        # 10th frame: sum remaining
        total += sum(self._rolls[idx:])
        return total
