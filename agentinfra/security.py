"""Trust decisions deliberately live outside the model/agent planner."""
from dataclasses import dataclass
from hashlib import sha256
from hmac import compare_digest
from secrets import token_urlsafe
from time import time

@dataclass
class Agent:
    agent_id: str
    owner: str
    credential_hash: str
    active: bool = True

@dataclass
class Delegation:
    delegation_id: str
    subject: str
    agent_id: str
    actions: frozenset[str]
    resource: str
    limit: int
    expires_at: float
    revoked: bool = False
    spent: int = 0

@dataclass(frozen=True)
class Decision:
    allowed: bool
    reason: str

class TrustStore:
    """In-memory educational registry and policy store (not an OAuth server)."""
    def __init__(self):
        self.agents: dict[str, Agent] = {}
        self.delegations: dict[str, Delegation] = {}

    def register(self, agent_id: str, owner: str) -> str:
        if agent_id in self.agents:
            raise ValueError("Agent already exists")
        credential = token_urlsafe(32)
        self.agents[agent_id] = Agent(agent_id, owner, sha256(credential.encode()).hexdigest())
        return credential

    def grant(self, subject: str, agent_id: str, *, limit: int = 10000,
              expires_at: float | None = None) -> Delegation:
        if agent_id not in self.agents or not self.agents[agent_id].active:
            raise ValueError("Unknown or inactive agent")
        if self.agents[agent_id].owner != subject:
            raise ValueError("Only the demo owner may grant authority")
        if type(limit) is not int or limit <= 0:
            raise ValueError("Invalid limit")
        grant = Delegation("grant-" + token_urlsafe(9), subject, agent_id,
                           frozenset({"catalog", "purchase"}), "office-equipment",
                           limit, time() + 3600 if expires_at is None else expires_at)
        self.delegations[grant.delegation_id] = grant
        return grant

    def revoke(self, delegation_id: str):
        self.delegations[delegation_id].revoked = True

    def decide(self, *, agent_id: str, credential: str, delegation_id: str,
               tool: str, args: dict, approved: bool = False) -> Decision:
        # Fail closed. Neither identity nor amount is accepted from an LLM as authority.
        agent = self.agents.get(agent_id)
        if not agent or not agent.active or not compare_digest(
            agent.credential_hash, sha256(credential.encode()).hexdigest()
        ):
            return Decision(False, "INVALID_AGENT_CREDENTIAL")
        grant = self.delegations.get(delegation_id)
        if not grant or grant.agent_id != agent_id or grant.subject != agent.owner:
            return Decision(False, "DELEGATION_ACTOR_MISMATCH")
        if grant.revoked:
            return Decision(False, "DELEGATION_REVOKED")
        if time() >= grant.expires_at:
            return Decision(False, "DELEGATION_EXPIRED")
        if tool not in grant.actions:
            return Decision(False, "ACTION_NOT_DELEGATED")
        if not isinstance(args, dict) or args.get("resource") != grant.resource:
            return Decision(False, "RESOURCE_NOT_DELEGATED")
        if tool == "catalog":
            if set(args) != {"resource"}:
                return Decision(False, "INVALID_ARGUMENTS")
            return Decision(True, "CATALOG_ALLOWED")
        if tool == "purchase":
            if set(args) != {"resource", "amount"}:
                return Decision(False, "INVALID_ARGUMENTS")
            amount = args.get("amount")
            if type(amount) is not int or amount <= 0:
                return Decision(False, "INVALID_AMOUNT")
            if amount > grant.limit - grant.spent:
                return Decision(False, "BUDGET_EXCEEDED")
            if amount >= 8000 and not approved:
                return Decision(False, "HUMAN_APPROVAL_REQUIRED")
            return Decision(True, "PURCHASE_ALLOWED")
        return Decision(False, "UNKNOWN_ACTION")
