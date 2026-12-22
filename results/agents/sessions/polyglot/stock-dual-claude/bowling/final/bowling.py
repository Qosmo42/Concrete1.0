class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-8 normal, 9 tenth
        self._current_first = None  # first roll of current normal frame
        self._tenth = []  # rolls in tenth frame

    def _is_complete(self):
        if self._frame < 9:
            return False
        if len(self._tenth) == 2:
            # complete only if open frame
            return self._tenth[0] != 10 and sum(self._tenth) < 10
        return len(self._tenth) == 3

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("cannot roll negative pins")
        if pins > 10:
            raise ValueError("cannot roll more than 10 pins")
        if self._is_complete():
            raise ValueError("game is already complete; cannot roll again")

        if self._frame < 9:
            if self._current_first is None:
                # first roll
                self._rolls.append(pins)
                if pins == 10:
                    self._frame += 1
                else:
                    self._current_first = pins
            else:
                if self._current_first + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 pins")
                self._rolls.append(pins)
                self._current_first = None
                self._frame += 1
        else:
            # tenth frame
            if len(self._tenth) == 0:
                self._tenth.append(pins)
                self._rolls.append(pins)
            elif len(self._tenth) == 1:
                first = self._tenth[0]
                if first != 10 and first + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 pins")
                self._tenth.append(pins)
                self._rolls.append(pins)
            elif len(self._tenth) == 2:
                first, second = self._tenth
                # only reachable if strike or spare
                if first == 10 and second != 10 and second + pins > 10:
                    raise ValueError("bonus rolls after a strike in the last frame cannot score more than 10 pins")
                # if first !=10 (spare) or second==10, pins 0-10 already checked
                self._tenth.append(pins)
                self._rolls.append(pins)
            else:
                raise ValueError("game is already complete; cannot roll again")

    def score(self):
        if not self._is_complete():
            raise ValueError("game is incomplete; cannot score yet")
        total = 0
        idx = 0
        rolls = self._rolls
        for frame in range(9):
            if rolls[idx] == 10:  # strike
                total += 10 + rolls[idx + 1] + rolls[idx + 2]
                idx += 1
            elif rolls[idx] + rolls[idx + 1] == 10:  # spare
                total += 10 + rolls[idx + 2]
                idx += 2
            else:
                total += rolls[idx] + rolls[idx + 1]
                idx += 2
        total += sum(rolls[idx:])
        return total
