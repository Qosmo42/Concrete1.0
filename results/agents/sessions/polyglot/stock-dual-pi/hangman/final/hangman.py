# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only source of truth is the stream of guesses. All observable
    state (masked word, remaining guesses, status) is derived
    functionally from the set of guesses made so far, rather than
    being mutated independently.
    """

    def __init__(self, word):
        self.word = word
        self._guesses = []          # event stream, in order
        self._guessed = set()       # derived: distinct letters guessed
        self.remaining_guesses = 9
        self.status = STATUS_ONGOING

    # -- derived values -------------------------------------------------
    def _derive_status(self):
        if set(self.word) <= self._guessed:
            return STATUS_WIN
        if self.remaining_guesses < 0:
            return STATUS_LOSE
        return STATUS_ONGOING

    def _refresh(self):
        self.status = self._derive_status()

    # -- API ------------------------------------------------------------
    def guess(self, char):
        if self.status != STATUS_ONGOING:
            raise ValueError("The game has already ended.")

        self._guesses.append(char)
        if char in self._guessed:
            # Repeated guess counts as a failure.
            self.remaining_guesses -= 1
        else:
            self._guessed.add(char)
            if char not in self.word:
                self.remaining_guesses -= 1
        self._refresh()

    def get_masked_word(self):
        return ''.join(c if c in self._guessed else '_' for c in self.word)

    def get_status(self):
        return self.status
