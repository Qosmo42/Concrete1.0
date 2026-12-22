from collections import deque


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
        # Check X first? If both, ??? In Hex both could? Tests expect? Check both, return whichever found; order maybe X then O? But 1x1 both? Single cell is both X and O? Actually cell is either. So fine.
        # To be safe, check both and if both, ??? Return first found? Might need prioritize? In real game only one. Keep X then O.
        if self._has_path("X"):
            return "X"
        if self._has_path("O"):
            return "O"
        return ""

    def _has_path(self, player):
        rows = len(self.board)
        # starts and goals
        starts = []
        if player == "X":
            for r, row in enumerate(self.board):
                if row and row[0] == player:
                    starts.append((r, 0))
        else:  # O top row
            for c, cell in enumerate(self.board[0]):
                if cell == player:
                    starts.append((0, c))
        if not starts:
            return False

        visited = set(starts)
        q = deque(starts)
        # neighbors: left/right same row, up: c-1, c ; down: c, c+1 (rows indented right)
        deltas = [(0, -1), (0, 1), (-1, 0), (-1, 1), (1, -1), (1, 0)]
        while q:
            r, c = q.popleft()
            if player == "X":
                if c == len(self.board[r]) - 1:
                    return True
            else:
                if r == rows - 1:
                    return True
            for dr, dc in deltas:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < len(self.board[nr]):
                    if (nr, nc) not in visited and self.board[nr][nc] == player:
                        visited.add((nr, nc))
                        q.append((nr, nc))
        return False
