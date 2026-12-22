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
        user["balance"] = float(sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values()))

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                try:
                    data = json.loads(payload)
                except Exception:
                    data = {}
                names = data.get("users", [])
                users = []
                for name in names:
                    u = self._find(name)
                    if u is not None:
                        users.append(u)
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
            return json.dumps({"users": self.database["users"]})
        return json.dumps({})

    def post(self, url, payload=None):
        if not payload:
            return json.dumps({})
        data = json.loads(payload)
        if url == "/add":
            name = data.get("user")
            if self._find(name) is not None:
                return json.dumps(self._find(name))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(user)
        if url == "/iou":
            lender = self._find(data.get("lender"))
            borrower = self._find(data.get("borrower"))
            if lender is None or borrower is None:
                return json.dumps({"users": []})
            amount = float(data.get("amount", 0))
            # Net against opposite debt: lender owes borrower
            opposite = lender.get("owes", {}).get(borrower["name"], 0.0)
            if opposite > 0:
                if amount <= opposite:
                    remaining = opposite - amount
                    if remaining == 0:
                        del lender["owes"][borrower["name"]]
                        del borrower["owed_by"][lender["name"]]
                    else:
                        lender["owes"][borrower["name"]] = remaining
                        borrower["owed_by"][lender["name"]] = remaining
                    amount = 0.0
                else:
                    amount -= opposite
                    del lender["owes"][borrower["name"]]
                    del borrower["owed_by"][lender["name"]]
            if amount > 0:
                borrower.setdefault("owes", {})[lender["name"]] = borrower["owes"].get(lender["name"], 0.0) + amount
                lender.setdefault("owed_by", {})[borrower["name"]] = lender["owed_by"].get(borrower["name"], 0.0) + amount
            self._recalc(lender)
            self._recalc(borrower)
            users = sorted([lender, borrower], key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})
