class BowlingGame:
    def __init__(self):
        self._frames = []  # completed frames
        self._current = []  # rolls in current frame

    def roll(self, pins):
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError("pins must be an integer")
        if pins < 0:
            raise ValueError("pins cannot be negative")
        if pins > 10:
            raise ValueError("pins cannot be more than 10")

        frame_no = len(self._frames) + 1  # 1-indexed current frame

        if frame_no < 10:
            if len(self._current) == 1 and self._current[0] != 10:
                if self._current[0] + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 points")
            self._current.append(pins)
            if pins == 10 or len(self._current) == 2:
                self._frames.append(self._current)
                self._current = []
        elif frame_no == 10:
            if len(self._current) == 0:
                self._current.append(pins)
            elif len(self._current) == 1:
                first = self._current[0]
                if first != 10 and first + pins > 10:
                    raise ValueError("two rolls in the tenth frame cannot score more than 10 points")
                self._current.append(pins)
                if first != 10 and first + pins < 10:
                    # open frame complete
                    self._frames.append(self._current)
                    self._current = []
                # strike or spare: need bonus roll(s)
            elif len(self._current) == 2:
                first, second = self._current
                if first == 10 and second != 10 and second + pins > 10:
                    raise ValueError("bonus rolls after a strike in the tenth frame cannot score more than 10 points")
                self._current.append(pins)
                self._frames.append(self._current)
                self._current = []
            else:
                raise ValueError("tenth frame is already complete")
        else:
            raise ValueError("game already has ten frames")

    def score(self):
        if len(self._frames) < 10 or self._current:
            raise ValueError("game is incomplete")
        # Flatten first 9 frames for bonus lookup
        flat = []
        for f in self._frames:
            flat.extend(f)
        total = 0
        idx = 0
        for frame in self._frames[:9]:
            if frame == [10]:
                total += 10 + flat[idx+1] + flat[idx+2]
                idx += 1
            elif len(frame) == 2 and sum(frame) == 10:
                total += 10 + flat[idx+2]
                idx += 2
            else:
                total += sum(frame)
                idx += 2
        total += sum(self._frames[9])
        return total
