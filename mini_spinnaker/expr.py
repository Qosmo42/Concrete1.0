"""Restricted expression evaluator and `${...}` interpolation.

This is an original, safe subset inspired by pipeline expression languages. It
never calls ``eval``; only literals, context paths, indexing, comparisons,
boolean operators, and basic arithmetic are supported.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from .errors import ExpressionError

_NUMERIC = (int, float)


@dataclass(frozen=True)
class Token:
    kind: str
    value: Any
    pos: int


def _tokenize(text: str) -> list[Token]:
    tokens: list[Token] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch.isspace():
            i += 1
            continue
        if ch in "\"'":
            quote = ch
            start = i
            i += 1
            out: list[str] = []
            while i < n and text[i] != quote:
                c = text[i]
                if c == "\\":
                    i += 1
                    if i >= n:
                        raise ExpressionError(f"unterminated string at position {start}")
                    esc = text[i]
                    mapping = {"n": "\n", "t": "\t", "r": "\r", "\\": "\\", "'": "'", '"': '"'}
                    if esc in mapping:
                        out.append(mapping[esc])
                    elif esc == "u":
                        hexpart = text[i + 1 : i + 5]
                        if len(hexpart) != 4:
                            raise ExpressionError(f"invalid unicode escape at position {i}")
                        try:
                            out.append(chr(int(hexpart, 16)))
                        except ValueError as exc:
                            raise ExpressionError(f"invalid unicode escape at position {i}") from exc
                        i += 4
                    else:
                        raise ExpressionError(f"unknown escape '\\{esc}' at position {i}")
                    i += 1
                else:
                    out.append(c)
                    i += 1
            if i >= n:
                raise ExpressionError(f"unterminated string at position {start}")
            i += 1
            tokens.append(Token("STRING", "".join(out), start))
            continue
        if ch.isdigit():
            start = i
            while i < n and text[i].isdigit():
                i += 1
            if i < n and text[i] == ".":
                i += 1
                if i >= n or not text[i].isdigit():
                    raise ExpressionError(f"invalid number at position {start}")
                while i < n and text[i].isdigit():
                    i += 1
            raw = text[start:i]
            value: Any = float(raw) if "." in raw else int(raw)
            if i < n and (text[i].isalpha() or text[i] == "_"):
                raise ExpressionError(f"invalid number at position {start}")
            tokens.append(Token("NUMBER", value, start))
            continue
        if ch.isalpha() or ch == "_":
            start = i
            while i < n and (text[i].isalnum() or text[i] == "_"):
                i += 1
            word = text[start:i]
            if word in ("true", "false", "null"):
                tokens.append(Token("LITERAL", {"true": True, "false": False, "null": None}[word], start))
            elif word in ("and", "or", "not"):
                tokens.append(Token("OP", word, start))
            else:
                tokens.append(Token("IDENT", word, start))
            continue
        two = text[i : i + 2]
        if two in ("==", "!=", "<=", ">=", "&&", "||"):
            tokens.append(Token("OP", two, i))
            i += 2
            continue
        if ch in "<>!+-*/%()[].":
            tokens.append(Token("OP", ch, i))
            i += 1
            continue
        raise ExpressionError(f"unexpected character '{ch}' at position {i}")
    tokens.append(Token("EOF", None, n))
    return tokens


class _Parser:
    def __init__(self, tokens: list[Token]) -> None:
        self.tokens = tokens
        self.index = 0

    def peek(self) -> Token:
        return self.tokens[self.index]

    def take(self) -> Token:
        token = self.tokens[self.index]
        self.index += 1
        return token

    def accept_op(self, *values: str) -> Token | None:
        token = self.peek()
        if token.kind == "OP" and token.value in values:
            self.index += 1
            return token
        return None

    def expect_op(self, value: str) -> Token:
        token = self.accept_op(value)
        if token is None:
            current = self.peek()
            raise ExpressionError(
                f"expected '{value}' at position {current.pos}, found {current.value!r}"
            )
        return token

    def parse(self) -> Any:
        if self.peek().kind == "EOF":
            raise ExpressionError("expression must not be empty")
        node = self.parse_or()
        if self.peek().kind != "EOF":
            token = self.peek()
            raise ExpressionError(
                f"unexpected token {token.value!r} at position {token.pos}"
            )
        return node

    def parse_or(self) -> Any:
        node = self.parse_and()
        while self.accept_op("||", "or"):
            node = ("logical", "or", node, self.parse_and())
        return node

    def parse_and(self) -> Any:
        node = self.parse_not()
        while self.accept_op("&&", "and"):
            node = ("logical", "and", node, self.parse_not())
        return node

    def parse_not(self) -> Any:
        if self.accept_op("!", "not"):
            return ("unary", "not", self.parse_not())
        return self.parse_comparison()

    def parse_comparison(self) -> Any:
        node = self.parse_additive()
        op = self.accept_op("==", "!=", "<", "<=", ">", ">=")
        if op is not None:
            node = ("binary", op.value, node, self.parse_additive())
        return node

    def parse_additive(self) -> Any:
        node = self.parse_multiplicative()
        while True:
            op = self.accept_op("+", "-")
            if op is None:
                return node
            node = ("binary", op.value, node, self.parse_multiplicative())

    def parse_multiplicative(self) -> Any:
        node = self.parse_unary()
        while True:
            op = self.accept_op("*", "/", "%")
            if op is None:
                return node
            node = ("binary", op.value, node, self.parse_unary())

    def parse_unary(self) -> Any:
        if self.accept_op("-"):
            return ("unary", "-", self.parse_unary())
        return self.parse_postfix()

    def parse_postfix(self) -> Any:
        node = self.parse_primary()
        while True:
            if self.accept_op("."):
                token = self.take()
                if token.kind not in ("IDENT", "LITERAL"):
                    raise ExpressionError(f"expected property name at position {token.pos}")
                name = token.value if token.kind == "IDENT" else str(token.value)
                node = ("attr", node, name)
            elif self.accept_op("["):
                index_node = self.parse_or()
                self.expect_op("]")
                node = ("index", node, index_node)
            else:
                return node

    def parse_primary(self) -> Any:
        token = self.take()
        if token.kind in ("NUMBER", "STRING", "LITERAL"):
            return ("lit", token.value)
        if token.kind == "IDENT":
            return ("var", token.value)
        if token.kind == "OP" and token.value == "(":
            node = self.parse_or()
            self.expect_op(")")
            return node
        if token.kind == "EOF":
            raise ExpressionError("unexpected end of expression")
        raise ExpressionError(f"unexpected token {token.value!r} at position {token.pos}")


def parse_expression(text: str) -> Any:
    if not isinstance(text, str) or not text.strip():
        raise ExpressionError("expression must be a non-empty string")
    return _Parser(_tokenize(text)).parse()


def _require_number(value: Any, operator: str) -> int | float:
    if isinstance(value, bool) or not isinstance(value, _NUMERIC):
        raise ExpressionError(
            f"operator '{operator}' requires numbers, got {type(value).__name__}"
        )
    return value


def _require_bool(value: Any, operator: str) -> bool:
    if not isinstance(value, bool):
        raise ExpressionError(
            f"operator '{operator}' requires booleans, got {type(value).__name__}"
        )
    return value


def _eval(node: Any, context: dict[str, Any]) -> Any:
    kind = node[0]
    if kind == "lit":
        return node[1]
    if kind == "var":
        name = node[1]
        if not isinstance(context, dict) or name not in context:
            raise ExpressionError(f"unknown variable '{name}'")
        return context[name]
    if kind == "attr":
        obj = _eval(node[1], context)
        name = node[2]
        if isinstance(obj, dict) and name in obj:
            return obj[name]
        raise ExpressionError(f"unknown property '{name}'")
    if kind == "index":
        obj = _eval(node[1], context)
        index = _eval(node[2], context)
        if isinstance(obj, dict):
            try:
                if index in obj:
                    return obj[index]
            except TypeError as exc:
                raise ExpressionError(f"invalid index {index!r}") from exc
            raise ExpressionError(f"unknown key {index!r}")
        if isinstance(obj, (list, tuple, str)):
            if isinstance(index, bool) or not isinstance(index, int):
                raise ExpressionError(f"index must be an integer, got {index!r}")
            try:
                return obj[index]
            except IndexError as exc:
                raise ExpressionError(f"index {index} out of range") from exc
        raise ExpressionError(f"cannot index value of type {type(obj).__name__}")
    if kind == "unary":
        op = node[1]
        value = _eval(node[2], context)
        if op == "not":
            return not _require_bool(value, "not")
        if op == "-":
            return -_require_number(value, "-")
        raise ExpressionError(f"unsupported unary operator '{op}'")
    if kind == "logical":
        op = node[1]
        left = _require_bool(_eval(node[2], context), op)
        if op == "and":
            if not left:
                return False
            return _require_bool(_eval(node[3], context), op)
        if left:
            return True
        return _require_bool(_eval(node[3], context), op)
    if kind == "binary":
        op = node[1]
        left = _eval(node[2], context)
        right = _eval(node[3], context)
        if op == "==":
            return left == right
        if op == "!=":
            return left != right
        if op in ("<", "<=", ">", ">="):
            both_numbers = (
                isinstance(left, _NUMERIC)
                and not isinstance(left, bool)
                and isinstance(right, _NUMERIC)
                and not isinstance(right, bool)
            )
            both_strings = isinstance(left, str) and isinstance(right, str)
            if not (both_numbers or both_strings):
                raise ExpressionError(
                    f"operator '{op}' requires two numbers or two strings"
                )
            return {
                "<": left < right,
                "<=": left <= right,
                ">": left > right,
                ">=": left >= right,
            }[op]
        if op == "+":
            if isinstance(left, str) and isinstance(right, str):
                return left + right
            return _require_number(left, op) + _require_number(right, op)
        if op == "-":
            return _require_number(left, op) - _require_number(right, op)
        if op == "*":
            return _require_number(left, op) * _require_number(right, op)
        if op == "/":
            divisor = _require_number(right, op)
            if divisor == 0:
                raise ExpressionError("division by zero")
            return _require_number(left, op) / divisor
        if op == "%":
            divisor = _require_number(right, op)
            if divisor == 0:
                raise ExpressionError("division by zero")
            return _require_number(left, op) % divisor
        raise ExpressionError(f"unsupported operator '{op}'")
    raise ExpressionError("invalid expression")


def evaluate(text: str, context: dict[str, Any] | None = None) -> Any:
    return _eval(parse_expression(text), context or {})


def _scan_template(text: str) -> list[tuple[str, str]]:
    """Split a string into ('text', value) and ('expr', source) parts."""
    parts: list[tuple[str, str]] = []
    buf: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] == "$" and i + 1 < n and text[i + 1] == "{":
            if buf:
                parts.append(("text", "".join(buf)))
                buf.clear()
            start = i + 2
            j = start
            quote: str | None = None
            escaped = False
            while j < n:
                ch = text[j]
                if quote is not None:
                    if escaped:
                        escaped = False
                    elif ch == "\\":
                        escaped = True
                    elif ch == quote:
                        quote = None
                else:
                    if ch in "\"'":
                        quote = ch
                    elif ch == "}":
                        break
                j += 1
            if j >= n or quote is not None:
                raise ExpressionError("unterminated '${...}' expression")
            source = text[start:j]
            if not source.strip():
                raise ExpressionError("empty '${...}' expression")
            parts.append(("expr", source))
            i = j + 1
        else:
            buf.append(text[i])
            i += 1
    if buf:
        parts.append(("text", "".join(buf)))
    return parts


def validate_expression(text: str) -> None:
    parse_expression(text)


def validate_template(value: Any) -> None:
    if isinstance(value, str):
        for kind, part in _scan_template(value):
            if kind == "expr":
                parse_expression(part)
    elif isinstance(value, dict):
        for item in value.values():
            validate_template(item)
    elif isinstance(value, list):
        for item in value:
            validate_template(item)


def validate_condition(text: str) -> None:
    if not isinstance(text, str) or not text.strip():
        raise ExpressionError("condition must be a non-empty string")
    stripped = text.strip()
    parts = _scan_template(stripped)
    if len(parts) == 1 and parts[0][0] == "expr":
        parse_expression(parts[0][1])
    elif any(kind == "expr" for kind, _ in parts):
        for kind, part in parts:
            if kind == "expr":
                parse_expression(part)
    else:
        parse_expression(stripped)


def _to_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return "null"
    if isinstance(value, (dict, list)):
        return json.dumps(value, separators=(",", ":"), sort_keys=True, ensure_ascii=False)
    return str(value)


def interpolate(value: Any, context: dict[str, Any] | None = None) -> Any:
    context = context or {}
    if isinstance(value, str):
        parts = _scan_template(value)
        if not parts:
            return value
        if len(parts) == 1 and parts[0][0] == "expr":
            return evaluate(parts[0][1], context)
        pieces: list[str] = []
        for kind, part in parts:
            if kind == "text":
                pieces.append(part)
            else:
                pieces.append(_to_text(evaluate(part, context)))
        return "".join(pieces)
    if isinstance(value, list):
        return [interpolate(item, context) for item in value]
    if isinstance(value, dict):
        return {key: interpolate(item, context) for key, item in value.items()}
    return value


def evaluate_condition(text: str, context: dict[str, Any] | None = None) -> bool:
    if not isinstance(text, str) or not text.strip():
        raise ExpressionError("condition must be a non-empty string")
    stripped = text.strip()
    parts = _scan_template(stripped)
    if len(parts) == 1 and parts[0][0] == "expr":
        result = evaluate(parts[0][1], context or {})
    elif any(kind == "expr" for kind, _ in parts):
        result = interpolate(stripped, context or {})
    else:
        result = evaluate(stripped, context or {})
    if not isinstance(result, bool):
        raise ExpressionError(
            f"condition must evaluate to a boolean, got {type(result).__name__}"
        )
    return result
