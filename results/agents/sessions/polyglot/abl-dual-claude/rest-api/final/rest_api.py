import json
import copy


class RestAPI:
    def __init__(self, database=None):
        self.database = database if database is not None else {"users": []}
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    def _find(self, name):
        for u in self.database["users"]:
            if u.get("name") == name:
                return u
        return None

    def _recalc(self, user):
        user.setdefault("owes", {})
        user.setdefault("owed_by", {})
        # Remove zero entries
        user["owes"] = {k: float(v) for k, v in user["owes"].items() if v != 0}
        user["owed_by"] = {k: float(v) for k, v in user["owed_by"].items() if v != 0}
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))

    def _view(self, user):
        self._recalc(user)
        return {
            "name": user["name"],
            "owes": dict(user["owes"]),
            "owed_by": dict(user["owed_by"]),
            "balance": float(user["balance"]),
        }

    def get(self, url, payload=None):
        if url == "/users":
            if payload is None:
                return json.dumps({"users": [self._view(u) for u in self.database["users"]]})
            try:
                data = json.loads(payload)
            except Exception:
                data = {}
            names = data.get("users", []) if isinstance(data, dict) else []
            result = []
            for name in sorted(names):
                u = self._find(name)
                if u is not None:
                    result.append(self._view(u))
            return json.dumps({"users": result})
        return json.dumps({})

    def post(self, url, payload=None):
        if payload is None:
            data = {}
        else:
            try:
                data = json.loads(payload)
            except Exception:
                data = {}
        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._view(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._view(user))
        if url == "/iou":
            lender_name = data.get("lender")
            borrower_name = data.get("borrower")
            amount = float(data.get("amount", 0))
            lender = self._find(lender_name)
            borrower = self._find(borrower_name)
            if lender is None or borrower is None or lender_name == borrower_name:
                # Still return sorted pair if both exist
                users = [u for u in (lender, borrower) if u is not None]
                users.sort(key=lambda u: u["name"])
                return json.dumps({"users": [self._view(u) for u in users]})
            # Current amounts
            lender_owes_borrower = float(lender.get("owes", {}).get(borrower_name, 0.0))
            borrower_owes_lender = float(borrower.get("owes", {}).get(lender_name, 0.0))
            # New debt: borrower owes lender `amount`
            borrower_owes_lender += amount
            # Net against opposite direction
            if lender_owes_borrower > 0 and borrower_owes_lender > 0:
                offset = min(lender_owes_borrower, borrower_owes_lender)
                lender_owes_borrower -= offset
                borrower_owes_lender -= offset
            # Apply symmetrically
            for user, other, val in (
                (lender, borrower_name, lender_owes_borrower),
                (borrower, lender_name, borrower_owes_lender),
            ):
                user.setdefault("owes", {})
                if val == 0:
                    user["owes"].pop(other, None)
                else:
                    user["owes"][other] = float(val)
            for user, other, val in (
                (lender, borrower_name, borrower_owes_lender),
                (borrower, lender_name, lender_owes_borrower),
            ):
                user.setdefault("owed_by", {})
                if val == 0:
                    user["owed_by"].pop(other, None)
                else:
                    user["owed_by"][other] = float(val)
            users = sorted([lender, borrower], key=lambda u: u["name"])
            return json.dumps({"users": [self._view(u) for u in users]})
        return json.dumps({})
