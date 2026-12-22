"""Control API for the three editable memory collections."""

from fastapi import APIRouter

from ..agent.tools import Args, LandmarkArgs, Name, UpdateContact
from ..memory.models import PolicyMode, ScopeType
from ..memory.store import MemoryStore


class PolicyUpdate(Args):
    scope_type: ScopeType
    scope_key: Name
    mode: PolicyMode
    min_reply_delay_s: float | None = None
    max_reply_delay_s: float | None = None
    instructions: str | None = None


def memory_routes(store: MemoryStore) -> APIRouter:
    api = APIRouter(prefix="/api")

    @api.get("/contacts")
    async def contacts():
        return store.list_contacts()

    @api.put("/contacts")
    async def upsert_contact(body: UpdateContact):
        return store.upsert_contact(**body.model_dump(exclude_none=True))

    @api.delete("/contacts")
    async def delete_contact(platform: str, handle: str):
        return store.delete_contact(platform, handle)

    @api.get("/landmarks")
    async def landmarks(package_name: str | None = None):
        return store.list_landmarks(package_name)

    @api.put("/landmarks")
    async def save_landmark(body: LandmarkArgs):
        return store.save_landmark(**body.model_dump(exclude_none=True))

    @api.delete("/landmarks")
    async def delete_landmark(package_name: str, name: str):
        return store.delete_landmark(package_name, name)

    @api.get("/policies")
    async def policies():
        return store.list_policies()

    @api.put("/policies")
    async def set_policy(body: PolicyUpdate):
        return store.set_policy(**body.model_dump(exclude_none=True))

    @api.delete("/policies")
    async def delete_policy(scope_type: ScopeType, scope_key: str):
        return store.delete_policy(scope_type, scope_key)

    return api
