# Game status categories
# Change the values as you see fit
STATUS_WIN = 'win'
STATUS_LOSE = 'lose'
STATUS_ONGOING = 'ongoing'


class Hangman:
    def __init__(self, word):
        self.word = word
        self.remaining_guesses = 9
        self.status = STATUS_ONGOING
        self._guessed = set()

    def guess(self, char):
        if self.status != STATUS_ONGOING:
            raise ValueError("The game has already ended.")
        if char in self._guessed:
            self._fail()
            return
        self._guessed.add(char)
        if char in self.word:
            if set(self.word) <= self._guessed:
                self.status = STATUS_WIN
        else:
            self._fail()

    def _fail(self):
        self.remaining_guesses -= 1
        if self.remaining_guesses < 0:
            self.status = STATUS_LOSE

    def get_masked_word(self):
        return ''.join(c if c in self._guessed else '_' for c in self.word)

    def get_status(self):
        return self.status
