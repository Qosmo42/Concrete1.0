class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.strip().splitlines():
            tokens = line.split()
            if tokens:
                self.board.append(tokens)

    def _has_path(self, player, starts, is_target):
        if not self.board:
            return False
        visited = set()
        stack = []
        for r, c in starts:
            if 0 <= r < len(self.board) and 0 <= c < len(self.board[r]) and self.board[r][c] == player:
                if (r, c) not in visited:
                    visited.add((r, c))
                    stack.append((r, c))
        # Neighbors for rows shifted right as they go down:
        # left/right, up, up-right, down, down-left
        deltas = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, -1)]
        while stack:
            r, c = stack.pop()
            if is_target(r, c):
                return True
            for dr, dc in deltas:
                nr, nc = r + dr, c + dc
                if (nr, nc) in visited:
                    continue
                if 0 <= nr < len(self.board) and 0 <= nc < len(self.board[nr]) and self.board[nr][nc] == player:
                    visited.add((nr, nc))
                    stack.append((nr, nc))
        return False

    def get_winner(self):
        if not self.board:
            return ""
        # X: left (col 0) to right (last col of row)
        x_starts = [(r, 0) for r in range(len(self.board))]
        if self._has_path("X", x_starts, lambda r, c: c == len(self.board[r]) - 1):
            return "X"
        # O: top (row 0) to bottom (last row)
        o_starts = [(0, c) for c in range(len(self.board[0]))]
        if self._has_path("O", o_starts, lambda r, c: r == len(self.board) - 1):
            return "O"
        return ""
