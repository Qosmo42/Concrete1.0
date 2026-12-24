import itertools
from dtest import case, eq, raises, run, sol

def parse(chunks):
    f = sol().CsvFeeder(); rows = []
    for c in chunks:
        rows += f.feed(c)
    return rows + f.finish()

def every_split(text, want):
    """The result must not depend on where the chunks are cut."""
    n = len(text)
    eq(parse([text]), want, repr(text)); eq(parse(list(text)), want, "one char at a time " + repr(text))
    for i in range(n + 1):
        for j in range(i, n + 1):
            eq(parse([text[:i], text[i:j], "", text[j:]]), want, f"split {i},{j} of {text!r}")

@case
def simple_rows():
    every_split("a,b\n1,2\n", [["a", "b"], ["1", "2"]])

@case
def last_row_without_newline():
    every_split("a,b\n1,", [["a", "b"], ["1", ""]])

@case
def crlf_and_lone_cr():
    every_split("a\r\nb\rc\nd\r", [["a"], ["b"], ["c"], ["d"]])

@case
def quoted_delimiters_and_newlines():
    every_split('"a,b","x\r\ny"\r\n"p\rq",z', [["a,b", "x\r\ny"], ["p\rq", "z"]])

@case
def escaped_quotes():
    every_split('"say ""hi""",""""\n""""""\n', [['say "hi"', '"'], ['""']])

@case
def blank_lines_versus_empty_fields():
    every_split('\n\na\n\r\n""\n,\n\r\r', [["a"], [""], ["", ""]])

@case
def quoted_empty_field_at_end():
    every_split('a,""', [["a", ""]]); every_split('""', [[""]])

@case
def quote_inside_plain_field_is_literal():
    every_split('5" pipe,a"b"\n x,"y"\n', [['5" pipe', 'a"b"'], [" x", "y"]])

@case
def byte_order_mark_only_at_the_start():
    every_split('\ufeff"a",b\n\ufeffc,d\n', [["a", "b"], ["\ufeffc", "d"]])

@case
def rows_are_returned_as_soon_as_they_end():
    f = sol().CsvFeeder()
    eq(f.feed("a,b"), []); eq(f.feed("\r"), [["a", "b"]]); eq(f.feed("\nc\n"), [["c"]]); eq(f.feed('"d"'), []); eq(f.feed("\n\n"), [["d"]]); eq(f.finish(), [])

@case
def text_after_closing_quote_is_an_error():
    for t in ('"a"b', '"a" ,b', 'x,"a"" "b'):
        for i in range(len(t) + 1):
            raises(ValueError, parse, [t[:i], t[i:]])

@case
def unterminated_quote_is_an_error():
    raises(ValueError, parse, ['a,"b\n']); raises(ValueError, parse, ['"a""'])

@case
def closed_after_finish():
    f = sol().CsvFeeder(); f.feed("a"); eq(f.finish(), [["a"]]); raises(ValueError, f.feed, "b"); raises(ValueError, f.finish)

@case
def feeders_are_independent():
    m = sol(); a, b = m.CsvFeeder(), m.CsvFeeder()
    a.feed("a,"); b.feed("x"); eq(a.feed("b\n"), [["a", "b"]]); eq(b.finish(), [["x"]])

@case
def returned_rows_are_not_reused():
    f = sol().CsvFeeder(); r1 = f.feed("a,b\n"); f.feed("c,d\n"); eq(r1, [["a", "b"]])

run()
