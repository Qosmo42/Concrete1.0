WHITE = "W"
BLACK = "B"
NONE = ""


class Board:
    """Count territories of each player in a Go game

    Args:
        board (list[str]): A two-dimensional Go board
    """

    def __init__(self, board):
        self._board = board
        self._height = len(board)
        self._width = len(board[0]) if board else 0

    def _region(self, x, y):
        """Flood-fill empty region containing (x, y). Returns (region, bordering colors)."""
        region = set()
        bordering = set()
        stack = [(x, y)]
        visited = {(x, y)}
        while stack:
            cx, cy = stack.pop()
            region.add((cx, cy))
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < self._width and 0 <= ny < self._height:
                    cell = self._board[ny][nx]
                    if cell == " ":
                        if (nx, ny) not in visited:
                            visited.add((nx, ny))
                            stack.append((nx, ny))
                    elif cell in (WHITE, BLACK):
                        bordering.add(cell)
        return region, bordering

    def territory(self, x, y):
        if not (0 <= x < self._width and 0 <= y < self._height):
            raise ValueError("Invalid coordinate")
        if self._board[y][x] != " ":
            return (NONE, set())
        region, bordering = self._region(x, y)
        if len(bordering) == 1:
            return (next(iter(bordering)), region)
        return (NONE, region)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self._height):
            for x in range(self._width):
                if self._board[y][x] == " " and (x, y) not in visited:
                    region, bordering = self._region(x, y)
                    visited.update(region)
                    owner = next(iter(bordering)) if len(bordering) == 1 else NONE
                    result[owner].update(region)
        return result
