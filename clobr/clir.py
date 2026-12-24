"""ClobrLang (CLIR) v0.5: Homoiconic Postfix/Algebraic Latent Reasoning Bytecode & Deterministic Micro-VM."""
from __future__ import annotations
import ast, math, re
from typing import Any, Dict, List, Tuple

TOKEN_RX = re.compile(r'"[^"]*"|\[[^\]]*\]|[^\s;]+')
INLINE_EXPR_RX = re.compile(r"^-?\d+(?:\.\d+)?(?:[\^*+\-/]-?\d+(?:\.\d+)?)+$")


class ClobrVMError(RuntimeError):
    pass


def _ast_to_postfix(node: ast.AST, out: List[str]) -> None:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        out.append(str(node.value))
    elif isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub) and isinstance(node.operand, ast.Constant):
        out.append(str(-node.operand.value))
    elif isinstance(node, ast.BinOp):
        _ast_to_postfix(node.left, out)
        _ast_to_postfix(node.right, out)
        op_map = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/", ast.Pow: "^", ast.Mod: "%"}
        tp = type(node.op)
        if tp not in op_map:
            raise ClobrVMError(f"Unsupported inline operator: {tp}")
        out.append(op_map[tp])
    else:
        raise ClobrVMError("Unsupported inline expression AST")


def desugar_inline_math_token(tok: str) -> List[str]:
    """Compile compact inline numeric tokens like '3*6' or '3^2+4^2' into pure postfix CLIR tokens."""
    if not INLINE_EXPR_RX.match(tok):
        return [tok]
    py_expr = tok.replace("^", "**")
    tree = ast.parse(py_expr, mode="eval")
    out: List[str] = []
    _ast_to_postfix(tree.body, out)
    return out


class ClobrVM:
    def __init__(self, max_fuel: int = 50_000) -> None:
        self.max_fuel = max_fuel
        self.reset()

    def reset(self) -> None:
        self.stack: List[Any] = []
        self.env: Dict[str, Any] = {}
        self.funcs: Dict[str, List[str]] = {}
        self.fuel = 0
        self.assertions_passed = 0
        self.emitted: List[Any] = []

    def tokenize(self, src: str) -> List[str]:
        cleaned = re.sub(r"#[^\n]*", "", src)
        raw_toks = TOKEN_RX.findall(cleaned)
        expanded: List[str] = []
        for rt in raw_toks:
            expanded.extend(desugar_inline_math_token(rt))
        return expanded

    def eval(self, src: str) -> Tuple[Any, Dict[str, Any]]:
        toks = self.tokenize(src)
        self._run(toks)
        res = self.emitted[-1] if self.emitted else (self.stack[-1] if self.stack else True)
        return res, {
            "tokens": len(toks),
            "fuel": self.fuel,
            "assertions_passed": self.assertions_passed,
            "emitted": list(self.emitted),
            "stack_tail": list(self.stack[-4:]),
            "env": dict(self.env),
        }

    def _tick(self) -> None:
        self.fuel += 1
        if self.fuel > self.max_fuel:
            raise ClobrVMError(f"Fuel limit {self.max_fuel} exceeded")

    def _pop(self) -> Any:
        if not self.stack:
            raise ClobrVMError("CLIR stack underflow")
        return self.stack.pop()

    def _run(self, toks: List[str]) -> None:
        i, n = 0, len(toks)
        while i < n:
            self._tick()
            t = toks[i]
            if t == ":fn":
                if i + 2 >= n or toks[i + 2] != "{":
                    raise ClobrVMError("Expected '{' after :fn <name>")
                name = toks[i + 1]
                depth, j, body = 1, i + 3, []
                while j < n and depth > 0:
                    if toks[j] == "{":
                        depth += 1
                    elif toks[j] == "}":
                        depth -= 1
                    if depth > 0:
                        body.append(toks[j])
                    j += 1
                self.funcs[name] = body
                i = j
                continue
            if t.startswith("->") and len(t) > 2:
                self.env[t[2:]] = self._pop()
            elif t.startswith("$") and len(t) > 1:
                if t[1:] not in self.env:
                    raise ClobrVMError(f"Unbound variable {t}")
                self.stack.append(self.env[t[1:]])
            elif t.startswith("[") and t.endswith("]"):
                body = t[1:-1].strip()
                parts = [p.strip() for p in re.split(r"[,\s]+", body) if p.strip()] if body else []
                self.stack.append([float(v) for v in parts])
            elif t in ("+", "-", "*", "/", "%", "mod", "^", "==", "~=", "!=", "<", ">", "<=", ">=", "min", "max"):
                b, a = self._pop(), self._pop()
                if t == "+":
                    self.stack.append(a + b)
                elif t == "-":
                    self.stack.append(a - b)
                elif t == "*":
                    self.stack.append(a * b)
                elif t == "/":
                    if b == 0:
                        raise ClobrVMError("Division by zero")
                    self.stack.append(a / b)
                elif t in ("%", "mod"):
                    self.stack.append(a % b)
                elif t == "^":
                    self.stack.append(a ** b)
                elif t in ("==", "~="):
                    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
                        self.stack.append(math.isclose(float(a), float(b), rel_tol=1e-5, abs_tol=1e-5))
                    else:
                        self.stack.append(a == b)
                elif t == "!=":
                    self.stack.append(a != b)
                elif t == "<":
                    self.stack.append(a < b)
                elif t == ">":
                    self.stack.append(a > b)
                elif t == "<=":
                    self.stack.append(a <= b)
                elif t == ">=":
                    self.stack.append(a >= b)
                elif t == "min":
                    self.stack.append(min(a, b))
                elif t == "max":
                    self.stack.append(max(a, b))
            elif t == "dup":
                if not self.stack:
                    raise ClobrVMError("CLIR dup on empty stack")
                self.stack.append(self.stack[-1])
            elif t == "drop":
                self._pop()
            elif t == "swap":
                if len(self.stack) < 2:
                    raise ClobrVMError("CLIR swap requires 2 stack items")
                self.stack[-1], self.stack[-2] = self.stack[-2], self.stack[-1]
            elif t == "abs":
                self.stack.append(abs(self._pop()))
            elif t == "sqrt":
                self.stack.append(math.sqrt(self._pop()))
            elif t == "exp":
                self.stack.append(math.exp(self._pop()))
            elif t == "ln":
                self.stack.append(math.log(self._pop()))
            elif t == "round":
                self.stack.append(round(float(self._pop()), 6))
            elif t == "floor":
                self.stack.append(math.floor(float(self._pop())))
            elif t == "ceil":
                self.stack.append(math.ceil(float(self._pop())))
            elif t == "sum":
                self.stack.append(sum(self._pop()))
            elif t == "mean":
                v = self._pop()
                self.stack.append(sum(v) / max(1, len(v)))
            elif t == "len":
                self.stack.append(len(self._pop()))
            elif t == "dot":
                b, a = self._pop(), self._pop()
                self.stack.append(sum(x * y for x, y in zip(a, b)))
            elif t == "norm2":
                v = self._pop()
                self.stack.append(math.sqrt(sum(x * x for x in v)))
            elif t == "cos_sim":
                b, a = self._pop(), self._pop()
                na = math.sqrt(sum(x * x for x in a))
                nb = math.sqrt(sum(y * y for y in b))
                self.stack.append(sum(x * y for x, y in zip(a, b)) / max(na * nb, 1e-12))
            elif t == "?assert":
                if not self._pop():
                    raise ClobrVMError("CLIR ?assert invariant violated")
                self.assertions_passed += 1
            elif t == "!emit":
                if not self.stack:
                    raise ClobrVMError("CLIR !emit on empty stack")
                self.emitted.append(self.stack[-1])
            elif t in self.funcs:
                self._run(self.funcs[t])
            else:
                try:
                    self.stack.append(int(t) if re.fullmatch(r"-?\d+", t) else float(t))
                except ValueError as exc:
                    raise ClobrVMError(f"Unknown CLIR token: {t!r}") from exc
            i += 1
