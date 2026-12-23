import json, pytest, zipfile, pandas as pd
from openpyxl import Workbook
from shared.parsers import read, options
from shared.schema_engine import profile


@pytest.mark.parametrize("kind", ["csv", "json", "jsonl", "parquet", "xlsx"])
def test_formats(tmp_path, kind):
    p = tmp_path / kind
    opts = dict()
    data = [dict(a="é\n;", b=1), dict(a="xyz", b=2)]
    if kind == "csv":
        p.write_bytes("a;b\n'é\n;';1\nxy\\z;2".encode("latin1"))
        opts = dict(delimiter=";", quote="'", escape="\\", encoding="latin-1")
    if kind == "json":
        p.write_text(json.dumps(dict(items=data)))
        opts = dict(path="items")
    if kind == "jsonl":
        p.write_text("\n".join(map(json.dumps, data)))
    if kind == "parquet":
        pd.DataFrame(data).to_parquet(p, row_group_size=1)
    if kind == "xlsx":
        p = p.with_suffix(".xlsx")
        w = Workbook()
        for row in [[], ["", "a", "b"], [], ["", "é\n;", 1], [], ["", "xyz", 2]]:
            w.active.append(row)
        w.save(p)
        opts = dict(sheet="Sheet", header_row=2, first_row=4, first_column=2)
    df = read(p, kind, opts)
    assert df.values.tolist() == [["é\n;", "1"], ["xyz", "2"]]
    assert profile(df, {})["columns"]["b"]["mean"] == 1.5


@pytest.mark.parametrize(
    "kind,content",
    [
        ("csv", b""),
        ("csv", b"a,a\n1,2"),
        ("csv", b"a\n\xff"),
        ("json", b'[{"x":{"b":2}}]'),
        ("json", b'[{"x":1,"x":2}]'),
        ("jsonl", b"[[[[[]]]]]"),
        ("parquet", b"invalid"),
        ("xlsx", b"bad"),
    ],
)
def test_bad(tmp_path, kind, content):
    p = tmp_path / ("bad." + kind)
    p.write_bytes(content)
    with pytest.raises(ValueError):
        read(p, kind)


def test_bad_sheet(tmp_path):
    p = tmp_path / "s.xlsx"
    w = Workbook()
    w.active.append(["x"])
    w.active.append(["=1+2"])
    w.save(p)
    with pytest.raises(ValueError):
        read(p, "xlsx")
    with pytest.raises(ValueError):
        options(dict(quote=","))
    with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("large", "a" * 2000000)
    with pytest.raises(ValueError):
        read(p, "xlsx")
