class BowlingGame:
    def __init__(self):
        self.rolls = []

    def _parse_state(self):
        """Return (complete, tenth_rolls) parsing existing rolls.
        Assumes rolls already validated."""
        i = 0
        for frame in range(9):
            if i >= len(self.rolls):
                return False, []
            if self.rolls[i] == 10:
                i += 1
            else:
                if i + 1 >= len(self.rolls):
                    return False, []
                i += 2
        tenth = self.rolls[i:]
        if len(tenth) < 2:
            return False, tenth
        if tenth[0] == 10:
            return len(tenth) >= 3, tenth
        if tenth[0] + tenth[1] == 10:
            return len(tenth) >= 3, tenth
        return True, tenth

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("cannot roll negative pins")
        if pins > 10:
            raise ValueError("cannot roll more than 10 pins")

        complete, tenth = self._parse_state()
        if complete:
            raise ValueError("game is already complete, cannot roll again")

        # Determine position: if we are in first 9 frames, check second-roll limit
        # Re-parse to find current frame
        i = 0
        in_tenth = False
        for frame in range(9):
            if i >= len(self.rolls):
                break
            if self.rolls[i] == 10:
                i += 1
            else:
                if i + 1 >= len(self.rolls):
                    # second roll of this frame
                    if self.rolls[i] + pins > 10:
                        raise ValueError("two rolls in a frame cannot score more than 10 pins")
                    break
                i += 2
        else:
            in_tenth = True
        if i >= len(self.rolls) and not in_tenth:
            # shouldn't happen, but treat as new frame
            pass
        # If loop broke due to incomplete first 9, already checked; if we finished 9 frames, in_tenth
        # Detect tenth by checking if 9 frames consumed
        # Recompute: if i is at tenth start
        # Simpler: check if tenth parsing consumed all 9 frames
        # We set in_tenth only via for-else; also if i points beyond 9 frames consumption
        # Actually for-else triggers when no break, i.e., all 9 frames complete.
        if in_tenth:
            if len(tenth) == 1:
                if tenth[0] != 10 and tenth[0] + pins > 10:
                    raise ValueError("two rolls in the tenth frame cannot score more than 10 pins")
            elif len(tenth) == 2:
                if tenth[0] == 10 and tenth[1] != 10 and tenth[1] + pins > 10:
                    raise ValueError("bonus rolls in the tenth frame cannot score more than 10 pins")
                # if tenth[0] <10 and spare, any pins 0-10 ok
                # if tenth[0]==10 and tenth[1]==10, any ok
        self.rolls.append(pins)

    def score(self):
        complete, _ = self._parse_state()
        if not complete:
            raise ValueError("cannot score an incomplete game")
        total = 0
        i = 0
        for frame in range(9):
            if self.rolls[i] == 10:
                total += 10 + self.rolls[i+1] + self.rolls[i+2]
                i += 1
            elif self.rolls[i] + self.rolls[i+1] == 10:
                total += 10 + self.rolls[i+2]
                i += 2
            else:
                total += self.rolls[i] + self.rolls[i+1]
                i += 2
        total += sum(self.rolls[i:])
        return total
