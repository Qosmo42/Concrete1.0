# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only source of truth is the stream of guesses. All observable
    state (masked word, remaining guesses, status) is a pure function
    derived from that stream, rather than being mutated incrementally.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # ordered stream of guessed characters

    # --- derived state (pure functions of the guess stream) ---

    @property
    def _guessed(self):
        return set(self._guesses)

    @property
    def _failures(self):
        # A guess fails if it is a repeat, or a new letter not in the word.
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
        guessed = self._guessed
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    def get_status(self):
        if all(ch in self._guessed for ch in self._word):
            return STATUS_WIN
        if self._failures > 9:
            return STATUS_LOSE
        return STATUS_ONGOING

    # --- event ---

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
