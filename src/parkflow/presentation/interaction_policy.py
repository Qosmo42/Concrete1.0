"""Política pura para resolver alvos clicáveis na planta.

O chamador deve passar somente o item visual superior no ponto do cursor.
Nunca se deve procurar alvos nos itens que estão atrás desse item: um adorno
sobre uma vaga bloqueia o clique na vaga subjacente.
"""
from __future__ import annotations

ROLE_KIND = 0
ROLE_VALUE = 1
KIND_SPOT = "spot"
KIND_NODE = "node"


def resolve_interactive_target(topmost_item) -> tuple[str, str] | None:
    """Resolve vaga/referência pela cadeia do item superior e somente dela."""
    current = topmost_item
    while current is not None:
        kind = current.data(ROLE_KIND)
        value = current.data(ROLE_VALUE)
        if kind == KIND_SPOT and value:
            return KIND_SPOT, str(value)
        if kind == KIND_NODE and value:
            return KIND_NODE, str(value)
        current = current.parentItem()
    return None
