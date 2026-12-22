class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-8 normal, 9 tenth
        self._current = []  # rolls in current normal frame
        self._tenth = []  # rolls in tenth frame

    def _is_complete(self):
        if self._frame < 9:
            return False
        if len(self._tenth) == 3:
            return True
        if len(self._tenth) == 2:
            first, second = self._tenth
            return first != 10 and first + second < 10
        return False

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer number of pins")
        if pins < 0:
            raise ValueError("cannot roll negative pins")
        if pins > 10:
            raise ValueError("cannot roll more than 10 pins")
        if self._is_complete():
            raise ValueError("game already complete, cannot roll more balls")

        if self._frame < 9:
            if not self._current:
                self._rolls.append(pins)
                if pins == 10:
                    self._frame += 1
                else:
                    self._current = [pins]
            else:
                if self._current[0] + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 pins")
                self._rolls.append(pins)
                self._current = []
                self._frame += 1
        else:
            # tenth frame
            if len(self._tenth) == 0:
                self._tenth = [pins]
                self._rolls.append(pins)
            elif len(self._tenth) == 1:
                first = self._tenth[0]
                if first != 10 and first + pins > 10:
                    raise ValueError("two rolls in the tenth frame cannot score more than 10 pins")
                self._tenth.append(pins)
                self._rolls.append(pins)
            elif len(self._tenth) == 2:
                first, second = self._tenth
                if first != 10 and first + second < 10:
                    raise ValueError("cannot throw bonus with an open tenth frame")
                if first == 10 and second != 10 and second + pins > 10:
                    raise ValueError("invalid fill balls in the tenth frame")
                self._tenth.append(pins)
                self._rolls.append(pins)
            else:
                raise ValueError("game already complete, cannot roll more balls")

    def score(self):
        if not self._is_complete():
            raise ValueError("game is not complete, cannot score yet")
        rolls = self._rolls
        total = 0
        idx = 0
        for frame in range(9):
            if rolls[idx] == 10:  # strike
                total += 10 + rolls[idx+1] + rolls[idx+2]
                idx += 1
            elif rolls[idx] + rolls[idx+1] == 10:  # spare
                total += 10 + rolls[idx+2]
                idx += 2
            else:
                total += rolls[idx] + rolls[idx+1]
                idx += 2
        # tenth frame: sum remaining
        total += sum(rolls[idx:])
        return total
