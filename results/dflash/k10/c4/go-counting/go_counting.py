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

    def _region(self, x, y):
        """Return (set of empty coords in region, set of bordering stone colors)."""
        region = set()
        borders = set()
        stack = [(x, y)]
        visited = set()
        while stack:
            cx, cy = stack.pop()
            if (cx, cy) in visited:
                continue
            visited.add((cx, cy))
            cell = self._board[cy][cx]
            if cell == " ":
                region.add((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < self._width and 0 <= ny < self._height:
                        if (nx, ny) not in visited:
                            stack.append((nx, ny))
            elif cell in (BLACK, WHITE):
                borders.add(cell)
        return region, borders

    def territory(self, x, y):
        if not (0 <= x < self._width and 0 <= y < self._height):
            raise ValueError("Invalid coordinate")
        if self._board[y][x] != " ":
            return (NONE, set())
        region, borders = self._region(x, y)
        if len(borders) == 1:
            return (next(iter(borders)), region)
        return (NONE, region)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self._height):
            for x in range(self._width):
                if self._board[y][x] == " " and (x, y) not in visited:
                    region, borders = self._region(x, y)
                    visited.update(region)
                    owner = next(iter(borders)) if len(borders) == 1 else NONE
                    result[owner].update(region)
        return result
