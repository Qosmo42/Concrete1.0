from collections import deque

WHITE = "W"
BLACK = "B"
NONE = ""

_STONES = (WHITE, BLACK)
_NEIGHBOR_OFFSETS = ((-1, 0), (1, 0), (0, -1), (0, 1))


class Board:
    """Count territories of each player in a Go game

    Args:
        board (list[str]): A two-dimensional Go board
    """

    def __init__(self, board):
        if not board:
            raise ValueError("Invalid board")
        if any(len(row) != len(board[0]) for row in board):
            raise ValueError("Invalid board")
        self._board = [list(row) for row in board]
        self._height = len(board)
        self._width = len(board[0])

    def territory(self, x, y):
        """Find the owner and the territories given a coordinate on
           the board

        Args:
            x (int): Column on the board
            y (int): Row on the board

        Returns:
            (str, set): A tuple, the first element being the owner
                        of that area.  One of "W", "B", "".  The
                        second being a set of coordinates, representing
                        the owner's territories.
        """
        if not (0 <= x < self._width and 0 <= y < self._height):
            raise ValueError("Invalid coordinate")

        region = self._region(x, y)
        owner = self._owner(region)
        return owner, {(x, y) for (x, y) in region if self._board[y][x] == " "}

    def territories(self):
        """Find the owners and the territories of the whole board

        Args:
            none

        Returns:
            dict(str, set): A dictionary whose key being the owner
                        , i.e. "W", "B", "".  The value being a set
                        of coordinates owned by the owner.
        """
        territories = {WHITE: set(), BLACK: set(), NONE: set()}
        seen = set()
        for y in range(self._height):
            for x in range(self._width):
                if (x, y) in seen or self._board[y][x] != " ":
                    continue
                region = self._region(x, y)
                seen.update(region)
                owner = self._owner(region)
                territories[owner].update(
                    (x, y) for (x, y) in region if self._board[y][x] == " "
                )
        return territories

    def _region(self, x, y):
        """Return the connected region of empty intersections containing (x, y)."""
        start = (x, y)
        if self._board[y][x] != " ":
            return {start}

        region = set()
        queue = deque([start])
        while queue:
            cx, cy = queue.popleft()
            if (cx, cy) in region:
                continue
            region.add((cx, cy))
            for dx, dy in _NEIGHBOR_OFFSETS:
                nx, ny = cx + dx, cy + dy
                if (
                    0 <= nx < self._width
                    and 0 <= ny < self._height
                    and self._board[ny][nx] == " "
                    and (nx, ny) not in region
                ):
                    queue.append((nx, ny))
        return region

    def _owner(self, region):
        """Return the owner of a region of empty intersections, or NONE if contested."""
        owners = set()
        for (x, y) in region:
            for dx, dy in _NEIGHBOR_OFFSETS:
                nx, ny = x + dx, y + dy
                if (
                    0 <= nx < self._width
                    and 0 <= ny < self._height
                    and self._board[ny][nx] in _STONES
                ):
                    owners.add(self._board[ny][nx])
        if len(owners) == 1:
            return owners.pop()
        return NONE