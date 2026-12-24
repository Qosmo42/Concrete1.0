import re

TOKEN = re.compile(r'\s*(?:(\d+\.\d*|\.\d+|\d+)|"([^"]*)"|([A-Z]+[0-9]+)(?![A-Za-z0-9(])|([A-Za-z]+)|(<>|<=|>=|[-+*/^&()=<>,:]))')
ERRORS = ("#CYCLE!", "#DIV/0!", "#VALUE!", "#NAME?")


class Err(Exception):
    pass


def tokenize(s):
    out, i = [], 0
    s = s.rstrip()
    while i < len(s):
        m = TOKEN.match(s, i)
        k = m.lastindex
        out.append((("num", "str", "ref", "name", "op")[k - 1], m.group(k)))
        i = m.end()
    return out


def col_num(c):
    n = 0
    for ch in c:
        n = n * 26 + ord(ch) - 64
    return n


def col_name(n):
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def expand(a, b):
    ca, ra = re.fullmatch(r"([A-Z]+)(\d+)", a).groups()
    cb, rb = re.fullmatch(r"([A-Z]+)(\d+)", b).groups()
    c1, c2 = sorted((col_num(ca), col_num(cb)))
    r1, r2 = sorted((int(ra), int(rb)))
    return [f"{col_name(c)}{r}" for r in range(r1, r2 + 1) for c in range(c1, c2 + 1)]


def parse(toks):
    pos = 0

    def peek():
        return toks[pos] if pos < len(toks) else (None, None)

    def take():
        nonlocal pos
        pos += 1
        return toks[pos - 1]

    def left(sub, ops):
        def f():
            n = sub()
            while peek()[0] == "op" and peek()[1] in ops:
                n = ("bin", take()[1], n, sub())
            return n
        return f

    def unary():
        if peek() == ("op", "-"):
            take()
            return ("neg", unary())
        return power()

    def power():
        base = atom()
        if peek() == ("op", "^"):
            take()
            return ("bin", "^", base, unary())
        return base

    def atom():
        k, v = take()
        if k == "num":
            return ("lit", float(v))
        if k == "str":
            return ("lit", v)
        if k == "ref":
            if peek() == ("op", ":"):
                take()
                return ("range", expand(v, take()[1]))
            return ("ref", v)
        if k == "name":
            take()
            args = []
            if peek() != ("op", ")"):
                args.append(compare())
                while peek() == ("op", ","):
                    take()
                    args.append(compare())
            take()
            return ("call", v, args)
        n = compare()
        take()
        return n

    add = left(left(unary, "*/"), "+-")
    compare = left(left(add, "&"), ("=", "<>", "<", ">", "<=", ">="))
    return compare()


def refs(n):
    if n[0] == "ref":
        yield n[1]
    elif n[0] == "range":
        yield from n[1]
    elif n[0] == "neg":
        yield from refs(n[1])
    elif n[0] == "bin":
        yield from refs(n[2])
        yield from refs(n[3])
    elif n[0] == "call":
        for a in n[2]:
            yield from refs(a)


def num(v):
    if v is None:
        return 0.0
    if isinstance(v, str):
        raise Err("#VALUE!")
    return float(v)


def text(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, float):
        return str(int(v)) if v == int(v) else repr(v)
    return v


def evaluate_sheet(cells):
    trees, values = {}, {}
    for k, raw in cells.items():
        if raw.startswith("="):
            trees[k] = parse(tokenize(raw[1:]))
        elif raw == "":
            values[k] = None
        elif re.fullmatch(r"-?(\d+(\.\d*)?|\.\d+)", raw):
            values[k] = float(raw)
        else:
            values[k] = raw
    deps = {k: {r for r in refs(t) if r in trees} for k, t in trees.items()}

    def reach(k):
        seen, stack = set(), list(deps[k])
        while stack:
            x = stack.pop()
            if x not in seen:
                seen.add(x)
                stack.extend(deps[x])
        return seen
    for k in trees:
        if k in reach(k):
            values[k] = Err("#CYCLE!")

    def cell(k):
        if k not in values:
            if k not in trees:
                return None
            try:
                v = ev(trees[k])
                values[k] = 0.0 if v is None else v
            except Err as e:
                values[k] = e
        if isinstance(values[k], Err):
            raise Err(*values[k].args)
        return values[k]

    def ev(n):
        k = n[0]
        if k == "lit":
            return n[1]
        if k == "ref":
            return cell(n[1])
        if k == "neg":
            return -num(ev(n[1]))
        if k == "bin":
            a, b = ev(n[2]), ev(n[3])
            op = n[1]
            if op == "&":
                return text(a) + text(b)
            if op in ("=", "<>", "<", ">", "<=", ">="):
                if a is None:
                    a = "" if isinstance(b, str) else 0.0
                if b is None:
                    b = "" if isinstance(a, str) else 0.0
                if isinstance(a, str) != isinstance(b, str):
                    if op in ("=", "<>"):
                        return op == "<>"
                    raise Err("#VALUE!")
                if isinstance(a, str):
                    a, b = a.lower(), b.lower()
                return {"=": a == b, "<>": a != b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b}[op]
            a, b = num(a), num(b)
            if op == "+":
                return a + b
            if op == "-":
                return a - b
            if op == "*":
                return a * b
            if op == "/":
                if b == 0:
                    raise Err("#DIV/0!")
                return a / b
            if a == 0 and b < 0:
                raise Err("#DIV/0!")
            r = a ** b
            if isinstance(r, complex):
                raise Err("#VALUE!")
            return r
        _, name, args = n
        name = name.upper()
        if name == "IF":
            c = num(ev(args[0]))
            if c != 0:
                return ev(args[1])
            return ev(args[2]) if len(args) > 2 else False
        if name == "IFERROR":
            try:
                return ev(args[0])
            except Err:
                return ev(args[1])
        if name not in ("SUM", "AVERAGE", "MIN", "MAX", "COUNT"):
            raise Err("#NAME?")
        xs = []
        for a in args:
            if a[0] == "range":
                for r in a[1]:
                    v = cell(r)
                    if isinstance(v, float):
                        xs.append(v)
            else:
                xs.append(num(ev(a)))
        if name == "COUNT":
            return float(len(xs))
        if name == "SUM":
            return sum(xs, 0.0)
        if name == "AVERAGE":
            if not xs:
                raise Err("#DIV/0!")
            return sum(xs) / len(xs)
        return (min if name == "MIN" else max)(xs) if xs else 0.0

    # evaluate dependencies first, iteratively, so long chains cannot exhaust the call stack
    waiting = {k: {d for d in deps[k] if d not in values} for k in trees if k not in values}
    users = {}
    for k, ds in waiting.items():
        for d in ds:
            users.setdefault(d, []).append(k)
    ready = [k for k, ds in waiting.items() if not ds]
    while ready:
        k = ready.pop()
        try:
            cell(k)
        except Err:
            pass
        for u in users.get(k, ()):
            waiting[u].discard(k)
            if not waiting[u]:
                ready.append(u)

    out = {}
    for k in cells:
        try:
            v = cell(k)
            out[k] = "" if v is None else v
        except Err as e:
            out[k] = e.args[0]
    return out
