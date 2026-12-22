# Game status categories
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    def __init__(self, word):
        self.word = word
        self.remaining_guesses = 9
        self.status = STATUS_ONGOING
        self._guessed = set()

    def _compute_status(self):
        # Win takes precedence over lose (winning on last guess)
        if set(self.word) <= self._guessed:
            return STATUS_WIN
        if self.remaining_guesses < 0:
            return STATUS_LOSE
        return STATUS_ONGOING

    def guess(self, char):
        if self.get_status() != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        if char in self._guessed:
            self.remaining_guesses -= 1
        elif char in self.word:
            self._guessed.add(char)
        else:
            self._guessed.add(char)
            self.remaining_guesses -= 1
        self.status = self._compute_status()

    def get_masked_word(self):
        return ''.join(c if c in self._guessed else '_' for c in self.word)

    def get_status(self):
        self.status = self._compute_status()
        return self.status
