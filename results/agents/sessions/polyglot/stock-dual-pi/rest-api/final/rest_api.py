import copy
import json


class RestAPI:
    def __init__(self, database=None):
        if database is None:
            database = {"users": []}
        self.database = copy.deepcopy(database)
        if "users" not in self.database or self.database["users"] is None:
            self.database["users"] = []

    def _find(self, name):
        for u in self.database["users"]:
            if u["name"] == name:
                return u
        return None

    def _recalc(self, user):
        user.setdefault("owes", {})
        user.setdefault("owed_by", {})
        user["balance"] = float(sum(user["owed_by"].values()) - sum(user["owes"].values()))

    def _user_copy(self, user):
        # Return in canonical key order, deep copy
        self._recalc(user)
        return {
            "name": user["name"],
            "owes": dict(user["owes"]),
            "owed_by": dict(user["owed_by"]),
            "balance": float(user["balance"]),
        }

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
                        users.append(self._user_copy(u))
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
            else:
                users = [self._user_copy(u) for u in self.database["users"]]
                users.sort(key=lambda x: x["name"])
                return json.dumps({"users": users})
        return json.dumps({"error": "not found"})

    def post(self, url, payload=None):
        if not payload:
            return json.dumps({"error": "no payload"})
        try:
            data = json.loads(payload)
        except Exception:
            return json.dumps({"error": "invalid json"})

        if url == "/add":
            name = data.get("user")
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
            if lender is None or borrower is None:
                return json.dumps({"error": "user not found"})
            if lender_name == borrower_name:
                return json.dumps({"users": [self._user_copy(lender)]})
            lender.setdefault("owes", {})
            lender.setdefault("owed_by", {})
            borrower.setdefault("owes", {})
            borrower.setdefault("owed_by", {})

            # borrower owes lender
            borrower["owes"][lender_name] = borrower["owes"].get(lender_name, 0.0) + amount
            lender["owed_by"][borrower_name] = lender["owed_by"].get(borrower_name, 0.0) + amount

            # Net opposite debts between the pair
            # lender owes borrower vs lender owed_by borrower
            if borrower_name in lender["owes"] and borrower_name in lender["owed_by"]:
                offset = min(lender["owes"][borrower_name], lender["owed_by"][borrower_name])
                lender["owes"][borrower_name] -= offset
                lender["owed_by"][borrower_name] -= offset
                if lender["owes"][borrower_name] == 0:
                    del lender["owes"][borrower_name]
                if lender["owed_by"][borrower_name] == 0:
                    del lender["owed_by"][borrower_name]
            if lender_name in borrower["owed_by"] and lender_name in borrower["owes"]:
                offset = min(borrower["owed_by"][lender_name], borrower["owes"][lender_name])
                borrower["owed_by"][lender_name] -= offset
                borrower["owes"][lender_name] -= offset
                if borrower["owed_by"][lender_name] == 0:
                    del borrower["owed_by"][lender_name]
                if borrower["owes"][lender_name] == 0:
                    del borrower["owes"][lender_name]

            users = [self._user_copy(lender), self._user_copy(borrower)]
            users.sort(key=lambda x: x["name"])
            return json.dumps({"users": users})

        return json.dumps({"error": "not found"})
