class ConnectGame:
    def __init__(self, board):
        self.board = [
            [cell for cell in line.split() if cell]
            for line in board.splitlines()
            if line.strip()
        ]

    def get_winner(self):
        rows = len(self.board)
        if rows == 0:
            return ""
        cols = len(self.board[0])
        if rows == 1 or cols == 1:
            # A single row/column is a single line of cells: whoever owns it wins.
            for line in (self.board[0], [row[0] for row in self.board]):
                if all(cell == "X" for cell in line):
                    return "X"
                if all(cell == "O" for cell in line):
                    return "O"
            return ""

        # Player X connects left to right, player O connects top to bottom.
        # A cell's neighbors are its six hexagonal adjacents; in a right-shifted
        # parallelogram board the up/down neighbors keep the same column index
        # while the horizontal neighbors shift by one.
        for player, start in (("X", [(0, c) for c in range(cols)]),
                              ("O", [(r, 0) for r in range(rows)])):
            seen = set()
            stack = []
            for cell in start:
                if self.board[cell[0]][cell[1]] == player:
                    stack.append(cell)
                    seen.add(cell)
            while stack:
                r, c = stack.pop()
                if player == "X" and c == cols - 1:
                    return player
                if player == "O" and r == rows - 1:
                    return player
                for nr, nc in ((r, c - 1), (r, c + 1),
                               (r - 1, c), (r + 1, c),
                               (r - 1, c - 1), (r + 1, c + 1)):
                    if 0 <= nr < rows and 0 <= nc < cols:
                        if (nr, nc) not in seen and self.board[nr][nc] == player:
                            seen.add((nr, nc))
                            stack.append((nr, nc))
        return ""