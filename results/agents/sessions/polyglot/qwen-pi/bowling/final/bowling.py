class BowlingGame:
    def __init__(self):
        self.rolls = []

    def roll(self, pins):
        if pins < 0:
            raise ValueError("a roll cannot score negative points")
        if pins > 10:
            raise ValueError("a roll cannot score more than 10 points")

        if self._is_game_complete():
            raise ValueError("cannot roll if game already has ten frames")

        # Determine the current frame number (0-indexed)
        frame = self._current_frame()

        if frame < 9:
            # Frames 1-9
            rolls_in_frame = self._rolls_in_frame(frame)
            if rolls_in_frame == 0:
                self.rolls.append(pins)
            else:
                # Second roll of the frame
                if self.rolls[-1] + pins > 10:
                    raise ValueError("two rolls in a frame cannot score more than 10 points")
                self.rolls.append(pins)
        else:
            # Frame 10
            rolls_in_frame = self._rolls_in_frame(frame)
            if rolls_in_frame == 0:
                self.rolls.append(pins)
            elif rolls_in_frame == 1:
                # Second roll of frame 10
                if self.rolls[-1] == 10:
                    # First roll was a strike, so this is a bonus roll
                    # The bonus roll can be up to 10
                    self.rolls.append(pins)
                else:
                    # First roll was not a strike, so this completes the frame
                    if self.rolls[-1] + pins > 10:
                        raise ValueError("two rolls in a frame cannot score more than 10 points")
                    self.rolls.append(pins)
            else:
                # Third roll of frame 10 (bonus roll)
                # Check if we need a bonus roll
                if self._needs_second_bonus():
                    raise ValueError("cannot roll after bonus rolls for strike")
                # The third roll can be up to 10
                self.rolls.append(pins)

    def score(self):
        if len(self.rolls) == 0:
            raise ValueError("an unstarted game cannot be scored")

        if not self._is_game_complete():
            raise ValueError("an incomplete game cannot be scored")

        total = 0
        roll_index = 0

        for frame in range(10):
            if self._is_strike(roll_index):
                # Strike: 10 + next two rolls
                total += 10 + self.rolls[roll_index + 1] + self.rolls[roll_index + 2]
                roll_index += 1
            elif self._is_spare(roll_index):
                # Spare: 10 + next roll (which is the roll after the frame)
                total += 10 + self.rolls[roll_index + 2]
                roll_index += 2
            else:
                # Open frame: sum of two rolls
                total += self.rolls[roll_index] + self.rolls[roll_index + 1]
                roll_index += 2

        return total

    def _current_frame(self):
        """Determine which frame (0-indexed) we are currently in."""
        rolls_count = len(self.rolls)
        if rolls_count == 0:
            return 0

        # Count frames based on rolls
        frame = 0
        roll_index = 0
        while roll_index < rolls_count:
            if self._is_strike(roll_index):
                frame += 1
                roll_index += 1
            else:
                # Check if this is a complete frame (two rolls)
                if roll_index + 1 < rolls_count:
                    frame += 1
                    roll_index += 2
                else:
                    # Incomplete frame, we're in this frame
                    return frame
        return frame

    def _rolls_in_frame(self, frame):
        """Count how many rolls have been made in the given frame (0-indexed)."""
        roll_index = 0
        for f in range(frame):
            if self._is_strike(roll_index):
                roll_index += 1
            else:
                roll_index += 2
        # Now roll_index points to the start of the target frame
        # Count rolls in this frame
        count = 0
        while roll_index < len(self.rolls) and count < 3:
            if count == 0:
                count += 1
                roll_index += 1
                if self.rolls[roll_index - 1] == 10:
                    break
            elif count == 1:
                count += 1
                roll_index += 1
                if self.rolls[roll_index - 1] == 10:
                    break
            else:
                count += 1
                roll_index += 1
        return count

    def _is_strike(self, roll_index):
        """Check if the roll at roll_index is a strike."""
        return roll_index < len(self.rolls) and self.rolls[roll_index] == 10

    def _is_spare(self, roll_index):
        """Check if the frame starting at roll_index is a spare."""
        if roll_index + 1 >= len(self.rolls):
            return False
        return self.rolls[roll_index] + self.rolls[roll_index + 1] == 10

    def _is_game_complete(self):
        """Check if the game is complete (all 10 frames have been rolled)."""
        if len(self.rolls) == 0:
            return False

        # Check if we have exactly the right number of rolls
        # Frames 1-9: 1 roll if strike, 2 rolls otherwise
        # Frame 10: 2 rolls if open or spare, 3 rolls if strike or spare after strike
        roll_index = 0
        for frame in range(9):
            if roll_index >= len(self.rolls):
                return False
            if self._is_strike(roll_index):
                roll_index += 1
            else:
                roll_index += 2

        # Now we're in frame 10
        if roll_index >= len(self.rolls):
            return False

        # Check frame 10
        if self._is_strike(roll_index):
            # Strike in frame 10, need two bonus rolls
            return len(self.rolls) == roll_index + 3
        elif self._is_spare(roll_index):
            # Spare in frame 10, need one bonus roll
            return len(self.rolls) == roll_index + 3
        else:
            # Open frame 10, no bonus rolls
            return len(self.rolls) == roll_index + 2

    def _needs_second_bonus(self):
        """Check if we need a second bonus roll after a strike in frame 10."""
        # This is called when we're trying to roll the third roll of frame 10
        # Check if the first two rolls were a strike and a non-strike
        roll_index = 0
        for frame in range(9):
            if self._is_strike(roll_index):
                roll_index += 1
            else:
                roll_index += 2

        # Now we're in frame 10
        if len(self.rolls) < roll_index + 2:
            return False

        first_bonus = self.rolls[roll_index + 1]
        # If the first bonus roll was not a strike, we don't need a second bonus
        return first_bonus == 10