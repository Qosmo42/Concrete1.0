# Game status categories
# Change the values as you see fit
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    """Hangman implemented in a functional-reactive style.

    The only source of events is the stream of guesses. All observable
    state (masked word, remaining guesses, status) is a pure function
    derived from that history, rather than being mutated incrementally.
    """

    def __init__(self, word):
        self._word = word
        self._guesses = []  # event stream: letters guessed, in order
        self.remaining_guesses = 9
        self.status = STATUS_ONGOING

    # --- derived state (pure functions of the guess history) ---

    def _failures(self):
        seen = set()
        failures = 0
        for ch in self._guesses:
            if ch in seen or ch not in self._word:
                failures += 1
            seen.add(ch)
        return failures

    def _guessed_letters(self):
        return set(self._guesses)

    def get_masked_word(self):
        guessed = self._guessed_letters()
        return ''.join(ch if ch in guessed else '_' for ch in self._word)

    def get_status(self):
        if all(ch in self._guessed_letters() for ch in self._word):
            return STATUS_WIN
        if self._failures() >= 10:
            return STATUS_LOSE
        return STATUS_ONGOING

    def _refresh(self):
        self.remaining_guesses = 9 - self._failures()
        self.status = self.get_status()

    # --- event intake ---

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)
        self._refresh()
