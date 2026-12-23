"""Record-aware file readers with a bounded, flat streaming JSON decoder."""

import re, csv, json, time, math, zipfile
from types import SimpleNamespace
from pathlib import Path
from .config import LIMIT


def options(data):
    defaults = dict(
        header=True,
        delimiter=",",
        quote='"',
        escape=None,
        encoding="utf-8-sig",
        path="",
        sheet="",
        header_row=1,
        first_row=2,
        first_column=1,
        ignore_empty=True,
    )
    if type(data) != dict or data.keys() - defaults.keys():
        raise ValueError("Unknown parsing option")
    for k, v in data.items():
        if k != "escape" and type(v) != type(defaults[k]):
            raise ValueError("Invalid option type")
    o = SimpleNamespace(**(defaults | data))
    chars = [o.delimiter, o.quote] + ([] if o.escape is None else [o.escape])
    if (
        any(type(v) != str or len(v) != 1 or v in "\r\n\0" for v in chars)
        or len(set(chars)) != len(chars)
        or o.encoding not in ("utf-8-sig", "latin-1", "cp1252")
        or not re.fullmatch(r"(\w{1,80})?", o.path)
        or len(o.sheet) > 31
        or not 1 <= o.header_row < o.first_row <= 10001
        or not 1 <= o.first_column <= 256
    ):
        raise ValueError("Invalid parsing options")
    return o


def unique(pairs):
    if len(pairs) > 128 or len(dict(pairs)) != len(pairs):
        raise ValueError("Duplicate or excessive JSON fields")
    return dict(pairs)


def objects(path, kind, o):
    with open(path, encoding="utf-8-sig") as f:
        if kind == "jsonl":
            while line := f.readline(1048577):
                if len(line) > 1048576:
                    raise ValueError("Oversize record")
                if line.strip():
                    obj = json.loads(line, object_pairs_hook=unique)
                    yield obj[o.path] if o.path else obj
            return
        decoder = json.JSONDecoder(object_pairs_hook=unique)
        buf = ""
        pos = 0
        done = False

        def fill():
            nonlocal buf, pos, done
            if pos:
                buf = buf[pos:]
                pos = 0
            more = f.read(65536)
            done = not more
            buf += more

        def peek():
            nonlocal pos
            while True:
                while pos < len(buf) and buf[pos] in " \t\n\r":
                    pos += 1
                if pos < len(buf):
                    return buf[pos]
                if done:
                    return ""
                fill()

        def eat(c):
            nonlocal pos
            if peek() != c:
                raise ValueError("Invalid JSON structure")
            pos += 1

        def value():
            nonlocal pos
            peek()
            while True:
                try:
                    item, end = decoder.raw_decode(buf, pos)
                except json.JSONDecodeError:
                    if len(buf) - pos > 1048576 or done:
                        raise
                    fill()
                    continue
                if end - pos > 1048576:
                    raise ValueError("JSON record limit")
                pos = end
                return item

        if o.path:
            eat("{")
            if value() != o.path:
                raise ValueError("Wrong array key")
            eat(":")
        eat("[")
        if peek() != "]":
            while True:
                if peek() != "{":
                    raise ValueError("Expected objects")
                yield value()
                if peek() == "]":
                    break
                eat(",")
        eat("]")
        if o.path:
            eat("}")
        if peek():
            raise ValueError("Trailing JSON")


def raw(path, kind, o):
    if kind == "csv":
        with open(path, encoding=o.encoding, newline="") as f:

            def lines():
                while line := f.readline(1048577):
                    if len(line) > 1048576 or line.count(o.delimiter) > 10000:
                        raise ValueError("CSV line limit")
                    yield line

            it = csv.reader(
                lines(),
                delimiter=o.delimiter,
                quotechar=o.quote,
                escapechar=o.escape,
                strict=True,
            )
            first = next(it, [])
            if o.header:
                yield first
            else:
                yield [f"column_{i + 1}" for i in range(len(first))]
                yield first
            yield from it
    elif kind in ("json", "jsonl"):
        keys = None
        for obj in objects(path, kind, o):
            if not isinstance(obj, dict):
                raise ValueError("Expected flat objects")
            if keys is None:
                keys = list(obj)
                yield keys
            if obj.keys() - set(keys):
                raise ValueError("Define all JSON keys in first record")
            yield [obj.get(k) for k in keys]
    elif kind == "xlsx":
        with zipfile.ZipFile(path) as z:
            entries = z.infolist()
            if (
                len(entries) > 2000
                or sum(x.file_size for x in entries) > 300000000
                or any(
                    x.flag_bits & 1
                    or x.file_size > max(1000000, 200 * x.compress_size)
                    or ("sharedStrings" in x.filename and x.file_size > 32000000)
                    for x in entries
                )
            ):
                raise ValueError("Workbook expansion limit or encryption")
        if any(
            "vbaproject" in x.filename.lower() or "externallinks/" in x.filename.lower() for x in entries
        ):
            raise ValueError("Unsafe workbook")
        import openpyxl

        book = openpyxl.load_workbook(path, read_only=True, data_only=False, keep_links=False)
        try:
            ws = book[o.sheet] if o.sheet else book.worksheets[0]
            if (ws.max_column or 0) > o.first_column + 127:
                raise ValueError("Column limit")
            for n, row in enumerate(
                ws.iter_rows(min_row=o.header_row, min_col=o.first_column, values_only=False),
                o.header_row,
            ):
                if any(c.data_type == "f" for c in row):
                    raise ValueError("Formula cell")
                row = [c.value for c in row]
                if n > 1000000:
                    raise ValueError("Worksheet limit")
                if n == o.header_row or (
                    n >= o.first_row and (not o.ignore_empty or any(x is not None for x in row))
                ):
                    yield row
        finally:
            book.close()
    elif kind == "parquet":
        import pyarrow.parquet as pq

        with pq.ParquetFile(
            path, thrift_string_size_limit=8000000, thrift_container_size_limit=100000
        ) as pf:
            if (
                len(pf.schema) > 128
                or sum(pf.metadata.row_group(i).total_byte_size for i in range(pf.num_row_groups))
                > 400000000
            ):
                raise ValueError("Parquet expansion limit")
            yield pf.schema.names
            for i in range(pf.num_row_groups):
                for batch in pf.iter_batches(4096, row_groups=[i]):
                    yield from zip(*(col.to_pylist() for col in batch.columns))
    else:
        raise ValueError("Unsupported format")


def batches(path, kind, o=None, batch=50000):
    import pandas as pd

    o = options(o or {})
    if not 0 < Path(path).stat().st_size <= LIMIT:
        raise ValueError("Empty or oversize file")
    start = time.monotonic()
    try:
        it = raw(path, kind, o)
        names = [str(k).strip() if k is not None else "" for k in next(it, [])]
        if (
            not 1 <= len(names) <= 128
            or any(not k or len(k) > 128 or not k.isprintable() for k in names)
            or len(set(names)) != len(names)
        ):
            raise ValueError("Missing, duplicate or invalid headers")
        rows = []
        total = 0
        for i, row in enumerate(it, 1):
            if len(row) != len(names):
                raise ValueError("Uneven records")
            if i > 1000000 or i * len(names) > 3000000 or time.monotonic() - start > 240:
                raise ValueError("Processing envelope exceeded")
            clean = []
            for v in row:
                if isinstance(v, (dict, list, bytes)) or isinstance(v, float) and not math.isfinite(v):
                    raise ValueError("Expected finite scalar values")
                s = str(v) if v is not None else ""
                if "\0" in s or len(s) > 65536:
                    raise ValueError("Invalid or oversized cell")
                total += len(s)
                clean.append(s if s.strip() else None)
            if total > 205000000:
                raise ValueError("Expanded data limit")
            rows.append(clean)
            if len(rows) >= batch:
                yield pd.DataFrame(rows, columns=names, dtype=object)
                rows = []
        if rows:
            yield pd.DataFrame(rows, columns=names, dtype=object)
        if not total:
            raise ValueError("No populated rows")
    except (ValueError, UnicodeError) as e:
        if type(e) is ValueError and e.__traceback__.tb_next is None:
            raise
        raise ValueError("Invalid content or encoding. Check format and options.") from None
    except Exception:
        raise ValueError("Unreadable file. Check format, sheet and parsing options.") from None


def read(*args):
    import pandas as pd

    return pd.concat(batches(*args), ignore_index=True)
