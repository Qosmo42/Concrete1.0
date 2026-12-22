WHITE = "W"
BLACK = "B"
NONE = ""

class Board:
    def __init__(self, board):
        self.board = list(board)
        self.height = len(self.board)
        self.width = len(self.board[0]) if self.height else 0

    def _region(self, x, y):
        # flood fill empty region containing (x,y), return (owner, set)
        visited = set()
        stack = [(x, y)]
        borders = set()
        while stack:
            cx, cy = stack.pop()
            if (cx, cy) in visited:
                continue
            visited.add((cx, cy))
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                nx, ny = cx+dx, cy+dy
                if 0 <= nx < self.width and 0 <= ny < self.height:
                    cell = self.board[ny][nx]
                    if cell == " ":
                        if (nx, ny) not in visited:
                            stack.append((nx, ny))
                    elif cell in (WHITE, BLACK):
                        borders.add(cell)
        if len(borders) == 1:
            owner = next(iter(borders))
        else:
            owner = NONE
        return owner, visited

    def territory(self, x, y):
        if not (0 <= x < self.width and 0 <= y < self.height):
            raise ValueError("Invalid coordinate")
        if self.board[y][x] != " ":
            return (NONE, set())
        return self._region(x, y)

    def territories(self):
        result = {WHITE: set(), BLACK: set(), NONE: set()}
        seen = set()
        for y in range(self.height):
            for x in range(self.width):
                if self.board[y][x] == " " and (x, y) not in seen:
                    owner, region = self._region(x, y)
                    seen.update(region)
                    result[owner].update(region)
        return result
