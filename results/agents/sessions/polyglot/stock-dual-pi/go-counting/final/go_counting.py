WHITE = "W"
BLACK = "B"
NONE = ""

class Board:
    def __init__(self, board):
        self.board = board
        self.height = len(board)
        self.width = len(board[0]) if board else 0

    def _region(self, x, y):
        # flood fill empty region starting at (x,y), return set and border colors
        visited = set()
        stack = [(x, y)]
        visited.add((x, y))
        borders = set()
        while stack:
            cx, cy = stack.pop()
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                nx, ny = cx+dx, cy+dy
                if 0 <= nx < self.width and 0 <= ny < self.height:
                    cell = self.board[ny][nx]
                    if cell == " ":
                        if (nx, ny) not in visited:
                            visited.add((nx, ny))
                            stack.append((nx, ny))
                    elif cell in (WHITE, BLACK):
                        borders.add(cell)
        return visited, borders

    def territory(self, x, y):
        if not (0 <= x < self.width and 0 <= y < self.height):
            raise ValueError("Invalid coordinate")
        if self.board[y][x] != " ":
            return (NONE, set())
        region, borders = self._region(x, y)
        if len(borders) == 1:
            return (next(iter(borders)), region)
        return (NONE, region)

    def territories(self):
        result = {BLACK: set(), WHITE: set(), NONE: set()}
        visited = set()
        for y in range(self.height):
            for x in range(self.width):
                if self.board[y][x] == " " and (x, y) not in visited:
                    region, borders = self._region(x, y)
                    visited.update(region)
                    if len(borders) == 1:
                        result[next(iter(borders))].update(region)
                    else:
                        result[NONE].update(region)
        return result
