"""Policy and editable-field selection for GUI operations."""

from dataclasses import dataclass

from phone_agent.device.protocol import ObserveResult
from phone_agent.memory.store import MemoryStore

from .safety import SafetyVerdict, UnsafeAction, targets


@dataclass(frozen=True)
class Scope:
    platform: str = ""
    handle: str = ""


_RESTRICTION = {"autonomous": 0, "draft_approval": 1, "observe_only": 2}


def screen_scope(store: MemoryStore, obs: ObserveResult, watch: Scope) -> Scope:
    # A chat message can contain somebody else's name. An unverified visible
    # label can tighten device policy but must never grant additional rights.
    package = obs.package_name
    base = store.resolve_policy(package, "")
    labels = {s for node in obs.nodes for s in (node.text, node.desc) if s}
    if watch.platform == package and watch.handle:
        labels.add(watch.handle)
    prefix = package + ":"
    candidates = [
        p
        for p in store.list_policies()
        if p.scope_type == "contact"
        and p.scope_key.startswith(prefix)
        and p.scope_key[len(prefix) :] in labels
        and _RESTRICTION[p.mode] > _RESTRICTION[base.mode]
    ]
    if not candidates:
        return Scope(package)
    strictest = max(candidates, key=lambda p: _RESTRICTION[p.mode])
    return Scope(package, strictest.scope_key[len(prefix) :])


def bind_submission(obs: ObserveResult, args: dict) -> dict:
    fields = [
        node
        for node in targets("input_text", args, obs)
        if node.editable and node.enabled
    ]
    if len(fields) != 1:
        raise UnsafeAction(
            SafetyVerdict(False, "ambiguous", "Cannot verify a single message field.")
        )
    field = fields[0]
    current = "" if args["clear"] else field.text
    if current and current == field.hint:
        raise UnsafeAction(
            SafetyVerdict(
                False, "ambiguous", "Cannot distinguish placeholder from text."
            )
        )
    # Bind the complete body before review. Editing the draft replaces this body.
    return {**args, "node_id": field.id, "clear": True, "text": current + args["text"]}
