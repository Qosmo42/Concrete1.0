# Game status categories
# Change the values as you see fit
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only state stored is the secret word and the stream (history)
    of guesses. Every observable value -- masked word, remaining
    guesses, and status -- is a pure function derived from that
    history, rather than being mutated incrementally.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # the event stream

    # -- derived values (pure functions of the guess history) --

    @property
    def _misses(self):
        """Guesses that were wrong or repeats of an earlier guess."""
        seen = set()
        misses = 0
        for ch in self._guesses:
            if ch in seen or ch not in self._word:
                misses += 1
            seen.add(ch)
        return misses

    @property
    def remaining_guesses(self):
        return 9 - self._misses

    def get_masked_word(self):
        guessed = set(self._guesses)
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    def get_status(self):
        # Win takes precedence: a correct final guess wins even
        # when no guesses remain.
        if set(self._word) <= set(self._guesses):
            return STATUS_WIN
        if self._misses > 9:
            return STATUS_LOSE
        return STATUS_ONGOING

    # -- the single event source --

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
