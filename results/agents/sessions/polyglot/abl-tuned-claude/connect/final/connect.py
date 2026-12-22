class ConnectGame:
    def __init__(self, board):
        self.board = []
        for line in board.strip().splitlines():
            tokens = line.split()
            if tokens:
                self.board.append(tokens)

    def get_winner(self):
        if not self.board:
            return ""
        # X: left (col 0) to right (last col)
        if self._connects("X", left_right=True):
            return "X"
        if self._connects("O", left_right=False):
            return "O"
        return ""

    def _connects(self, player, left_right):
        rows = len(self.board)
        cols = len(self.board[0]) if rows else 0
        if rows == 0 or cols == 0:
            return False
        # BFS from starting edge
        from collections import deque
        visited = set()
        queue = deque()
        if left_right:
            starts = [(r, 0) for r in range(rows) if self.board[r][0] == player]
            is_target = lambda r, c: c == cols - 1
        else:
            starts = [(0, c) for c in range(cols) if self.board[0][c] == player]
            is_target = lambda r, c: r == rows - 1
        for s in starts:
            queue.append(s)
            visited.add(s)
        neighbors = [(-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0)]
        while queue:
            r, c = queue.popleft()
            if is_target(r, c):
                return True
            for dr, dc in neighbors:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < len(self.board[nr]):
                    if (nr, nc) not in visited and self.board[nr][nc] == player:
                        visited.add((nr, nc))
                        queue.append((nr, nc))
        return False
