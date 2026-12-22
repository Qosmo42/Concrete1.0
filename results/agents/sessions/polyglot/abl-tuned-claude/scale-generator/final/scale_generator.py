class Scale:
    _SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    _FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    _BASE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    _FLAT_MAJOR = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
    _FLAT_MINOR = {"d", "g", "c", "f", "bb", "eb"}

    def __init__(self, tonic):
        self.tonic = tonic
        letter = tonic[0].upper()
        accidental = tonic[1:] if len(tonic) > 1 else ""
        # Normalize accidental: '#' or 'b'
        if "#" in accidental:
            acc = "#"
        elif "b" in accidental.lower():
            acc = "b"
        else:
            acc = ""
        self._acc = acc
        self._letter = letter
        self._is_major = tonic[0].isupper()
        pc = self._BASE[letter]
        if acc == "#":
            pc += 1
        elif acc == "b":
            pc -= 1
        self._pc = pc % 12

        if self._is_major:
            name = letter + acc
            self._use_flats = name in self._FLAT_MAJOR
        else:
            name = letter.lower() + acc
            self._use_flats = name in self._FLAT_MINOR

    def _names(self):
        return self._FLAT if self._use_flats else self._SHARP

    def _tonic_name(self):
        return self._letter + self._acc

    def chromatic(self):
        names = self._names()
        return [names[(self._pc + i) % 12] for i in range(12)]

    def interval(self, intervals):
        steps = {"m": 1, "M": 2, "A": 3}
        names = self._names()
        result = [self._tonic_name()]
        pc = self._pc
        for ch in intervals:
            pc = (pc + steps[ch]) % 12
            result.append(names[pc])
        return result
