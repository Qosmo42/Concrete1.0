"""
Tool registry: the ONLY functions the application is willing to execute.

Function calling, demystified
-----------------------------
The language model cannot run code. All it can do is produce text. We
*trained* it to produce a special kind of text when a tool would help:

    <|tool_call|>{"name":"calculate_price","arguments":{"price":150,"discount":20}}<|end|>

Everything after that is ordinary application code (see agent.py):

    1. parse the JSON                         -> parse_tool_call()
    2. look the name up in THIS registry      -> unknown names are rejected
    3. validate every argument                -> validate_arguments()
    4. call the matching Python function      -> execute()
    5. inject the result back into the prompt -> the model writes the answer

Security rule: the model's output is treated as *untrusted data*. We never
`eval` or `exec` it; we only dispatch to functions registered here, with
arguments that passed validation.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable

from .knowledge import BLOCKCHAIN_TOPICS, COURSES, TOPIC_ALIASES


@dataclass
class ToolParameter:
    name: str
    type: str  # "number" | "integer" | "string"
    description: str
    required: bool = True
    minimum: float | None = None
    maximum: float | None = None
    max_length: int | None = None


@dataclass
class Tool:
    name: str
    description: str
    function: Callable[..., Any]
    parameters: list[ToolParameter] = field(default_factory=list)

    def schema(self) -> dict[str, Any]:
        """JSON-schema-like description (shown in the UI and /model-info)."""
        props = {}
        for p in self.parameters:
            spec: dict[str, Any] = {"type": p.type, "description": p.description}
            if p.minimum is not None:
                spec["minimum"] = p.minimum
            if p.maximum is not None:
                spec["maximum"] = p.maximum
            props[p.name] = spec
        return {
            "name": self.name,
            "description": self.description,
            "parameters": {
                "type": "object",
                "properties": props,
                "required": [p.name for p in self.parameters if p.required],
            },
        }


class ToolValidationError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


# ---------------------------------------------------------------- the tools
def get_courses() -> dict[str, Any]:
    """Return the course catalogue."""
    return {"courses": [{"title": c["title"], "level": c["level"], "price": c["price"]} for c in COURSES]}


def calculate_price(price: float, discount: float) -> dict[str, Any]:
    """Apply a percentage discount to a price."""
    final = round(price * (1 - discount / 100.0), 2)
    return {
        "original_price": round(float(price), 2),
        "discount_percent": round(float(discount), 2),
        "final_price": final,
        "savings": round(float(price) - final, 2),
    }


def normalize_topic(topic: str) -> str:
    t = " ".join(topic.lower().strip().replace("_", " ").split())
    return TOPIC_ALIASES.get(t, t)


def get_blockchain_information(topic: str) -> dict[str, Any]:
    """Look a topic up in the local knowledge base."""
    key = normalize_topic(topic)
    if key in BLOCKCHAIN_TOPICS:
        return {"topic": key, "summary": BLOCKCHAIN_TOPICS[key]}
    return {"topic": key, "error": "unknown topic"}


# -------------------------------------------------------------- the registry
class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        self._tools[tool.name] = tool

    def get(self, name: str) -> Tool | None:
        return self._tools.get(name)

    def names(self) -> list[str]:
        return list(self._tools)

    def schemas(self) -> list[dict[str, Any]]:
        return [t.schema() for t in self._tools.values()]

    def validate_arguments(self, name: str, arguments: Any) -> dict[str, Any]:
        """Return cleaned arguments or raise ToolValidationError with every problem found."""
        tool = self.get(name)
        if tool is None:
            raise ToolValidationError([f"Unknown tool '{name}'. Allowed tools: {self.names()}"])
        if not isinstance(arguments, dict):
            raise ToolValidationError(["'arguments' must be a JSON object"])

        errors: list[str] = []
        clean: dict[str, Any] = {}
        allowed = {p.name for p in tool.parameters}
        for extra in sorted(set(arguments) - allowed):
            errors.append(f"Unexpected argument '{extra}'")

        for p in tool.parameters:
            if p.name not in arguments:
                if p.required:
                    errors.append(f"Missing required argument '{p.name}'")
                continue
            value = arguments[p.name]
            if p.type in ("number", "integer"):
                # bool is a subclass of int in Python -> reject explicitly
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    errors.append(f"'{p.name}' must be a {p.type}, got {type(value).__name__}")
                    continue
                if p.type == "integer" and not float(value).is_integer():
                    errors.append(f"'{p.name}' must be an integer")
                    continue
                if p.minimum is not None and value < p.minimum:
                    errors.append(f"'{p.name}' must be >= {p.minimum}")
                    continue
                if p.maximum is not None and value > p.maximum:
                    errors.append(f"'{p.name}' must be <= {p.maximum}")
                    continue
                clean[p.name] = value
            elif p.type == "string":
                if not isinstance(value, str) or not value.strip():
                    errors.append(f"'{p.name}' must be a non-empty string")
                    continue
                if p.max_length is not None and len(value) > p.max_length:
                    errors.append(f"'{p.name}' is longer than {p.max_length} characters")
                    continue
                clean[p.name] = value.strip()
            else:  # pragma: no cover - programming error in a tool definition
                errors.append(f"Parameter '{p.name}' has unsupported type {p.type}")
        if errors:
            raise ToolValidationError(errors)
        return clean

    def execute(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """Validate, then call the registered Python function."""
        clean = self.validate_arguments(name, arguments)
        tool = self._tools[name]
        try:
            return tool.function(**clean)
        except Exception as exc:  # a tool failing must never crash the chat
            return {"error": f"tool execution failed: {exc}"}


def build_default_registry() -> ToolRegistry:
    reg = ToolRegistry()
    reg.register(Tool("get_courses", "List the blockchain courses we offer, with level and price.", get_courses))
    reg.register(
        Tool(
            "calculate_price",
            "Apply a percentage discount to a price.",
            calculate_price,
            [
                ToolParameter("price", "number", "Original price", minimum=0, maximum=1_000_000),
                ToolParameter("discount", "number", "Discount in percent", minimum=0, maximum=100),
            ],
        )
    )
    reg.register(
        Tool(
            "get_blockchain_information",
            "Look up a short explanation of a blockchain topic.",
            get_blockchain_information,
            [ToolParameter("topic", "string", "Topic, e.g. 'proof of stake'", max_length=60)],
        )
    )
    return reg
