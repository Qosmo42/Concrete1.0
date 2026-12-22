class BowlingGame:
    def __init__(self):
        self._frames = []
        self._complete = False

    def roll(self, pins):
        if self._complete:
            raise ValueError("cannot roll after the game is complete")
        if not isinstance(pins, int) or isinstance(pins, bool):
            raise ValueError(f"pins must be an integer, got {pins!r}")
        if pins < 0:
            raise ValueError(f"cannot score negative points: {pins}")
        if pins > 10:
            raise ValueError(f"a roll cannot score more than 10 points: {pins}")

        # Determine current frame: start new if none or previous finished
        if not self._frames or self._current_frame_finished():
            self._frames.append([])
        current = self._frames[-1]
        frame_no = len(self._frames) - 1

        if frame_no < 9:
            if len(current) == 1:
                if current[0] + pins > 10:
                    raise ValueError(
                        f"two rolls in a frame cannot score more than 10 points: {current[0]} + {pins}"
                    )
            current.append(pins)
        else:
            self._validate_tenth(pins, current)
            current.append(pins)
            if self._tenth_finished():
                self._complete = True

    def _current_frame_finished(self):
        frame = self._frames[-1]
        if len(self._frames) < 10:
            return len(frame) == 1 and frame[0] == 10 or len(frame) == 2
        return self._tenth_finished()

    def _tenth_finished(self):
        if len(self._frames) < 10:
            return False
        f = self._frames[9]
        if len(f) >= 3:
            return True
        if len(f) == 2:
            return f[0] != 10 and f[0] + f[1] < 10
        return False

    def _validate_tenth(self, pins, current):
        if len(current) == 1:
            if current[0] != 10 and current[0] + pins > 10:
                raise ValueError(
                    f"two rolls in the tenth frame cannot score more than 10 points: {current[0]} + {pins}"
                )
        elif len(current) == 2:
            if current[0] == 10:
                if current[1] != 10 and current[1] + pins > 10:
                    raise ValueError(
                        f"bonus rolls after a strike in the tenth frame cannot score more than 10 points: {current[1]} + {pins}"
                    )
            elif current[0] + current[1] == 10:
                pass  # spare bonus: fresh rack
            else:
                raise ValueError("cannot throw bonus with an open tenth frame")

    def score(self):
        if len(self._frames) < 10:
            raise ValueError("cannot score an incomplete game")
        if not self._tenth_finished():
            raise ValueError("cannot score until all bonus rolls are thrown")
        flat = [p for frame in self._frames for p in frame]
        total = 0
        idx = 0
        for frame_no in range(9):
            frame = self._frames[frame_no]
            if len(frame) == 1 and frame[0] == 10:
                total += 10 + flat[idx + 1] + flat[idx + 2]
                idx += 1
            elif len(frame) == 2 and frame[0] + frame[1] == 10:
                total += 10 + flat[idx + 2]
                idx += 2
            else:
                total += sum(frame)
                idx += len(frame)
        total += sum(self._frames[9])
        return total
