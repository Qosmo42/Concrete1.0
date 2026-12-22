from collections import deque


class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            self.board.append(stripped.split())

    def _has_path(self, player, start_pred, goal_pred):
        if not self.board:
            return False
        visited = set()
        queue = deque()
        for r, row in enumerate(self.board):
            for c, cell in enumerate(row):
                if cell == player and start_pred(r, c):
                    visited.add((r, c))
                    queue.append((r, c))
        # Neighbors: left/right in row; up: (r-1,c),(r-1,c+1); down: (r+1,c),(r+1,c-1)
        deltas = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, -1)]
        while queue:
            r, c = queue.popleft()
            if goal_pred(r, c):
                return True
            for dr, dc in deltas:
                nr, nc = r + dr, c + dc
                if (nr, nc) in visited:
                    continue
                if 0 <= nr < len(self.board) and 0 <= nc < len(self.board[nr]):
                    if self.board[nr][nc] == player:
                        visited.add((nr, nc))
                        queue.append((nr, nc))
        return False

    def get_winner(self):
        # X: left to right
        if self._has_path("X", lambda r, c: c == 0, lambda r, c: c == len(self.board[r]) - 1):
            return "X"
        # O: top to bottom
        if self._has_path("O", lambda r, c: r == 0, lambda r, c: r == len(self.board) - 1):
            return "O"
        return ""
