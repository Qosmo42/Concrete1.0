from collections import deque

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
        self._width = len(board[0]) if self._height > 0 else 0

    def _validate_coordinate(self, x, y):
        """Validate that a coordinate is within the board bounds"""
        if x < 0 or x >= self._width or y < 0 or y >= self._height:
            raise ValueError("Invalid coordinate")

    def _get_neighbors(self, x, y):
        """Get all valid orthogonal neighbors of a coordinate"""
        neighbors = []
        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            nx, ny = x + dx, y + dy
            if 0 <= nx < self._width and 0 <= ny < self._height:
                neighbors.append((nx, ny))
        return neighbors

    def _find_region(self, start_x, start_y):
        """Find the connected region of empty spaces starting from (start_x, start_y)
        
        Returns:
            tuple: (set of coordinates in the region, set of adjacent stone colors)
        """
        if self._board[start_y][start_x] != " ":
            return set(), set()

        visited = set()
        queue = deque([(start_x, start_y)])
        adjacent_stones = set()
        region = set()

        while queue:
            x, y = queue.popleft()
            if (x, y) in visited:
                continue

            visited.add((x, y))
            region.add((x, y))

            for nx, ny in self._get_neighbors(x, y):
                cell = self._board[ny][nx]
                if cell == " ":
                    if (nx, ny) not in visited:
                        queue.append((nx, ny))
                elif cell in (WHITE, BLACK):
                    adjacent_stones.add(cell)

        return region, adjacent_stones

    def _determine_owner(self, adjacent_stones):
        """Determine the owner of a region based on adjacent stones
        
        Returns:
            str: The owner ("W", "B", or "")
        """
        if len(adjacent_stones) == 1:
            return adjacent_stones.pop()
        return NONE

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
        self._validate_coordinate(x, y)

        cell = self._board[y][x]

        # If it's a stone, return NONE and empty set
        if cell in (WHITE, BLACK):
            return NONE, set()

        # If it's an empty space, find the region and determine owner
        region, adjacent_stones = self._find_region(x, y)
        owner = self._determine_owner(adjacent_stones)

        return owner, region

    def territories(self):
        """Find the owners and the territories of the whole board

        Args:
            none

        Returns:
            dict(str, set): A dictionary whose key being the owner
                        , i.e. "W", "B", "".  The value being a set
                        of coordinates owned by the owner.
        """
        result = {WHITE: set(), BLACK: set(), NONE: set()}
        visited = set()

        for y in range(self._height):
            for x in range(self._width):
                if (x, y) in visited:
                    continue

                cell = self._board[y][x]

                if cell in (WHITE, BLACK):
                    # Mark stones as visited
                    visited.add((x, y))
                else:
                    # Find the region and determine owner
                    region, adjacent_stones = self._find_region(x, y)
                    owner = self._determine_owner(adjacent_stones)

                    # Add all coordinates in the region to visited
                    for coord in region:
                        visited.add(coord)

                    # Add the region to the appropriate owner's territory
                    result[owner].update(region)

        return result