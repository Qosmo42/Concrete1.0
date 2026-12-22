class ConnectGame:
    def __init__(self, board):
        self.board = [line.split() for line in board.strip().splitlines() if line.strip()]

    def get_winner(self):
        if not self.board:
            return ""
        # X: left (col 0) to right (last col of row)
        if self._connected("X", lambda r, c: c == 0, lambda r, c: c == len(self.board[r]) - 1):
            return "X"
        if self._connected("O", lambda r, c: r == 0, lambda r, c: r == len(self.board) - 1):
            return "O"
        return ""

    def _connected(self, player, is_start, is_end):
        rows = len(self.board)
        visited = set()
        stack = []
        for r in range(rows):
            for c, cell in enumerate(self.board[r]):
                if cell == player and is_start(r, c):
                    stack.append((r, c))
                    visited.add((r, c))
        dirs = [(-1, 0), (-1, 1), (0, -1), (0, 1), (1, 0), (1, -1)]
        while stack:
            r, c = stack.pop()
            if is_end(r, c):
                return True
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if (nr, nc) in visited:
                    continue
                if 0 <= nr < rows and 0 <= nc < len(self.board[nr]) and self.board[nr][nc] == player:
                    visited.add((nr, nc))
                    stack.append((nr, nc))
        return False
