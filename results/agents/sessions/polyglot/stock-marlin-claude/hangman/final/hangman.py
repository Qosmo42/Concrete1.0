# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """FRP-style: all observable state is derived from the stream of guesses."""

    def __init__(self, word):
        self._word = word
        self._guesses = []  # event stream

    # --- derived state (pure functions of the guess stream) ---
    @property
    def _seen(self):
        return set(self._guesses)

    @property
    def _failures(self):
        seen = set()
        failures = 0
        for ch in self._guesses:
            if ch in seen or ch not in self._word:
                failures += 1
            seen.add(ch)
        return failures

    @property
    def remaining_guesses(self):
        return 9 - self._failures

    def get_masked_word(self):
        seen = self._seen
        return ''.join(ch if ch in seen else '_' for ch in self._word)

    def get_status(self):
        if self.get_masked_word() == self._word:
            return STATUS_WIN
        if self._failures >= 10:
            return STATUS_LOSE
        return STATUS_ONGOING

    # kept for compatibility with stub attribute
    @property
    def status(self):
        return self.get_status()

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
