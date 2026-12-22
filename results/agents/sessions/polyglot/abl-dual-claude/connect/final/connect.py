class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.strip().splitlines():
            tokens = line.strip().split()
            if tokens:
                self.board.append(tokens)

    def get_winner(self):
        if not self.board:
            return ""
        # Check X first? Both could win in unfair boards; tests expect?
        # Check both, return X if X wins else O if O wins.
        # In canonical data only one wins at a time except maybe?
        # Prefer checking X then O - but if both, ambiguous. Keep X priority.
        if self._connects("X", left_right=True):
            return "X"
        if self._connects("O", left_right=False):
            return "O"
        return ""

    def _connects(self, player, left_right):
        rows = len(self.board)
        cols = len(self.board[0]) if rows else 0
        # BFS from starting edge
        from collections import deque
        visited = set()
        q = deque()
        if left_right:
            starts = [(r, 0) for r in range(rows) if self.board[r][0] == player]
            targets = lambda r, c: c == cols - 1
        else:
            starts = [(0, c) for c in range(cols) if self.board[0][c] == player]
            targets = lambda r, c: r == rows - 1
        for s in starts:
            if s not in visited:
                visited.add(s)
                q.append(s)
        dirs = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, -1), (1, 0)]
        while q:
            r, c = q.popleft()
            if targets(r, c):
                return True
            for dr, dc in dirs:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < len(self.board[nr]) and (nr, nc) not in visited and self.board[nr][nc] == player:
                    visited.add((nr, nc))
                    q.append((nr, nc))
        return False
