class Scale:
    # Pitch classes 0-11 = C, C#/Db, D, ...
    _SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    _FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    _LETTER_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

    _SHARP_MAJOR = {"C", "G", "D", "A", "E", "B", "F#"}
    _FLAT_MAJOR = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
    _SHARP_MINOR = {"A", "E", "B", "F#", "C#", "G#", "D#"}  # a, e, b, f#, c#, g#, d#
    _FLAT_MINOR = {"D", "G", "C", "F", "Bb", "Eb"}  # d, g, c, f, bb, eb

    def __init__(self, tonic):
        self.tonic = tonic
        # Normalize: uppercase letter, accidental as given (# or b)
        letter = tonic[0].upper()
        accidental = tonic[1:] if len(tonic) > 1 else ""
        # accidental may be '#' or 'b'/'B'
        if accidental:
            accidental = "#" if accidental[0] == "#" else "b"
        self._normalized = letter + accidental
        self._is_minor = tonic[0].islower()
        pc = self._LETTER_PC[letter]
        if accidental == "#":
            pc += 1
        elif accidental == "b":
            pc -= 1
        self._pc = pc % 12
        self._use_sharps = self._determine_sharps()

    def _determine_sharps(self):
        name = self._normalized
        if self._is_minor:
            if name in self._SHARP_MINOR:
                return True
            if name in self._FLAT_MINOR:
                return False
        else:
            if name in self._SHARP_MAJOR:
                return True
            if name in self._FLAT_MAJOR:
                return False
        # Fallback: accidental decides; natural defaults to sharps (ascending)
        if "#" in name:
            return True
        if "b" in name:
            return False
        return True

    def _names(self):
        return self._SHARP_NAMES if self._use_sharps else self._FLAT_NAMES

    def chromatic(self):
        names = self._names()
        return [names[(self._pc + i) % 12] for i in range(12)]

    def interval(self, intervals):
        steps = {"m": 1, "M": 2, "A": 3}
        names = self._names()
        result = [self._normalized]
        pc = self._pc
        for interval in intervals:
            pc = (pc + steps[interval]) % 12
            result.append(names[pc])
        return result
