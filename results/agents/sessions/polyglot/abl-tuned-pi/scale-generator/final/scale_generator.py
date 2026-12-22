_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
_BASE_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_FLAT_UPPER = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
_FLAT_LOWER = {"D", "G", "C", "F", "Bb", "Eb"}  # normalized uppercase form, lowercase tonic

class Scale:
    def __init__(self, tonic):
        self.tonic = tonic
        self._is_lower = tonic[0].islower()
        letter = tonic[0].upper()
        accidental = tonic[1:] if len(tonic) > 1 else ""
        self._normalized = letter + accidental
        pc = _BASE_PC[letter]
        if accidental == "#":
            pc += 1
        elif accidental == "b":
            pc -= 1
        self._pc = pc % 12
        if self._is_lower:
            self._use_flats = self._normalized in _FLAT_LOWER
        else:
            self._use_flats = self._normalized in _FLAT_UPPER
        self._names = _FLAT if self._use_flats else _SHARP

    def chromatic(self):
        return [self._names[(self._pc + i) % 12] for i in range(12)]

    def interval(self, intervals):
        steps = {"m": 1, "M": 2, "A": 3}
        result = [self._names[self._pc]]
        pc = self._pc
        for ch in intervals:
            pc = (pc + steps[ch]) % 12
            result.append(self._names[pc])
        return result
