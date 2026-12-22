# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    State is just the secret word and the immutable history of guesses.
    Everything else (masked word, remaining guesses, status) is a pure
    function derived from that history, rather than mutated incrementally.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # history of guessed characters, in order

    # -- derived values (pure functions of the guess history) --

    @property
    def _guessed(self):
        return set(self._guesses)

    @property
    def _failed_guesses(self):
        """Guesses that were wrong or repeats of an earlier guess."""
        seen = set()
        failed = []
        for ch in self._guesses:
            if ch in seen or ch not in self._word:
                failed.append(ch)
            seen.add(ch)
        return failed

    @property
    def remaining_guesses(self):
        return 9 - len(self._failed_guesses)

    def get_status(self):
        if set(self._word) <= self._guessed:
            return STATUS_WIN
        if self.remaining_guesses < 0:
            return STATUS_LOSE
        return STATUS_ONGOING

    # Backwards-compatible attribute used by the stub
    @property
    def status(self):
        return self.get_status()

    def get_masked_word(self):
        guessed = self._guessed
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    # -- the only event source --

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
