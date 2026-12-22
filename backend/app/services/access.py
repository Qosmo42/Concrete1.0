from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

import sqlalchemy as sa

from app.models.enums import Classification


class ActorRole(StrEnum):
    OWNER = "owner"
    PROJECT_MEMBER = "project_member"
    SERVICE = "service"
    WORKER = "worker"


_CLASSIFICATION_RANK = {
    Classification.L0: 0,
    Classification.L1: 1,
    Classification.L2: 2,
    Classification.L3: 3,
}


@dataclass(frozen=True, slots=True)
class AccessContext:
    vault_id: UUID
    actor_id: UUID
    actor_role: ActorRole
    project_id: UUID | None
    classification_ceiling: Classification
    request_id: str


def classification_rank(value: Classification) -> int:
    return _CLASSIFICATION_RANK[value]


def allowed_classifications(
    context: AccessContext,
    requested_max: Classification | None = None,
) -> set[Classification]:
    ceiling = classification_rank(context.classification_ceiling)
    if requested_max is not None:
        ceiling = min(ceiling, classification_rank(requested_max))

    if context.actor_role in {ActorRole.OWNER, ActorRole.SERVICE, ActorRole.WORKER}:
        return {
            classification
            for classification, rank in _CLASSIFICATION_RANK.items()
            if rank <= ceiling
        }

    allowed = {Classification.L0}
    if context.project_id is not None and ceiling >= classification_rank(Classification.L1):
        allowed.add(Classification.L1)
    return allowed


def may_access_item(
    context: AccessContext,
    *,
    classification: Classification,
    project_id: UUID | None,
    requested_project_id: UUID | None = None,
    requested_max: Classification | None = None,
) -> bool:
    if classification not in allowed_classifications(context, requested_max):
        return False
    if requested_project_id is not None and project_id != requested_project_id:
        return False
    if context.actor_role == ActorRole.PROJECT_MEMBER:
        if classification == Classification.L0:
            return True
        return project_id is not None and project_id == context.project_id
    return True


def sql_scope_predicates(
    context: AccessContext,
    model: object,
    *,
    requested_project_id: UUID | None = None,
    exclude_l3: bool = False,
) -> list[sa.ColumnElement[bool]]:
    """Build strict vault/project/classification predicates for global queries."""

    classifications = allowed_classifications(context)
    if exclude_l3:
        classifications -= {Classification.L3}
    predicates = [
        model.vault_id == context.vault_id,  # type: ignore[attr-defined]
        model.classification.in_(classifications),  # type: ignore[attr-defined]
    ]
    if exclude_l3:
        predicates.append(model.classification != Classification.L3)  # type: ignore[attr-defined]
    if context.actor_role == ActorRole.PROJECT_MEMBER:
        if context.project_id is None:
            predicates.append(sa.false())
        else:
            predicates.append(model.project_id == context.project_id)  # type: ignore[attr-defined]
    if requested_project_id is not None:
        predicates.append(model.project_id == requested_project_id)  # type: ignore[attr-defined]
    return predicates
