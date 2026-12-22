class Scale:
    SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

    def __init__(self, tonic):
        self.tonic = tonic
        # Normalize: first letter uppercase, accidental preserved (# or b)
        self.normalized = tonic[0].upper() + tonic[1:] if len(tonic) > 1 else tonic.upper()
        self.use_sharps = self._determine_sharps()

    def _determine_sharps(self):
        if "#" in self.normalized:
            return True
        if "b" in self.normalized:
            return False
        # Natural tonic: case indicates major (uppercase) vs minor (lowercase)
        is_minor = self.tonic[0].islower()
        letter = self.normalized
        if is_minor:
            # minor sharp: e, b, f#, c#, g#, d# ; natural a -> sharps ascending
            # minor flat: d, g, c, f, bb, eb
            return letter in ("A", "E", "B")
        else:
            # major sharp: G, D, A, E, B, F# ; natural C -> sharps ascending
            # major flat: F, Bb, Eb, Ab, Db, Gb
            return letter != "F"

    def _base(self):
        return self.SHARP if self.use_sharps else self.FLAT

    def chromatic(self):
        base = self._base()
        idx = base.index(self.normalized)
        return base[idx:] + base[:idx]

    def interval(self, intervals):
        base = self._base()
        steps = {"m": 1, "M": 2, "A": 3}
        idx = base.index(self.normalized)
        result = [base[idx]]
        for ch in intervals:
            idx = (idx + steps[ch]) % 12
            result.append(base[idx])
        return result
