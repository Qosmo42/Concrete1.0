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
        user["balance"] = float(sum(user.get("owed_by", {}).values()) - sum(user.get("owes", {}).values()))

    def _set_pair(self, debtor, creditor, amount):
        # debtor owes creditor amount (0 removes)
        if amount == 0:
            debtor.get("owes", {}).pop(creditor["name"], None)
            creditor.get("owed_by", {}).pop(debtor["name"], None)
        else:
            debtor.setdefault("owes", {})[creditor["name"]] = float(amount)
            creditor.setdefault("owed_by", {})[debtor["name"]] = float(amount)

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
                        users.append(copy.deepcopy(u))
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
            else:
                return json.dumps({"users": copy.deepcopy(self.database["users"])})
        return json.dumps({})

    def post(self, url, payload=None):
        if not payload:
            return json.dumps({})
        data = json.loads(payload)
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
            # Existing debts between them
            lender_owes_borrower = lender.get("owes", {}).get(borrower["name"], 0.0)
            borrower_owes_lender = borrower.get("owes", {}).get(lender["name"], 0.0)
            # New loan: borrower owes lender more
            borrower_owes_lender = borrower_owes_lender + amount
            # Net opposite debts
            cancel = min(lender_owes_borrower, borrower_owes_lender)
            lender_owes_borrower -= cancel
            borrower_owes_lender -= cancel
            self._set_pair(lender, borrower, lender_owes_borrower)
            self._set_pair(borrower, lender, borrower_owes_lender)
            self._recalc(lender)
            self._recalc(borrower)
            users = sorted([copy.deepcopy(lender), copy.deepcopy(borrower)], key=lambda x: x["name"])
            return json.dumps({"users": users})
        return json.dumps({})
