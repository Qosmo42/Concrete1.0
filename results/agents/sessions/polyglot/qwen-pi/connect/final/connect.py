class ConnectGame:
    """Determines the winner of a game of Hex / Polygon.

    The board is given as a text representation of a parallelogram made of
    hexagonal fields.  Every field holds either ``X``, ``O`` or ``.`` (empty).
    Rows are indented by an increasing number of spaces so that the fields of
    consecutive rows are offset from each other, which is what makes the board
    look like a parallelogram of hexagons.

    ``X`` tries to connect the left edge with the right edge, ``O`` tries to
    connect the top edge with the bottom edge.
    """

    # Characters that may appear on the board.
    EMPTY = "."
    PLAYERS = ("X", "O")

    def __init__(self, board):
        self._board = board
        self._grid = self._parse(board)

    # ------------------------------------------------------------------
    # Parsing
    # ------------------------------------------------------------------
    def _parse(self, board):
        """Turn the textual representation into a list of rows of fields.

        Leading and trailing whitespace is stripped and every run of whitespace
        inside a line is treated as a single field separator, so the board can
        be written with or without the usual indentation.
        """
        grid = []
        for line in (board or "").splitlines():
            fields = line.split()
            if fields:
                grid.append(fields)
        return grid

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------
    def get_winner(self):
        """Return ``"X"``, ``"O"`` or ``""`` when nobody has won."""
        if not self._grid:
            return ""

        # A board that is not a proper parallelogram cannot be evaluated.
        if any(len(row) != len(self._grid[0]) for row in self._grid):
            return ""

        # Both players are checked; a board may be "unfair" (mismatched piece
        # counts, different board sizes, ...) so neither player is assumed.
        if self._has_won("X"):
            return "X"
        if self._has_won("O"):
            return "O"
        return ""

    # ------------------------------------------------------------------
    # Winning detection
    # ------------------------------------------------------------------
    def _has_won(self, player):
        """Check whether ``player`` connects the two edges assigned to them.

        ``X`` connects the leftmost column with the rightmost column, ``O``
        connects the top row with the bottom row.  A breadth first search is
        started from every field of the player on the starting edge and stops
        as soon as a field of the player on the opposite edge is reached.
        """
        rows = len(self._grid)
        cols = len(self._grid[0])

        if player == "X":
            starts = [(row, 0) for row in range(rows)]
            is_goal = lambda row, col: col == cols - 1
        else:
            starts = [(0, col) for col in range(cols)]
            is_goal = lambda row, col: row == rows - 1

        # A single field board is won by whoever plays on it.
        for row, col in starts:
            if self._grid[row][col] == player and is_goal(row, col):
                return True

        queue = []
        seen = set()
        for start in starts:
            if self._grid[start[0]][start[1]] == player:
                queue.append(start)
                seen.add(start)

        while queue:
            row, col = queue.pop()
            if is_goal(row, col):
                return True
            for nrow, ncol in self._neighbours(row, col, rows, cols):
                if (nrow, ncol) in seen:
                    continue
                if self._grid[nrow][ncol] != player:
                    continue
                seen.add((nrow, ncol))
                queue.append((nrow, ncol))

        return False

    @staticmethod
    def _neighbours(row, col, rows, cols):
        """Yield the fields that share an edge with ``(row, col)``.

        Because every row is shifted half a field to the right with respect to
        the row above it, the two diagonal neighbours of a field in the row
        below are at column ``col - 1`` and ``col``, while the two diagonal
        neighbours in the row above are at column ``col`` and ``col + 1``.
        """
        offsets = (
            (row, col - 1),
            (row, col + 1),
            (row - 1, col),
            (row - 1, col + 1),
            (row + 1, col - 1),
            (row + 1, col),
        )
        for nrow, ncol in offsets:
            if 0 <= nrow < rows and 0 <= ncol < cols:
                yield nrow, ncol
