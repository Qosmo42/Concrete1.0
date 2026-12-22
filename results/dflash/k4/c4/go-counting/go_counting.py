BLACK = "B"
WHITE = "W"
NONE = ""


class Board:
    """Count territories of each player in a Go game

    Args:
        board (list[str]): A two-dimensional Go board
    """

    def __init__(self, board):
        self._board = list(board)
        self._height = len(self._board)
        self._width = len(self._board[0]) if self._height else 0

    def _neighbors(self, x, y):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < self._width and 0 <= ny < self._height:
                yield nx, ny

    def _region(self, x, y):
        """Return (owner, set of empty coords) for region containing (x,y)."""
        region = set()
        stack = [(x, y)]
        region.add((x, y))
        borders = set()
        while stack:
            cx, cy = stack.pop()
            for nx, ny in self._neighbors(cx, cy):
                cell = self._board[ny][nx]
                if cell == " ":
                    if (nx, ny) not in region:
                        region.add((nx, ny))
                        stack.append((nx, ny))
                elif cell in (BLACK, WHITE):
                    borders.add(cell)
        owner = borders.pop() if len(borders) == 1 else NONE
        return owner, region

    def territory(self, x, y):
        if not (0 <= x < self._width and 0 <= y < self._height):
            raise ValueError("Invalid coordinate")
        if self._board[y][x] != " ":
            return NONE, set()
        return self._region(x, y)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self._height):
            for x in range(self._width):
                if self._board[y][x] == " " and (x, y) not in visited:
                    owner, region = self._region(x, y)
                    visited.update(region)
                    result[owner].update(region)
        return result
