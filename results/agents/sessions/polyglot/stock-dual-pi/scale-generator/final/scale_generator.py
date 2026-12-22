class Scale:
    SHARP_SCALE = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    FLAT_SCALE = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    # pitch class -> index in C-based scales
    _PITCH = {name: i for i, name in enumerate(SHARP_SCALE)}
    # also map flat names to pitch
    for _i, _n in enumerate(FLAT_SCALE):
        _PITCH[_n] = _i

    def __init__(self, tonic):
        self.tonic = tonic
        # Normalize tonic: first letter uppercase, accidental preserved
        if len(tonic) >= 1:
            self._tonic_normalized = tonic[0].upper() + tonic[1:]
        else:
            self._tonic_normalized = tonic
        self._use_flats = self._determine_flats(tonic)

    def _determine_flats(self, tonic):
        if "b" in tonic:
            return True
        if "#" in tonic:
            return False
        # Single natural letter: case distinguishes major/minor for some
        # Flat tonics: F, d, g, c, f  (F major, d/g/c/f minor)
        if tonic in ("F", "d", "g", "c", "f"):
            return True
        return False

    def _scale_list(self):
        return self.FLAT_SCALE if self._use_flats else self.SHARP_SCALE

    def chromatic(self):
        scale = self._scale_list()
        start = self._PITCH[self._tonic_normalized]
        return [scale[(start + i) % 12] for i in range(12)]

    def interval(self, intervals):
        scale = self._scale_list()
        start = self._PITCH[self._tonic_normalized]
        steps = {"m": 1, "M": 2, "A": 3}
        result = [self._tonic_normalized]
        pos = start
        for ch in intervals:
            pos = (pos + steps[ch]) % 12
            result.append(scale[pos])
        return result
