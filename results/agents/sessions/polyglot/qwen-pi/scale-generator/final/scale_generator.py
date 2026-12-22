class Scale:
    # Base chromatic scale using sharps, starting from C
    SHARP_CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    # Base chromatic scale using flats, starting from C
    FLAT_CHROMATIC = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

    # Key signatures that use sharps (major keys)
    SHARP_MAJOR = {"G", "D", "A", "E", "B", "F#"}
    # Key signatures that use flats (major keys)
    FLAT_MAJOR = {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
    # Key signatures that use sharps (minor keys) - lowercase
    SHARP_MINOR = {"e", "b", "f#", "c#", "g#", "d#"}
    # Key signatures that use flats (minor keys) - lowercase
    FLAT_MINOR = {"d", "g", "c", "f", "bb", "eb"}

    def __init__(self, tonic):
        # Store the original tonic to preserve case for major/minor distinction
        self.tonic_original = tonic
        # Normalize the tonic to uppercase for lookup
        self.tonic_normalized = tonic.upper()
        # Handle the special case: "C" and "a" use sharps when ascending
        if self.tonic_normalized == "C":
            self.use_flats = False
        elif self.tonic_normalized == "A":
            self.use_flats = False
        # Check if it's a lowercase tonic (minor key) or uppercase (major key)
        elif tonic.islower():
            # Lowercase indicates minor key
            if tonic in self.SHARP_MINOR:
                self.use_flats = False
            elif tonic in self.FLAT_MINOR:
                self.use_flats = True
            else:
                # Default to sharps for any other minor tonic
                self.use_flats = False
        else:
            # Uppercase indicates major key
            # Check against the original tonic (which may have mixed case like "Db")
            if tonic in self.SHARP_MAJOR:
                self.use_flats = False
            elif tonic in self.FLAT_MAJOR:
                self.use_flats = True
            else:
                # Default to sharps for any other major tonic
                self.use_flats = False

    def chromatic(self):
        """Generate the 12-note chromatic scale starting from the tonic."""
        # Find the index of the tonic in the appropriate base scale
        base = self.FLAT_CHROMATIC if self.use_flats else self.SHARP_CHROMATIC
        # Normalize the tonic for lookup (uppercase)
        tonic_upper = self.tonic_normalized.upper()
        
        # Find the index by comparing uppercase versions
        start_index = None
        for i, note in enumerate(base):
            if note.upper() == tonic_upper:
                start_index = i
                break
        
        if start_index is None:
            # If tonic not found, default to C
            start_index = 0

        # Return 12 notes starting from the tonic index
        result = []
        for i in range(12):
            idx = (start_index + i) % 12
            result.append(base[idx])
        return result

    def interval(self, intervals):
        """Generate a scale following the given interval pattern."""
        # Get the chromatic scale starting from the tonic
        chromatic = self.chromatic()

        # Map interval characters to number of semitones
        interval_map = {
            'm': 1,  # minor second (half step)
            'M': 2,  # major second (whole step)
            'A': 3,  # augmented second
        }

        # Start with the tonic
        result = [chromatic[0]]
        current_index = 0

        for interval_char in intervals:
            if interval_char not in interval_map:
                raise ValueError(f"Unknown interval character: {interval_char}")
            semitones = interval_map[interval_char]
            current_index = (current_index + semitones) % 12
            result.append(chromatic[current_index])

        return result