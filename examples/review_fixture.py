"""Fictional, intentionally incomplete review exercise. No I/O beyond local policy."""
import json
from pathlib import Path

POLICY = json.loads(Path(__file__).with_name("payout-policy.json").read_text(encoding="utf-8"))


def accept(actor, tenant, account, tier, reference, intent, records, grants):
    """Model the fixture's only debit entry point, using trusted identity inputs."""
    if POLICY["accounts"].get(account) != tenant:
        return "denied"
    if [actor, tenant, account, "debit"] not in grants:
        return "denied"
    if tier not in POLICY["payout_tiers"]:
        return "denied"
    key = (tenant, account, reference)
    if key in records:
        return "existing" if records[key] == intent else "conflict"
    records[key] = intent
    return "accepted"


def observe():
    records = {}
    grants = POLICY["grants"].copy()

    def submit(actor="ada", tenant="merchant-a", tier="approved", ref="one", amount=2500):
        return accept(actor, tenant, "shop", tier, ref, ("supplier", amount, "NGN"), records, grants)

    print("authorized, retry, changed amount:", submit(), submit(), submit(amount=3000))
    print("view only, other tenant:", submit(actor="reader", ref="reader-request"),
          submit(actor="baker", tenant="merchant-b", ref="baker-request"))
    print("pending applicant:", submit(tier="pending", ref="two"))
    grants.remove(["ada", "merchant-a", "shop", "debit"])
    print("revoked:", submit(ref="three"))
    print("accepted records:", len(records))


if __name__ == "__main__":
    observe()
