class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-8 normal, 9 tenth
        self._frame_rolls = []  # rolls in current frame
        self._complete = False

    def roll(self, pins):
        if self._complete:
            raise ValueError("cannot roll after game is complete")
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"pins must be an integer, got {pins!r}")
        if pins < 0:
            raise ValueError(f"pins cannot be negative: {pins}")
        if pins > 10:
            raise ValueError(f"pins cannot be more than 10: {pins}")

        if self._frame < 9:
            if len(self._frame_rolls) == 0:
                # first roll, 0-10 already checked
                pass
            else:
                if self._frame_rolls[0] + pins > 10:
                    raise ValueError(
                        f"two rolls in a frame cannot score more than 10 points: "
                        f"{self._frame_rolls[0]} + {pins}"
                    )
            self._rolls.append(pins)
            self._frame_rolls.append(pins)
            if pins == 10 and len(self._frame_rolls) == 1:
                # strike
                self._frame += 1
                self._frame_rolls = []
            elif len(self._frame_rolls) == 2:
                self._frame += 1
                self._frame_rolls = []
        else:
            # tenth frame
            fr = self._frame_rolls
            if len(fr) == 0:
                pass
            elif len(fr) == 1:
                if fr[0] != 10 and fr[0] + pins > 10:
                    raise ValueError(
                        f"two rolls in the tenth frame cannot score more than 10 points: "
                        f"{fr[0]} + {pins}"
                    )
            elif len(fr) == 2:
                # third roll only if strike or spare
                if fr[0] == 10:
                    if fr[1] != 10 and fr[1] + pins > 10:
                        raise ValueError(
                            f"bonus rolls after a strike in the tenth frame cannot score more than 10 points: "
                            f"{fr[1]} + {pins}"
                        )
                elif fr[0] + fr[1] == 10:
                    pass  # spare bonus, 0-10 already checked
                else:
                    raise ValueError("cannot throw bonus with an open tenth frame")
            else:
                raise ValueError("cannot roll after bonus rolls for tenth frame")
            self._rolls.append(pins)
            self._frame_rolls.append(pins)
            # check completion
            if len(self._frame_rolls) == 2 and self._frame_rolls[0] != 10 and sum(self._frame_rolls) < 10:
                self._complete = True
            elif len(self._frame_rolls) == 3:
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
        # tenth frame: sum remaining
        total += sum(self._rolls[idx:])
        return total
