# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


def _derive(word, guesses):
    """Pure FRP-style derivation: state is a function of the guess event history."""
    seen = set()
    misses = 0
    for ch in guesses:
        if ch in seen or ch not in word:
            misses += 1
        seen.add(ch)
    remaining = 9 - misses
    if seen.issuperset(word):
        status = STATUS_WIN
    elif remaining < 0:
        status = STATUS_LOSE
    else:
        status = STATUS_ONGOING
    masked = ''.join(ch if ch in seen else '_' for ch in word)
    return status, remaining, masked


class Hangman:
    def __init__(self, word):
        self._word = word
        self._guesses = []  # event stream

    @property
    def remaining_guesses(self):
        return _derive(self._word, self._guesses)[1]

    @property
    def status(self):
        return _derive(self._word, self._guesses)[0]

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        self._guesses.append(char)

    def get_masked_word(self):
        return _derive(self._word, self._guesses)[2]

    def get_status(self):
        return _derive(self._word, self._guesses)[0]
