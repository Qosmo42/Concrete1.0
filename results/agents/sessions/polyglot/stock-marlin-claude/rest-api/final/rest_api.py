import json


class RestAPI:
    def __init__(self, database=None):
        self.database = database if database is not None else {"users": []}
        if "users" not in self.database:
            self.database["users"] = []

    def _find(self, name):
        for u in self.database["users"]:
            if u["name"] == name:
                return u
        return None

    def _recalc(self, user):
        user["balance"] = float(sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values()))

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                names = json.loads(payload).get("users", [])
                users = [self._find(n) for n in names if self._find(n) is not None]
            else:
                users = list(self.database["users"])
            users = sorted(users, key=lambda u: u["name"])
            return json.dumps({"users": users})
        return json.dumps({})

    def post(self, url, payload=None):
        if url == "/add":
            name = json.loads(payload)["user"]
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(user)
        if url == "/iou":
            data = json.loads(payload)
            lender = self._find(data["lender"])
            borrower = self._find(data["borrower"])
            amount = float(data["amount"])
            # Net debt: positive means borrower owes lender
            net = borrower["owes"].get(lender["name"], 0.0) - lender["owes"].get(borrower["name"], 0.0)
            net += amount
            # Clear both directions
            lender["owes"].pop(borrower["name"], None)
            lender["owed_by"].pop(borrower["name"], None)
            borrower["owes"].pop(lender["name"], None)
            borrower["owed_by"].pop(lender["name"], None)
            if net > 0:
                borrower["owes"][lender["name"]] = float(net)
                lender["owed_by"][borrower["name"]] = float(net)
            elif net < 0:
                lender["owes"][borrower["name"]] = float(-net)
                borrower["owed_by"][lender["name"]] = float(-net)
            self._recalc(lender)
            self._recalc(borrower)
            users = sorted([lender, borrower], key=lambda u: u["name"])
            return json.dumps({"users": users})
        return json.dumps({})
