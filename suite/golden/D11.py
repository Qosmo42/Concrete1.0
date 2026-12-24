class CsvFeeder:
    def __init__(self):
        self.row, self.buf = [], []
        self.state = "start"  # start of field | plain | quoted | closed (just after a quote inside a quoted field)
        self.line_empty = True
        self.skip_lf = False
        self.first = True
        self.done = False

    def _field(self):
        self.row.append("".join(self.buf))
        self.buf = []
        self.state = "start"

    def _end_row(self, out):
        if not self.line_empty:
            self._field()
            out.append(self.row)
        self.row, self.buf, self.state, self.line_empty = [], [], "start", True

    def feed(self, chunk):
        if self.done:
            raise ValueError("already finished")
        out = []
        for ch in chunk:
            if self.first:
                self.first = False
                if ch == "\ufeff":
                    continue
            if self.skip_lf:
                self.skip_lf = False
                if ch == "\n":
                    continue
            if self.state == "quoted":
                if ch == '"':
                    self.state = "closed"
                else:
                    self.buf.append(ch)
                continue
            if self.state == "closed" and ch == '"':
                self.buf.append('"')
                self.state = "quoted"
            elif ch in "\r\n":
                self._end_row(out)
                self.skip_lf = ch == "\r"
            elif ch == ",":
                self.line_empty = False
                self._field()
            elif self.state == "closed":
                raise ValueError("text after closing quote")
            elif ch == '"' and self.state == "start":
                self.line_empty = False
                self.state = "quoted"
            else:
                self.line_empty = False
                self.state = "plain"
                self.buf.append(ch)
        return out

    def finish(self):
        if self.done:
            raise ValueError("already finished")
        self.done = True
        if self.state == "quoted":
            raise ValueError("unterminated quote")
        out = []
        self._end_row(out)
        return out
