class Scale:
    SHARP_CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    FLAT_CHROMATIC = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

    # Tonics (as given, case-sensitive for major/minor distinction) that use sharps.
    # C and a are natural and use sharps when ascending.
    SHARP_TONICS = {
        # Major
        "C", "G", "D", "A", "E", "B", "F#",
        # Minor
        "a", "e", "b", "f#", "c#", "g#", "d#",
    }
    FLAT_TONICS = {
        # Major
        "F", "Bb", "Eb", "Ab", "Db", "Gb",
        # Minor
        "d", "g", "c", "f", "bb", "eb",
    }

    def __init__(self, tonic):
        self.tonic = tonic
        # Normalized form: uppercase letter, accidental preserved (# or b)
        self.normalized_tonic = tonic[0].upper() + tonic[1:] if len(tonic) > 1 else tonic.upper()
        if tonic in self.SHARP_TONICS:
            self.use_sharps = True
        elif tonic in self.FLAT_TONICS:
            self.use_sharps = False
        elif "#" in tonic:
            self.use_sharps = True
        elif "b" in tonic[1:]:
            self.use_sharps = False
        else:
            self.use_sharps = True

    def _chromatic_list(self):
        base = self.SHARP_CHROMATIC if self.use_sharps else self.FLAT_CHROMATIC
        try:
            idx = base.index(self.normalized_tonic)
        except ValueError:
            # Fallback: map pitch class via sharp scale
            idx = self.SHARP_CHROMATIC.index(self.normalized_tonic) if self.normalized_tonic in self.SHARP_CHROMATIC else 0
            # Recompute in chosen base by pitch class
            pitch = self._pitch_class(self.normalized_tonic)
            idx = next(i for i, n in enumerate(base) if self._pitch_class(n) == pitch)
        return base[idx:] + base[:idx]

    @staticmethod
    def _pitch_class(note):
        base = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[note[0].upper()]
        if len(note) > 1:
            if note[1] == "#":
                base += 1
            elif note[1] == "b":
                base -= 1
        return base % 12

    def chromatic(self):
        return self._chromatic_list()

    def interval(self, intervals):
        steps = {"m": 1, "M": 2, "A": 3}
        chrom = self._chromatic_list()
        result = [chrom[0]]
        pos = 0
        for interval in intervals:
            pos = (pos + steps[interval]) % 12
            result.append(chrom[pos])
        return result
