# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only state is the immutable history of guesses (an event stream).
    Every observable -- masked word, remaining guesses, and status -- is a
    pure function of that history, recomputed on demand rather than mutated
    imperatively in ``guess``.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # event stream: guesses in order

    # -- derived state (pure functions of the guess history) -------------

    @staticmethod
    def _derive(word, guesses):
        """Return (remaining_guesses, guessed_letters, status)."""
        seen = set()
        remaining = 9
        for ch in guesses:
            if ch not in word or ch in seen:
                remaining -= 1
            seen.add(ch)
        if set(word) <= seen:
            status = STATUS_WIN
        elif remaining < 0:
            status = STATUS_LOSE
        else:
            status = STATUS_ONGOING
        return remaining, seen, status

    @property
    def remaining_guesses(self):
        return self._derive(self._word, self._guesses)[0]

    @property
    def status(self):
        return self._derive(self._word, self._guesses)[2]

    # -- API --------------------------------------------------------------

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)

    def get_masked_word(self):
        _, guessed, _ = self._derive(self._word, self._guesses)
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    def get_status(self):
        return self._derive(self._word, self._guesses)[2]
