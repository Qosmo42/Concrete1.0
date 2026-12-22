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
        """Return (owner, set of empty coords) for empty region containing (x,y)."""
        region = set()
        borders = set()
        stack = [(x, y)]
        visited = {(x, y)}
        while stack:
            cx, cy = stack.pop()
            region.add((cx, cy))
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < self.width and 0 <= ny < self.height:
                    cell = self.board[ny][nx]
                    if cell == " ":
                        if (nx, ny) not in visited:
                            visited.add((nx, ny))
                            stack.append((nx, ny))
                    elif cell in (WHITE, BLACK):
                        borders.add(cell)
        if len(borders) == 1:
            owner = next(iter(borders))
        else:
            owner = NONE
        return owner, region

    def territory(self, x, y):
        if not (0 <= x < self.width and 0 <= y < self.height):
            raise ValueError("Invalid coordinate")
        if self.board[y][x] != " ":
            return (NONE, set())
        return self._region(x, y)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self.height):
            for x in range(self.width):
                if self.board[y][x] == " " and (x, y) not in visited:
                    owner, region = self._region(x, y)
                    visited.update(region)
                    result[owner].update(region)
        return result
