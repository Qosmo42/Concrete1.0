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

    def _recalc(self, user):
        user.setdefault("owes", {})
        user.setdefault("owed_by", {})
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))

    def _clean(self, user):
        user["owes"] = {k: v for k, v in user.get("owes", {}).items() if v != 0}
        user["owed_by"] = {k: v for k, v in user.get("owed_by", {}).items() if v != 0}

    def _serialize(self, user):
        # Return a copy with recalculated balance
        u = {
            "name": user["name"],
            "owes": dict(user.get("owes", {})),
            "owed_by": dict(user.get("owed_by", {})),
            "balance": float(sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values())),
        }
        return u

    def get(self, url, payload=None):
        if url == "/users":
            if payload is None:
                users = [self._serialize(u) for u in self.database["users"]]
            else:
                data = json.loads(payload) if isinstance(payload, str) else payload
                names = data.get("users", [])
                users = []
                for name in names:
                    u = self._find(name)
                    if u is not None:
                        users.append(self._serialize(u))
                users.sort(key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})

    def post(self, url, payload=None):
        data = json.loads(payload) if isinstance(payload, str) else (payload or {})
        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._serialize(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._serialize(user))
        if url == "/iou":
            lender = self._find(data.get("lender"))
            borrower = self._find(data.get("borrower"))
            amount = float(data.get("amount", 0))
            if lender is None or borrower is None:
                return json.dumps({"users": []})
            lender.setdefault("owes", {})
            lender.setdefault("owed_by", {})
            borrower.setdefault("owes", {})
            borrower.setdefault("owed_by", {})
            # borrower owes lender
            borrower["owes"][lender["name"]] = borrower["owes"].get(lender["name"], 0.0) + amount
            lender["owed_by"][borrower["name"]] = lender["owed_by"].get(borrower["name"], 0.0) + amount
            # Net opposite debts
            a = lender["owes"].get(borrower["name"], 0.0)
            b = borrower["owes"].get(lender["name"], 0.0)
            if a and b:
                m = min(a, b)
                lender["owes"][borrower["name"]] = a - m
                borrower["owes"][lender["name"]] = b - m
                # Keep owed_by in sync: lender.owed_by[borrower] corresponds to borrower.owes[lender]
                # borrower.owed_by[lender] corresponds to lender.owes[borrower]
                # After netting, set them accordingly
                lender["owed_by"][borrower["name"]] = borrower["owes"][lender["name"]]
                borrower["owed_by"][lender["name"]] = lender["owes"][borrower["name"]]
            self._clean(lender)
            self._clean(borrower)
            self._recalc(lender)
            self._recalc(borrower)
            users = sorted([self._serialize(lender), self._serialize(borrower)], key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})
