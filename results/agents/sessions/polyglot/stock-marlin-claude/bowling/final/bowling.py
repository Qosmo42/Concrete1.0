class BowlingGame:
    def __init__(self):
        self._rolls = []

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("cannot roll negative pins")
        if pins > 10:
            raise ValueError("cannot roll more than 10 pins")

        # Determine current frame state from existing rolls
        # Parse frames 1-9
        idx = 0
        frame = 0
        while frame < 9:
            if idx >= len(self._rolls):
                # start of this frame
                break
            if self._rolls[idx] == 10:
                idx += 1
                frame += 1
            else:
                if idx + 1 >= len(self._rolls):
                    # second roll of this frame
                    if self._rolls[idx] + pins > 10:
                        raise ValueError("two rolls in a frame cannot score more than 10 points")
                    break
                idx += 2
                frame += 1
        else:
            # completed loop? handled below
            pass

        if frame < 9:
            # In frames 1-9, first roll already validated above; just append
            self._rolls.append(pins)
            return

        # Tenth frame: idx points to start of tenth frame rolls
        tenth = self._rolls[idx:]
        if len(tenth) == 0:
            self._rolls.append(pins)
            return
        if len(tenth) == 1:
            first = tenth[0]
            if first != 10 and first + pins > 10:
                raise ValueError("two rolls in the tenth frame cannot score more than 10 points")
            self._rolls.append(pins)
            return
        if len(tenth) == 2:
            first, second = tenth
            if first == 10:
                # bonus rolls: if second not strike, second+third <=10
                if second != 10 and second + pins > 10:
                    raise ValueError("bonus rolls after a strike in the tenth frame cannot score more than 10 points")
                self._rolls.append(pins)
                return
            elif first + second == 10:
                # spare bonus, any 0-10 already checked
                self._rolls.append(pins)
                return
            else:
                raise ValueError("cannot roll after an open tenth frame")
        # len >=3
        raise ValueError("cannot roll after the game is complete")

    def score(self):
        rolls = self._rolls
        if not rolls:
            raise ValueError("cannot score an unstarted game")
        idx = 0
        total = 0
        for frame in range(9):
            if idx >= len(rolls):
                raise ValueError("cannot score an incomplete game")
            if rolls[idx] == 10:
                if idx + 2 >= len(rolls):
                    raise ValueError("cannot score an incomplete game: strike bonus rolls missing")
                total += 10 + rolls[idx+1] + rolls[idx+2]
                idx += 1
            else:
                if idx + 1 >= len(rolls):
                    raise ValueError("cannot score an incomplete game")
                if rolls[idx] + rolls[idx+1] == 10:
                    if idx + 2 >= len(rolls):
                        raise ValueError("cannot score an incomplete game: spare bonus roll missing")
                    total += 10 + rolls[idx+2]
                else:
                    total += rolls[idx] + rolls[idx+1]
                idx += 2
        # tenth frame
        tenth = rolls[idx:]
        if len(tenth) < 2:
            raise ValueError("cannot score an incomplete game: tenth frame incomplete")
        if tenth[0] == 10:
            if len(tenth) < 3:
                raise ValueError("cannot score an incomplete game: strike bonus rolls missing in tenth frame")
            total += sum(tenth[:3])
        elif tenth[0] + tenth[1] == 10:
            if len(tenth) < 3:
                raise ValueError("cannot score an incomplete game: spare bonus roll missing in tenth frame")
            total += sum(tenth[:3])
        else:
            total += sum(tenth[:2])
        return total
