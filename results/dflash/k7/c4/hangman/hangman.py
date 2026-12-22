# Game status categories
# Change the values as you see fit
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only source of truth is the stream of guesses. Every observable
    (masked word, remaining guesses, status) is a pure function of the
    secret word and that stream, recomputed on demand rather than
    maintained with imperative increments/decrements.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # the event stream, in order

    # -- derived state (pure functions of word + guess stream) --

    @property
    def _guessed_letters(self):
        return set(self._guesses)

    @property
    def _failures(self):
        # A guess fails if it is not in the word, or was already guessed.
        # Count each occurrence in the stream (duplicates count again).
        seen = set()
        failures = 0
        for guess in self._guesses:
            if guess not in self._word or guess in seen:
                failures += 1
            seen.add(guess)
        return failures

    @property
    def remaining_guesses(self):
        return max(0, 9 - self._failures)

    def get_masked_word(self):
        guessed = self._guessed_letters
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    def get_status(self):
        if self.get_masked_word() == self._word:
            return STATUS_WIN
        if self._failures >= 10:
            return STATUS_LOSE
        return STATUS_ONGOING

    # -- event intake --

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
