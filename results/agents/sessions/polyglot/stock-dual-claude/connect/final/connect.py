class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.strip().splitlines():
            tokens = line.split()
            if tokens:
                self.board.append(tokens)

    def _has_path(self, player, start_pred, goal_pred):
        if not self.board:
            return False
        height = len(self.board)
        width = len(self.board[0])
        visited = set()
        stack = []
        for r in range(height):
            for c in range(width):
                if self.board[r][c] == player and start_pred(r, c):
                    visited.add((r, c))
                    stack.append((r, c))
        dirs = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, -1)]
        while stack:
            r, c = stack.pop()
            if goal_pred(r, c):
                return True
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if 0 <= nr < height and 0 <= nc < width:
                    if (nr, nc) not in visited and self.board[nr][nc] == player:
                        visited.add((nr, nc))
                        stack.append((nr, nc))
        return False

    def get_winner(self):
        if not self.board:
            return ""
        if self._has_path("X", lambda r, c: c == 0, lambda r, c: c == len(self.board[0]) - 1):
            return "X"
        if self._has_path("O", lambda r, c: r == 0, lambda r, c: r == len(self.board) - 1):
            return "O"
        return ""
