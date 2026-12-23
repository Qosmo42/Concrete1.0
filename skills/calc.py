"""Safe calculator -- LLMs are unreliable at arithmetic, so maths goes through here."""
import ast
import math
import operator

_OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
        ast.Pow: operator.pow, ast.Mod: operator.mod, ast.FloorDiv: operator.floordiv,
        ast.USub: operator.neg, ast.UAdd: operator.pos}
_FUNCS = {"sqrt": math.sqrt, "sin": math.sin, "cos": math.cos, "tan": math.tan, "log": math.log,
          "log10": math.log10, "abs": abs, "round": round, "factorial": math.factorial,
          "floor": math.floor, "ceil": math.ceil}
_CONST = {"pi": math.pi, "e": math.e}


def _ev(n):
    if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
        return n.value
    if isinstance(n, ast.BinOp) and type(n.op) in _OPS:
        a, b = _ev(n.left), _ev(n.right)
        if isinstance(n.op, ast.Pow) and abs(b) > 1000:
            raise ValueError("exponent too large")
        return _OPS[type(n.op)](a, b)
    if isinstance(n, ast.UnaryOp) and type(n.op) in _OPS:
        return _OPS[type(n.op)](_ev(n.operand))
    if isinstance(n, ast.Name) and n.id in _CONST:
        return _CONST[n.id]
    if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in _FUNCS:
        return _FUNCS[n.func.id](*[_ev(a) for a in n.args])
    raise ValueError("unsupported expression")


def calculate(expression):
    expr = (expression or "").replace("^", "**").replace("\u00d7", "*").replace("\u00f7", "/")
    expr = expr.replace(",", "").replace("%", "/100")
    try:
        val = _ev(ast.parse(expr.strip(), mode="eval").body)
    except ZeroDivisionError:
        return {"success": False, "error": "Division by zero."}
    except Exception:
        return {"success": False, "error": f"I couldn't evaluate '{expression}'."}
    if isinstance(val, float):
        val = round(val, 10)
        if val == int(val) and abs(val) < 1e15:
            val = int(val)
    return {"success": True, "output": str(val)}
