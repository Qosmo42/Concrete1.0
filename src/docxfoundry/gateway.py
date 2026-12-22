"""Progressive discovery and execution for CLI and MCP clients."""

import base64
from collections.abc import Callable
from dataclasses import dataclass
from inspect import Parameter, signature
from pathlib import Path
from typing import Any
from zipfile import BadZipFile

from pydantic import BaseModel, ConfigDict, Field, ValidationError, create_model
from pypdfium2 import PdfiumError

from .artifacts import RevisionConflict


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    action: str = "help"
    params: dict[str, Any] = Field(default_factory=dict)


class Step(Request):
    action: str


@dataclass(frozen=True, slots=True)
class Action:
    name: str
    category: str
    operation: Callable
    params: type[BaseModel]


class Gateway:
    """Register typed operations once. Only the requested schema crosses the wire."""

    def __init__(self, root: Path):
        self.root = root
        self.actions: dict[str, Action] = {}
        self.action("Discover")(self.help)
        self.action("Automate")(self.batch)

    def action(self, category: str):
        def register(fn):
            fields: dict[str, Any] = {
                name: (p.annotation, ... if p.default is Parameter.empty else p.default)
                for name, p in signature(fn).parameters.items()
            }
            model = create_model(
                fn.__name__,
                __config__=ConfigDict(extra="forbid", strict=True, allow_inf_nan=False),
                **fields,
            )
            self.actions[fn.__name__] = Action(fn.__name__, category, fn, model)
            return fn

        return register

    def schema(self):
        schema = Request.model_json_schema()
        schema["properties"]["action"]["enum"] = list(self.actions)
        return schema

    def help(self, action: str | None = None):
        """List actions or supply action to see its parameter schema."""
        if action is None:
            categories: dict[str, list[str]] = {}
            for spec in self.actions.values():
                categories.setdefault(spec.category, []).append(spec.name)
            return dict(
                actions={name: spec.operation.__doc__ for name, spec in self.actions.items()},
                categories=categories,
                example={"action": "help", "params": {"action": "read"}},
            )
        if action not in self.actions:
            raise ValueError("Unknown action. Call help for available actions.")
        spec = self.actions[action]
        return dict(
            action=action,
            category=spec.category,
            description=spec.operation.__doc__,
            params=spec.params.model_json_schema(),
        )

    def batch(self, steps: list[Step]):
        """Run ordered actions. Use {"$ref":"0.revision"} for prior results. Stops on failure. Prior outputs remain."""
        if not steps or any(step.action == "batch" for step in steps):
            raise ValueError("Provide a nonempty list of non-batch actions")
        results = []
        for i, step in enumerate(steps):
            try:
                params = _resolve(step.params, results)
            except (ValueError, IndexError, KeyError, TypeError):
                return dict(
                    failed_step=i,
                    results=results,
                    error={
                        "code": "bad_reference",
                        "message": "Use an earlier step index and an existing result field.",
                    },
                )
            result = self.execute(dict(action=step.action, params=params))
            if "error" in result:
                return dict(failed_step=i, results=results, error=result["error"])
            results.append(result)
        return dict(results=results)

    def execute(self, payload: dict) -> dict:
        try:
            request = Request.model_validate(payload)
            if request.action not in self.actions:
                return {
                    "error": {
                        "code": "unknown_action",
                        "message": "Call help to list actions.",
                        "actions": list(self.actions),
                    }
                }
            spec = self.actions[request.action]
            params = spec.params.model_validate(request.params)
            value = spec.operation(**dict(params))
            if isinstance(value, bytes):
                return {"mime": "image/png", "image": base64.b64encode(value).decode("ascii")}
            return value
        except Exception as exc:
            return {"error": describe(exc, self.root)}


def _resolve(value, results):
    if isinstance(value, list):
        return [_resolve(item, results) for item in value]
    if not isinstance(value, dict):
        return value
    if value.keys() != {"$ref"}:
        return {k: _resolve(v, results) for k, v in value.items()}
    item = results
    for key in str(value["$ref"]).split("."):
        if isinstance(item, list) and key.isdecimal():
            item = item[int(key)]
        elif isinstance(item, dict):
            item = item[key]
        else:
            raise ValueError("Invalid reference")
    return item


def describe(exc: Exception, root: Path) -> dict:
    if isinstance(exc, ValidationError):
        return dict(
            code="invalid_params",
            message="Check the action schema with help.",
            fields=exc.errors(include_input=False, include_url=False, include_context=False),
        )
    code, hint = next(
        (
            (code, hint)
            for error, code, hint in (
                (RevisionConflict, "stale_revision", "Read or plan again before retrying."),
                (FileExistsError, "output_exists", "Choose a new output path."),
                (FileNotFoundError, "not_found", "Check the relative file name."),
                (PermissionError, "access_denied", "Check workspace paths and conversion permissions."),
                (
                    (BadZipFile, SyntaxError, UnicodeError, PdfiumError),
                    "invalid_document",
                    "Open or repair the source document.",
                ),
                (KeyError, "missing_key", "Check identifiers against the latest read."),
                (ValueError, "invalid_request", "Check the action parameters and document."),
                (OSError, "io_error", "Check available space and file access."),
            )
            if isinstance(exc, error)
        ),
        ("operation_failed", "Check the document and installed engines."),
    )
    message = str(exc).replace(str(root), ".") or type(exc).__name__
    if isinstance(exc, BadZipFile):
        message = (
            "Cannot open this Word document. Check for damage, password protection or a renamed file."
        )
    return dict(code=code, message=message, hint=hint)
