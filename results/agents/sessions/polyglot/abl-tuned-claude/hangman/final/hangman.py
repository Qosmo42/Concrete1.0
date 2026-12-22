# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """FRP-style Hangman: the only input is the stream of guess events.

    All observable state (masked word, remaining guesses, status) is a
    pure function derived by folding over that event history, rather
    than being mutated incrementally.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # event stream

    # --- derived state (pure functions of the guess history) ---

    @property
    def _guessed(self):
        return set(self._guesses)

    @property
    def _misses(self):
        seen = set()
        misses = 0
        for ch in self._guesses:
            if ch not in self._word or ch in seen:
                misses += 1
            seen.add(ch)
        return misses

    @property
    def remaining_guesses(self):
        return 9 - self._misses

    def get_status(self):
        if set(self._word) <= self._guessed:
            return STATUS_WIN
        if self.remaining_guesses < 0:
            return STATUS_LOSE
        return STATUS_ONGOING

    def get_masked_word(self):
        guessed = self._guessed
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    # --- event intake ---

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
