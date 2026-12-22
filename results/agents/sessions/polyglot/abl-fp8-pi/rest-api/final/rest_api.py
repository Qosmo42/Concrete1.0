import json
import copy


class RestAPI:
    def __init__(self, database=None):
        if database is None:
            database = {"users": []}
        self.database = database
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    @staticmethod
    def _parse(payload):
        if payload is None:
            return None
        if isinstance(payload, str):
            return json.loads(payload) if payload else None
        return payload

    @staticmethod
    def _clean(d):
        return {k: float(v) for k, v in d.items() if v != 0}

    def _normalize(self, user):
        # Return a clean copy with recomputed balance, mutating stored user too
        user["owes"] = self._clean(user.get("owes", {}))
        user["owed_by"] = self._clean(user.get("owed_by", {}))
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))
        return user

    def _find(self, name):
        for u in self.database["users"]:
            if u.get("name") == name:
                return u
        return None

    def _public(self, user):
        self._normalize(user)
        return {
            "name": user["name"],
            "owes": dict(user["owes"]),
            "owed_by": dict(user["owed_by"]),
            "balance": float(user["balance"]),
        }

    def get(self, url, payload=None):
        if url == "/users":
            data = self._parse(payload)
            if data is None:
                users = [self._public(u) for u in self.database["users"]]
            else:
                wanted = data.get("users", [])
                users = []
                for name in wanted:
                    u = self._find(name)
                    if u is not None:
                        users.append(self._public(u))
                users.sort(key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})

    def post(self, url, payload=None):
        data = self._parse(payload) or {}
        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._public(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._public(user))
        if url == "/iou":
            lender_name = data.get("lender")
            borrower_name = data.get("borrower")
            amount = float(data.get("amount", 0))
            lender = self._find(lender_name)
            borrower = self._find(borrower_name)
            if lender is None or borrower is None:
                return json.dumps({"users": []})
            # Normalize first
            self._normalize(lender)
            self._normalize(borrower)
            # borrower owes lender amount
            # Current amounts
            lender_owes_borrower = lender["owes"].get(borrower_name, 0.0)
            borrower_owes_lender = borrower["owes"].get(lender_name, 0.0)
            borrower_owes_lender += amount
            # Net
            diff = min(lender_owes_borrower, borrower_owes_lender)
            lender_owes_borrower -= diff
            borrower_owes_lender -= diff
            # Apply symmetrically
            if lender_owes_borrower:
                lender["owes"][borrower_name] = float(lender_owes_borrower)
                borrower["owed_by"][lender_name] = float(lender_owes_borrower)
            else:
                lender["owes"].pop(borrower_name, None)
                borrower["owed_by"].pop(lender_name, None)
            if borrower_owes_lender:
                borrower["owes"][lender_name] = float(borrower_owes_lender)
                lender["owed_by"][borrower_name] = float(borrower_owes_lender)
            else:
                borrower["owes"].pop(lender_name, None)
                lender["owed_by"].pop(borrower_name, None)
            users = sorted(
                [self._public(lender), self._public(borrower)],
                key=lambda x: x["name"],
            )
            return json.dumps({"users": users})
        return json.dumps({})
