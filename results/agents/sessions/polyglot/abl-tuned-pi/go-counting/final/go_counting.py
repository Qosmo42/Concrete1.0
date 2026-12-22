WHITE = "W"
BLACK = "B"
NONE = ""

class Board:
    def __init__(self, board):
        self.board = list(board)
        self.height = len(self.board)
        self.width = len(self.board[0]) if self.height else 0

    def _region(self, x, y):
        # flood fill empty region containing (x,y), return (set, set of border colors)
        region = set()
        borders = set()
        stack = [(x, y)]
        visited = set()
        while stack:
            cx, cy = stack.pop()
            if (cx, cy) in visited:
                continue
            visited.add((cx, cy))
            if not (0 <= cx < self.width and 0 <= cy < self.height):
                continue
            cell = self.board[cy][cx]
            if cell == " ":
                region.add((cx, cy))
                for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                    nx, ny = cx+dx, cy+dy
                    if 0 <= nx < self.width and 0 <= ny < self.height:
                        ncell = self.board[ny][nx]
                        if ncell == " ":
                            if (nx, ny) not in visited:
                                stack.append((nx, ny))
                        elif ncell in (WHITE, BLACK):
                            borders.add(ncell)
            # stones handled by caller
        return region, borders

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
