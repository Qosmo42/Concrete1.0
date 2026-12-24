"""Testes puros da política de hit-testing; não exigem PySide6."""
from parkflow.presentation.interaction_policy import (
    KIND_NODE, KIND_SPOT, ROLE_KIND, ROLE_VALUE, resolve_interactive_target,
)


class FakeGraphicsItem:
    def __init__(self, kind=None, value=None, parent=None):
        self._data = {ROLE_KIND: kind, ROLE_VALUE: value}
        self._parent = parent

    def data(self, role):
        return self._data.get(role)

    def parentItem(self):
        return self._parent


def test_spot_item_resolves_as_spot():
    spot = FakeGraphicsItem(KIND_SPOT, "A01")
    assert resolve_interactive_target(spot) == (KIND_SPOT, "A01")


def test_access_or_elevator_resolves_as_node():
    elevator = FakeGraphicsItem(KIND_NODE, "P_230_535")
    assert resolve_interactive_target(elevator) == (KIND_NODE, "P_230_535")


def test_child_label_resolves_to_its_own_parent_spot():
    spot = FakeGraphicsItem(KIND_SPOT, "B07")
    code_label = FakeGraphicsItem(parent=spot)
    assert resolve_interactive_target(code_label) == (KIND_SPOT, "B07")


def test_decorative_top_item_blocks_target_behind_it():
    # A camada visual superior não é clicável; o dispatcher não recebe a vaga
    # subjacente porque só pode inspecionar a cadeia do item superior.
    decorative_overlay = FakeGraphicsItem()
    hidden_spot = FakeGraphicsItem(KIND_SPOT, "C12")
    assert resolve_interactive_target(decorative_overlay) is None
    assert resolve_interactive_target(hidden_spot) == (KIND_SPOT, "C12")


def test_decorative_child_without_interactive_parent_is_inert():
    decorative_parent = FakeGraphicsItem()
    arrow_label = FakeGraphicsItem(parent=decorative_parent)
    assert resolve_interactive_target(arrow_label) is None
