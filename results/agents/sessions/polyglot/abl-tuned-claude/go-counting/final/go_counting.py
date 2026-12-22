WHITE = "W"
BLACK = "B"
NONE = ""


class Board:
    """Count territories of each player in a Go game

    Args:
        board (list[str]): A two-dimensional Go board
    """

    def __init__(self, board):
        self.board = board
        self.height = len(board)
        self.width = len(board[0]) if board else 0

    def _region(self, x, y):
        """Return set of connected empty cells starting at (x, y)."""
        region = set()
        stack = [(x, y)]
        while stack:
            cx, cy = stack.pop()
            if (cx, cy) in region:
                continue
            if not (0 <= cx < self.width and 0 <= cy < self.height):
                continue
            if self.board[cy][cx] != " ":
                continue
            region.add((cx, cy))
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                stack.append((cx + dx, cy + dy))
        return region

    def _owner(self, region):
        borders = set()
        for x, y in region:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < self.width and 0 <= ny < self.height:
                    cell = self.board[ny][nx]
                    if cell in (WHITE, BLACK):
                        borders.add(cell)
        if len(borders) == 1:
            return next(iter(borders))
        return NONE

    def territory(self, x, y):
        if not (0 <= x < self.width and 0 <= y < self.height):
            raise ValueError("Invalid coordinate")
        if self.board[y][x] != " ":
            return (NONE, set())
        region = self._region(x, y)
        return (self._owner(region), region)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self.height):
            for x in range(self.width):
                if self.board[y][x] == " " and (x, y) not in visited:
                    region = self._region(x, y)
                    visited.update(region)
                    result[self._owner(region)].update(region)
        return result
