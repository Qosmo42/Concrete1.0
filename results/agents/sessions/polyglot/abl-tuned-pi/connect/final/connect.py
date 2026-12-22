class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            self.board.append(stripped.split())

    def get_winner(self):
        if not self.board:
            return ""
        # Check X left->right, O top->bottom. Order? If both? Unfair boards could both win.
        # Canonical tests don't have both. Prefer? Check X first? Might need decide.
        # In Hex both can connect in unfair boards. Return first found? Keep X then O.
        # Actually check both and if both, ??? Return X? Let's check X then O.
        if self._has_path("X"):
            return "X"
        if self._has_path("O"):
            return "O"
        return ""

    def _has_path(self, player):
        rows = len(self.board)
        if player == "X":
            starts = [(0, c) for c in range(len(self.board[0])) if self.board[0][c] == player]
            # Actually left edge is col 0 of each row
            starts = [(r, 0) for r in range(rows) if self.board[r] and self.board[r][0] == player]
            def is_goal(r, c):
                return c == len(self.board[r]) - 1
        else:  # O top to bottom
            starts = [(0, c) for c in range(len(self.board[0])) if self.board[0][c] == player]
            def is_goal(r, c):
                return r == rows - 1

        visited = set()
        stack = list(starts)
        for s in starts:
            visited.add(s)
        while stack:
            r, c = stack.pop()
            if is_goal(r, c):
                return True
            for dr, dc in ((0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, -1)):
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < len(self.board[nr]) and (nr, nc) not in visited and self.board[nr][nc] == player:
                    visited.add((nr, nc))
                    stack.append((nr, nc))
        return False
