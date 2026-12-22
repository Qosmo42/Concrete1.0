import copy
import json


class RestAPI:
    def __init__(self, database=None):
        self.database = database if database is not None else {"users": []}
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    def _find(self, name):
        for user in self.database["users"]:
            if user.get("name") == name:
                return user
        return None

    def _recalc(self, user):
        user["balance"] = float(sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values()))

    def _user_view(self, user):
        # Return a copy with normalized structure
        return {
            "name": user["name"],
            "owes": dict(user.get("owes", {})),
            "owed_by": dict(user.get("owed_by", {})),
            "balance": float(user.get("balance", 0.0)),
        }

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                try:
                    data = json.loads(payload)
                except Exception:
                    data = {}
                names = data.get("users", []) if isinstance(data, dict) else []
                users = []
                for name in sorted(names):
                    user = self._find(name)
                    if user is not None:
                        users.append(self._user_view(user))
                return json.dumps({"users": users})
            else:
                return json.dumps({"users": [self._user_view(u) for u in self.database["users"]]})
        return json.dumps({})

    def post(self, url, payload=None):
        if not payload:
            return json.dumps({})
        try:
            data = json.loads(payload)
        except Exception:
            return json.dumps({})

        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._user_view(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._user_view(user))

        if url == "/iou":
            lender_name = data.get("lender")
            borrower_name = data.get("borrower")
            amount = float(data.get("amount", 0))
            lender = self._find(lender_name)
            borrower = self._find(borrower_name)
            if lender is None or borrower is None or lender_name == borrower_name:
                # Still return sorted existing if possible
                users = [u for u in (lender, borrower) if u is not None]
                users.sort(key=lambda u: u["name"])
                return json.dumps({"users": [self._user_view(u) for u in users]})

            lender.setdefault("owes", {})
            lender.setdefault("owed_by", {})
            borrower.setdefault("owes", {})
            borrower.setdefault("owed_by", {})

            # Borrower owes lender amount
            borrower["owes"][lender_name] = borrower["owes"].get(lender_name, 0.0) + amount
            lender["owed_by"][borrower_name] = lender["owed_by"].get(borrower_name, 0.0) + amount

            # Net lender vs borrower
            # If lender also owes borrower, offset
            if lender["owes"].get(borrower_name, 0.0) > 0 and lender["owed_by"].get(borrower_name, 0.0) > 0:
                offset = min(lender["owes"][borrower_name], lender["owed_by"][borrower_name])
                lender["owes"][borrower_name] -= offset
                lender["owed_by"][borrower_name] -= offset
                if lender["owes"][borrower_name] == 0:
                    del lender["owes"][borrower_name]
                if lender["owed_by"][borrower_name] == 0:
                    del lender["owed_by"][borrower_name]
            # Mirror on borrower side (should be consistent, but net similarly)
            if borrower["owes"].get(lender_name, 0.0) > 0 and borrower["owed_by"].get(lender_name, 0.0) > 0:
                offset = min(borrower["owes"][lender_name], borrower["owed_by"][lender_name])
                borrower["owes"][lender_name] -= offset
                borrower["owed_by"][lender_name] -= offset
                if borrower["owes"][lender_name] == 0:
                    del borrower["owes"][lender_name]
                if borrower["owed_by"][lender_name] == 0:
                    del borrower["owed_by"][lender_name]

            self._recalc(lender)
            self._recalc(borrower)

            users = sorted([lender, borrower], key=lambda u: u["name"])
            return json.dumps({"users": [self._user_view(u) for u in users]})

        return json.dumps({})
