import json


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

    def _recalc(self):
        # Rebuild owed_by from owes and recompute balances for all users.
        for u in self.database["users"]:
            u.setdefault("owes", {})
            u.setdefault("owed_by", {})
        for u in self.database["users"]:
            owed_by = {}
            for other in self.database["users"]:
                if other is u:
                    continue
                amt = other.get("owes", {}).get(u["name"], 0.0)
                if amt:
                    owed_by[other["name"]] = amt
            u["owed_by"] = owed_by
            u["balance"] = float(sum(owed_by.values()) - sum(u.get("owes", {}).values()))

    def _user_copy(self, u):
        return {
            "name": u["name"],
            "owes": dict(u.get("owes", {})),
            "owed_by": dict(u.get("owed_by", {})),
            "balance": float(u.get("balance", 0.0)),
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
                for name in names:
                    u = self._find(name)
                    if u is not None:
                        users.append(self._user_copy(u))
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
            users = [self._user_copy(u) for u in self.database["users"]]
            users.sort(key=lambda x: x["name"])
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
            amount = data.get("amount")
            if lender_name is None or borrower_name is None or amount is None:
                return json.dumps({})
            lender = self._find(lender_name)
            borrower = self._find(borrower_name)
            if lender is None or borrower is None:
                return json.dumps({})
            amount = float(amount)
            if lender_name == borrower_name:
                return json.dumps({"users": [self._user_copy(lender)]})
            # Borrower owes lender amount
            borrower.setdefault("owes", {})
            borrower["owes"][lender_name] = borrower["owes"].get(lender_name, 0.0) + amount
            # Net opposing debts
            lender.setdefault("owes", {})
            opposing = lender["owes"].get(borrower_name, 0.0)
            if opposing:
                offset = min(opposing, borrower["owes"][lender_name])
                lender["owes"][borrower_name] -= offset
                borrower["owes"][lender_name] -= offset
                if lender["owes"][borrower_name] == 0:
                    del lender["owes"][borrower_name]
                if borrower["owes"][lender_name] == 0:
                    del borrower["owes"][lender_name]
            self._recalc()
            users = [self._user_copy(lender), self._user_copy(borrower)]
            users.sort(key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})
