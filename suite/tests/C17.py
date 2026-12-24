from dtest import case, run, sol

def go(want=None, **cells):
    got = sol().evaluate_sheet(dict(cells))
    assert set(got) == set(cells), f"keys {sorted(got)}"
    for k, w in (want or {}).items():
        g = got[k]
        if isinstance(w, (int, float)) and not isinstance(w, bool):
            assert isinstance(g, (int, float)) and not isinstance(g, bool) and abs(g - w) < 1e-9, f"{k}: got {g!r} want {w!r}"
        else:
            assert type(g) is type(w) and g == w, f"{k}: got {g!r} want {w!r}"

@case
def literals():
    go({"A1": 12, "A2": -0.5, "A3": "hello", "A4": "", "A5": "1,200"}, A1="12", A2="-.5", A3="hello", A4="", A5="1,200")

@case
def precedence_and_power():
    go({"A1": 14, "A2": -4, "A3": 512, "A4": 0.25, "A5": 3}, A1="=2+3*4", A2="=-2^2", A3="=2^3^2", A4="=2^-2", A5="=10-4-3")

@case
def blanks():
    go({"A1": 5, "A2": 0, "A3": "x", "A4": True, "A5": True, "A6": 0}, A1="=B9+5", A2="=B9", A3='=B9&"x"', A4="=B9=0", A5='=B9=""', A6="=Z1")

@case
def multi_letter_columns_and_reversed_range():
    go({"C1": 10, "C2": 6}, Z1="1", AA1="2", AB1="3", Z2="4", C1="=SUM(AB2:Z1)", C2="=SUM(Z1:AB1)")

@case
def functions_ignore_non_numbers_in_ranges():
    go({"B1": 6, "B2": 2, "B3": 3, "B4": 4, "B5": 2}, A1="2", A2="x", A3="", A4="4", A5="=1=1", B1="=SUM(A1:A5)", B2="=COUNT(A1:A5)", B3="=AVERAGE(A1:A5)", B4="=MAX(A1:A5)", B5="=MIN(A1:A9)")

@case
def direct_arguments_are_converted():
    go({"B1": "#VALUE!", "B2": 6, "B3": 2, "B4": 0, "B5": "#DIV/0!"}, A1="2", A2="x", B1="=SUM(A1,A2)", B2="=SUM(A1,1=1,3)", B3="=COUNT(C1,A1)", B4="=MIN(C1:C5)", B5="=AVERAGE(C1:C5)")

@case
def errors_propagate_leftmost():
    go({"A1": "#DIV/0!", "A2": "#VALUE!", "A3": "#DIV/0!", "A4": "#VALUE!", "A5": "#NAME?", "A6": "#DIV/0!"},
       A1="=1/0", A2='="a"+1', A3="=A1+A2", A4="=A2+A1", A5="=FOO(1/0)", A6="=SUM(B1:B2)", B1="=1/B9", B2="=NOPE()")

@case
def power_errors():
    go({"A1": "#DIV/0!", "A2": "#VALUE!", "A3": 1, "A4": -8}, A1="=0^-1", A2="=(-8)^0.5", A3="=0^0", A4="=(-2)^3")

@case
def lazy_if():
    go({"A1": 1, "A2": False, "A3": 7, "A4": "#DIV/0!", "A5": "#VALUE!"}, A1="=IF(1,1,1/0)", A2="=IF(0,1)", A3="=if(B1,1/0,7)", A4="=IF(1/0,1,2)", A5='=IF("x",1,2)')

@case
def iferror():
    go({"A1": 5, "A2": 2, "A3": "#DIV/0!", "A4": 9}, A1="=IFERROR(1/0,5)", A2="=IFERROR(2,1/0)", A3="=IFERROR(FOO(),1/0)", A4='=IFERROR("a"*2,9)')

@case
def comparisons():
    go({"A1": True, "A2": False, "A3": True, "A4": "#VALUE!", "A5": True, "A6": True, "A7": 2, "A8": True}, A1='="ABC"="abc"', A2='="1"=1', A3='="1"<>1', A4='="a"<1', A5='="apple"<"Banana"', A6="=1+1=2", A7="=(1=1)+(2>1)", A8='="a"&1="A1"')

@case
def concat_formatting():
    go({"A1": "3", "A2": "0.5x", "A3": "TRUE-2", "A4": "12", "A5": "33"}, A1='=1+2&""', A2='=1/2&"x"', A3='=(1=1)&-2', A4="=1&2", A5="=1+2&1+2")

@case
def self_reference_and_simple_cycle():
    go({"A1": "#CYCLE!", "B1": "#CYCLE!", "B2": "#CYCLE!", "C1": "#CYCLE!"}, A1="=A1", B1="=B2+1", B2="=B1+1", C1="=B1*0")

@case
def iferror_cannot_rescue_a_member_but_can_rescue_a_dependent():
    go({"A1": "#CYCLE!", "B1": "#CYCLE!", "C1": 5, "D1": 6}, A1="=IFERROR(B1,1)", B1="=A1", C1="=IFERROR(A1,5)", D1="=C1+1")

@case
def cycle_through_untaken_branch_and_range():
    go({"A1": "#CYCLE!", "B1": "#CYCLE!", "C1": "#CYCLE!", "C2": 3, "D1": 1}, A1="=IF(1,2,B1)", B1="=A1", C1="=SUM(C1:C3)", C2="3", D1="=IF(1,1,A1)")

@case
def overlapping_cycles():
    # A->B->C->A and A->D->B: D is on a cycle too; E only depends on it
    import itertools
    base = {"A1": "=B1+D1", "B1": "=C1", "C1": "=A1", "D1": "=IFERROR(B1,0)", "E1": "=IFERROR(D1,8)", "F1": "=D1"}
    for order in itertools.permutations(base):
        got = sol().evaluate_sheet({k: base[k] for k in order})
        assert got == {"A1": "#CYCLE!", "B1": "#CYCLE!", "C1": "#CYCLE!", "D1": "#CYCLE!", "E1": 8, "F1": "#CYCLE!"}, f"{order}: {got}"

@case
def long_dependency_chain():
    n = 400
    cells = {f"A{i}": f"=A{i + 1}+1" for i in range(1, n)}
    cells[f"A{n}"] = "1"
    assert sol().evaluate_sheet(cells)["A1"] == n

@case
def shared_dependencies_are_fast():
    cells = {f"A{i}": f"=A{i + 1}+A{i + 1}" for i in range(1, 40)}
    cells["A40"] = "1"
    assert sol().evaluate_sheet(cells)["A1"] == 2.0 ** 39

run()
