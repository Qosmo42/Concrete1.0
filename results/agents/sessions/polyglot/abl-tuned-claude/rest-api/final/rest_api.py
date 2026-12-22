import copy
import json


class RestAPI:
    def __init__(self, database=None):
        if database is None:
            database = {"users": []}
        self.database = database
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    def _find(self, name):
        for user in self.database["users"]:
            if user.get("name") == name:
                return user
        return None

    def _recalc(self, user):
        user.setdefault("owes", {})
        user.setdefault("owed_by", {})
        # Remove zero entries
        user["owes"] = {k: v for k, v in user["owes"].items() if v != 0}
        user["owed_by"] = {k: v for k, v in user["owed_by"].items() if v != 0}
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))

    def _user_copy(self, user):
        # Return a deep copy with recalculated balance, ensuring float amounts
        u = copy.deepcopy(user)
        u.setdefault("owes", {})
        u.setdefault("owed_by", {})
        u["owes"] = {k: float(v) for k, v in u["owes"].items()}
        u["owed_by"] = {k: float(v) for k, v in u["owed_by"].items()}
        u["balance"] = float(sum(u["owed_by"].values()) - sum(u["owes"].values()))
        return u

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                try:
                    data = json.loads(payload)
                except Exception:
                    data = {}
                names = data.get("users", []) if isinstance(data, dict) else []
                users = []
                for name in names:
                    user = self._find(name)
                    if user is not None:
                        users.append(self._user_copy(user))
                users.sort(key=lambda u: u["name"])
                return json.dumps({"users": users})
            else:
                users = [self._user_copy(u) for u in self.database["users"]]
                users.sort(key=lambda u: u["name"])
                return json.dumps({"users": users})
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
            if name is None:
                return json.dumps({})
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._user_copy(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._user_copy(user))
        if url == "/iou":
            lender_name = data.get("lender")
            borrower_name = data.get("borrower")
            amount = float(data.get("amount", 0))
            lender = self._find(lender_name)
            borrower = self._find(borrower_name)
            if lender is None or borrower is None or lender_name == borrower_name:
                # Still return sorted copies if found
                users = [self._user_copy(u) for u in (lender, borrower) if u is not None]
                users.sort(key=lambda u: u["name"])
                return json.dumps({"users": users})
            lender.setdefault("owes", {})
            lender.setdefault("owed_by", {})
            borrower.setdefault("owes", {})
            borrower.setdefault("owed_by", {})

            remaining = amount
            # If lender already owes borrower, net against that
            if lender["owes"].get(borrower_name, 0) > 0:
                offset = min(remaining, lender["owes"][borrower_name])
                lender["owes"][borrower_name] -= offset
                if borrower["owed_by"].get(lender_name, 0) > 0:
                    borrower["owed_by"][lender_name] -= offset
                remaining -= offset
            # If borrower already owes lender (shouldn't happen if netted, but handle)
            # Actually new loan increases borrower owes lender; if borrower already owed, just add.
            # No offset needed beyond above.
            if remaining > 0:
                borrower["owes"][lender_name] = borrower["owes"].get(lender_name, 0) + remaining
                lender["owed_by"][borrower_name] = lender["owed_by"].get(borrower_name, 0) + remaining
            self._recalc(lender)
            self._recalc(borrower)
            users = [self._user_copy(lender), self._user_copy(borrower)]
            users.sort(key=lambda u: u["name"])
            return json.dumps({"users": users})
        return json.dumps({})
