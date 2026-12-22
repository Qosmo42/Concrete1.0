class Scale:
    _SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    _FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    _PC = {
        "C": 0, "B#": 0,
        "C#": 1, "Db": 1,
        "D": 2,
        "D#": 3, "Eb": 3,
        "E": 4, "Fb": 4,
        "F": 5, "E#": 5,
        "F#": 6, "Gb": 6,
        "G": 7,
        "G#": 8, "Ab": 8,
        "A": 9,
        "A#": 10, "Bb": 10,
        "B": 11, "Cb": 11,
    }
    _MAJOR_FLAT = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
    _MINOR_FLAT = {"D", "G", "C", "F", "Bb", "Eb"}  # letter+accidental, case-insensitive check via normalized

    def __init__(self, tonic):
        self.tonic = tonic
        # Normalize: letter uppercase, accidental '#' or 'b' (lowercase b)
        letter = tonic[0].upper()
        acc = tonic[1:]
        if acc:
            acc = "#" if "#" in acc else "b"
        self._normalized = letter + acc
        self._pc = self._PC[self._normalized]
        self._use_flats = self._determine_flats(letter, acc)

    def _determine_flats(self, letter, acc):
        name = letter + acc
        is_minor = self.tonic[0].islower()
        if is_minor:
            if name in self._MINOR_FLAT:
                return True
            # sharp minor: E, B, F#, C#, G#, D# ; natural a -> sharps
            if name in {"E", "B", "F#", "C#", "G#", "D#", "A"}:
                return False
        else:
            if name in self._MAJOR_FLAT:
                return True
            if name in {"G", "D", "A", "E", "B", "F#", "C"}:
                return False
        # Fallback by accidental
        if acc == "b":
            return True
        return False

    def _scale_list(self):
        return self._FLAT if self._use_flats else self._SHARP

    def chromatic(self):
        lst = self._scale_list()
        return [lst[(self._pc + i) % 12] for i in range(12)]

    def interval(self, intervals):
        lst = self._scale_list()
        steps = {"m": 1, "M": 2, "A": 3}
        result = [self._normalized]
        pc = self._pc
        for ch in intervals:
            pc = (pc + steps[ch]) % 12
            result.append(lst[pc])
        return result
