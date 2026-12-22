class BowlingGame:
    """Keeps track of the score of a game of bowling."""

    def __init__(self):
        self._rolls = []

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("a roll cannot score negative points")
        if pins > 10:
            raise ValueError("a roll cannot score more than 10 points")

        if len(self._rolls) == 21:
            raise ValueError("cannot roll after the game is complete")

        frame = self._current_frame()
        start = self._frame_start(frame)
        rolls_in_frame = len(self._rolls) - start

        if rolls_in_frame == 0:
            # First roll of a frame: at most 10 pins.
            pass
        elif rolls_in_frame == 1:
            first = self._rolls[start]
            if first == 10:
                # Strike: the frame is already over; this roll starts a
                # new frame (or a bonus roll in the tenth frame).
                pass
            elif first + pins > 10:
                raise ValueError(
                    "two rolls in a frame cannot score more than 10 points"
                )
        else:
            # Third roll: only valid as a bonus roll in the tenth frame.
            if frame != 9:
                raise ValueError("cannot roll after the tenth frame is complete")
            if self._rolls[start] != 10:
                raise ValueError(
                    "cannot roll after a spare in the tenth frame"
                )

        self._rolls.append(pins)

    def score(self):
        if len(self._rolls) < 20:
            raise ValueError("an incomplete game cannot be scored")

        self._validate_tenth_frame()

        total = 0
        index = 0
        for _ in range(10):
            if self._rolls[index] == 10:
                # Strike: 10 plus the next two rolls.
                total += 10 + self._rolls[index + 1] + self._rolls[index + 2]
                index += 1
            elif self._rolls[index] + self._rolls[index + 1] == 10:
                # Spare: 10 plus the next roll.
                total += 10 + self._rolls[index + 2]
                index += 2
            else:
                # Open frame.
                total += self._rolls[index] + self._rolls[index + 1]
                index += 2
        return total

    # -- helpers -----------------------------------------------------------

    def _frame_start(self, frame_index):
        """Return the index of the first roll of the given frame."""
        position = 0
        for i in range(frame_index):
            if self._rolls[position] == 10:
                position += 1
            else:
                position += 2
        return position

    def _current_frame(self):
        """Return the index (0-9) of the frame the next roll belongs to."""
        position = 0
        for frame in range(10):
            start = position
            if position >= len(self._rolls):
                return frame
            if self._rolls[position] == 10 and frame < 9:
                # Strike ends the frame after a single roll.
                position += 1
            elif frame == 9:
                # Tenth frame: up to three rolls.
                position += 1
                if position - start >= 3:
                    return frame
            else:
                position += 1
                if position - start >= 2:
                    continue
                # Frame not yet complete; the next roll belongs to it.
                return frame
        return 9

    def _validate_tenth_frame(self):
        start = self._frame_start(9)
        first = self._rolls[start]
        if first == 10:
            # Strike: two bonus rolls are required.
            if len(self._rolls) < start + 3:
                raise ValueError(
                    "bonus rolls for a strike in the last frame must be "
                    "rolled before score can be calculated"
                )
            second = self._rolls[start + 1]
            third = self._rolls[start + 2]
            if second != 10 and second + third > 10:
                raise ValueError(
                    "bonus rolls after a strike in the last frame cannot "
                    "score more than 10 points unless one is a strike"
                )
        elif first + self._rolls[start + 1] == 10:
            # Spare: one bonus roll is required.
            if len(self._rolls) < start + 3:
                raise ValueError(
                    "bonus roll for a spare in the last frame must be "
                    "rolled before score can be calculated"
                )
        else:
            # Open tenth frame: exactly two rolls.
            if len(self._rolls) != start + 2:
                raise ValueError("invalid tenth frame")