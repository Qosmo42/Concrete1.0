import json


class RestAPI:
    def __init__(self, database=None):
        self.database = database if database is not None else {"users": []}
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    def _find(self, name):
        for u in self.database["users"]:
            if u["name"] == name:
                return u
        return None

    def _recalc(self, user):
        # Remove zero entries
        user["owes"] = {k: v for k, v in user.get("owes", {}).items() if v != 0}
        user["owed_by"] = {k: v for k, v in user.get("owed_by", {}).items() if v != 0}
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))

    def _serialize(self, user):
        # Return a copy in canonical key order
        return {
            "name": user["name"],
            "owes": dict(user.get("owes", {})),
            "owed_by": dict(user.get("owed_by", {})),
            "balance": float(user.get("balance", 0.0)),
        }

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                data = json.loads(payload)
                names = data.get("users", [])
                users = []
                for name in names:
                    u = self._find(name)
                    if u is not None:
                        users.append(self._serialize(u))
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
            else:
                users = [self._serialize(u) for u in self.database["users"]]
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
        return json.dumps({})

    def post(self, url, payload=None):
        if not payload:
            return json.dumps({})
        data = json.loads(payload)
        if url == "/add":
            name = data.get("user")
            existing = self._find(name)
            if existing is not None:
                return json.dumps(self._serialize(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._serialize(user))
        elif url == "/iou":
            lender = self._find(data.get("lender"))
            borrower = self._find(data.get("borrower"))
            amount = float(data.get("amount", 0))
            if lender is None or borrower is None:
                return json.dumps({})
            # borrower owes lender amount
            borrower.setdefault("owes", {})
            lender.setdefault("owed_by", {})
            borrower["owes"][lender["name"]] = borrower["owes"].get(lender["name"], 0.0) + amount
            lender["owed_by"][borrower["name"]] = lender["owed_by"].get(borrower["name"], 0.0) + amount

            # Net opposite debts between the pair
            # lender owes borrower ? and borrower owed_by lender ?
            # After addition, check both directions
            # Direction A: lender owes borrower (lender.owes[borrower])
            # Direction B: borrower owes lender (borrower.owes[lender]) which is lender.owed_by[borrower]
            a = lender.get("owes", {}).get(borrower["name"], 0.0)
            b = borrower.get("owes", {}).get(lender["name"], 0.0)
            if a and b:
                cancel = min(a, b)
                lender["owes"][borrower["name"]] = a - cancel
                borrower["owes"][lender["name"]] = b - cancel
                # Keep mirrored owed_by in sync
                lender["owed_by"][borrower["name"]] = borrower["owes"][lender["name"]]
                borrower["owed_by"][lender["name"]] = lender["owes"][borrower["name"]]

            self._recalc(lender)
            self._recalc(borrower)
            users = sorted([self._serialize(lender), self._serialize(borrower)], key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})
