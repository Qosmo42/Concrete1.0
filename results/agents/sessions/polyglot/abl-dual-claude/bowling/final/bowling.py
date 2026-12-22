class BowlingGame:
    def __init__(self):
        self._rolls = []
        self._frame = 0  # 0-9
        self._frame_rolls = []  # rolls in current frame
        self._complete = False

    def roll(self, pins):
        if self._complete:
            raise ValueError("cannot roll after the game is complete")
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"pins must be an integer, got {pins!r}")
        if pins < 0:
            raise ValueError(f"cannot roll negative pins: {pins}")
        if pins > 10:
            raise ValueError(f"cannot roll more than 10 pins: {pins}")

        if self._frame < 9:
            self._roll_regular(pins)
        else:
            self._roll_tenth(pins)

    def _roll_regular(self, pins):
        if len(self._frame_rolls) == 1:
            first = self._frame_rolls[0]
            if first + pins > 10:
                raise ValueError(
                    f"two rolls in a frame cannot score more than 10 pins: {first} + {pins}"
                )
        self._rolls.append(pins)
        self._frame_rolls.append(pins)
        if pins == 10 and len(self._frame_rolls) == 1:
            self._advance_frame()
        elif len(self._frame_rolls) == 2:
            self._advance_frame()

    def _advance_frame(self):
        self._frame += 1
        self._frame_rolls = []

    def _roll_tenth(self, pins):
        fr = self._frame_rolls
        if len(fr) == 1:
            first = fr[0]
            if first != 10 and first + pins > 10:
                raise ValueError(
                    f"two rolls in the tenth frame cannot score more than 10 pins: {first} + {pins}"
                )
        elif len(fr) == 2:
            first, second = fr
            if first != 10 and first + second != 10:
                # Should not happen: open tenth ends after 2 rolls
                raise ValueError("cannot throw bonus with an open tenth frame")
            if first == 10 and second != 10 and second + pins > 10:
                raise ValueError(
                    f"bonus rolls after a strike in the tenth frame cannot score more than 10 pins: {second} + {pins}"
                )
            # third roll completes game
        elif len(fr) >= 3:
            raise ValueError("cannot roll after the game is complete")

        self._rolls.append(pins)
        fr.append(pins)

        if len(fr) == 2:
            if fr[0] != 10 and fr[0] + fr[1] < 10:
                self._complete = True
        elif len(fr) == 3:
            self._complete = True

    def score(self):
        if not self._complete:
            raise ValueError("cannot score an incomplete game")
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
        # tenth frame: sum of remaining rolls
        total += sum(rolls[idx:])
        return total
