_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
_BASE_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

_MAJOR_SHARP = {"G", "D", "A", "E", "B", "F#"}
_MAJOR_FLAT = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
_MINOR_SHARP = {"E", "B", "F#", "C#", "G#", "D#"}  # uppercase normalized
_MINOR_FLAT = {"D", "G", "C", "F", "Bb", "Eb"}

class Scale:
    def __init__(self, tonic):
        self._tonic_raw = tonic
        letter = tonic[0].upper()
        accidental = tonic[1:] if len(tonic) > 1 else ""
        # Normalize accidental: '#' stays, 'b'/'B' -> 'b'
        if accidental:
            acc = accidental[0]
            if acc == "#":
                norm_acc = "#"
            elif acc in ("b", "B"):
                norm_acc = "b"
            else:
                norm_acc = acc
        else:
            norm_acc = ""
        self._tonic = letter + norm_acc
        self._is_minor = tonic[0].islower()
        pc = _BASE_PC[letter]
        if norm_acc == "#":
            pc += 1
        elif norm_acc == "b":
            pc -= 1
        self._pc = pc % 12
        self._use_flats = self._decide_flats()

    def _decide_flats(self):
        t = self._tonic
        if self._is_minor:
            if t in _MINOR_FLAT:
                return True
            if t in _MINOR_SHARP:
                return False
            # fallback: natural 'A' -> sharp, accidental decides
            if t.endswith("b"):
                return True
            if t.endswith("#"):
                return False
            return False  # 'a' natural -> sharp
        else:
            if t in _MAJOR_FLAT:
                return True
            if t in _MAJOR_SHARP:
                return False
            if t.endswith("b"):
                return True
            if t.endswith("#"):
                return False
            return False  # 'C' natural -> sharp

    def _names(self):
        return _FLAT if self._use_flats else _SHARP

    def chromatic(self):
        names = self._names()
        return [names[(self._pc + i) % 12] for i in range(12)]

    def interval(self, intervals):
        names = self._names()
        steps = {"m": 1, "M": 2, "A": 3}
        result = [names[self._pc]]
        pc = self._pc
        for iv in intervals:
            pc = (pc + steps[iv]) % 12
            result.append(names[pc])
        return result
