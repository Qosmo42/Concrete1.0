import copy
import json


class RestAPI:
    def __init__(self, database=None):
        if database is None:
            database = {"users": []}
        self.database = copy.deepcopy(database)
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    @staticmethod
    def _parse(payload):
        if payload is None:
            return None
        if isinstance(payload, str):
            return json.loads(payload) if payload else None
        return payload

    def _find(self, name):
        for user in self.database["users"]:
            if user.get("name") == name:
                return user
        return None

    @staticmethod
    def _recompute(user):
        user["balance"] = float(
            sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values())
        )

    def get(self, url, payload=None):
        if url == "/users":
            data = self._parse(payload)
            if data is None or "users" not in data:
                users = copy.deepcopy(self.database["users"])
            else:
                wanted = data["users"]
                users = []
                for name in wanted:
                    user = self._find(name)
                    if user is not None:
                        users.append(copy.deepcopy(user))
                users.sort(key=lambda u: u["name"])
            return json.dumps({"users": users})
        return json.dumps({})

    def post(self, url, payload=None):
        data = self._parse(payload) or {}
        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(copy.deepcopy(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(copy.deepcopy(user))
        if url == "/iou":
            lender = self._find(data.get("lender"))
            borrower = self._find(data.get("borrower"))
            if lender is None or borrower is None:
                return json.dumps({"users": []})
            amount = float(data.get("amount", 0))
            # Net against existing debt lender -> borrower
            existing = lender.get("owes", {}).get(borrower["name"], 0.0)
            if existing:
                if amount <= existing:
                    remaining = existing - amount
                    if remaining == 0:
                        lender["owes"].pop(borrower["name"], None)
                        borrower["owed_by"].pop(lender["name"], None)
                    else:
                        lender["owes"][borrower["name"]] = remaining
                        borrower["owed_by"][lender["name"]] = remaining
                    amount = 0.0
                else:
                    amount -= existing
                    lender["owes"].pop(borrower["name"], None)
                    borrower["owed_by"].pop(lender["name"], None)
            if amount:
                borrower.setdefault("owes", {})[lender["name"]] = (
                    borrower["owes"].get(lender["name"], 0.0) + amount
                )
                lender.setdefault("owed_by", {})[borrower["name"]] = (
                    lender["owed_by"].get(borrower["name"], 0.0) + amount
                )
            self._recompute(lender)
            self._recompute(borrower)
            users = sorted(
                [copy.deepcopy(lender), copy.deepcopy(borrower)],
                key=lambda u: u["name"],
            )
            return json.dumps({"users": users})
        return json.dumps({})
