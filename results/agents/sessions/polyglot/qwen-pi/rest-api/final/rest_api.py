import json


class RestAPI:
    def __init__(self, database=None):
        self.database = database if database is not None else {"users": []}

    def _find_user(self, name):
        for user in self.database["users"]:
            if user["name"] == name:
                return user
        return None

    def _recalc_balance(self, user):
        total_owed_by = sum(user["owed_by"].values())
        total_owed = sum(user["owes"].values())
        user["balance"] = round(total_owed_by - total_owed, 2)

    def _update_iou(self, lender, borrower, amount):
        """Update the IOU between lender and borrower.
        
        A positive amount means lender lends to borrower (borrower owes lender).
        A negative amount means borrower lends to lender (lender owes borrower).
        """
        if amount > 0:
            # Lender lends to borrower: borrower now owes lender
            # Check if lender already owes borrower anything (from lender's perspective)
            lender_owes_borrower = lender["owes"].get(borrower["name"], 0)
            
            if lender_owes_borrower > 0:
                # Lender already owes borrower; reduce that debt
                if lender_owes_borrower >= amount:
                    # Debt is fully or overpaid
                    lender["owes"][borrower["name"]] = round(lender_owes_borrower - amount, 2)
                    if lender["owes"][borrower["name"]] == 0:
                        del lender["owes"][borrower["name"]]
                    # Update borrower's owed_by (mirror of lender's owes)
                    if borrower["owed_by"].get(lender["name"], 0) > 0:
                        borrower["owed_by"][lender["name"]] = round(
                            borrower["owed_by"][lender["name"]] - amount, 2
                        )
                        if borrower["owed_by"][lender["name"]] == 0:
                            del borrower["owed_by"][lender["name"]]
                else:
                    # Debt is partially paid
                    amount -= lender_owes_borrower
                    del lender["owes"][borrower["name"]]
                    # Update borrower's owed_by (remove the old debt)
                    if borrower["owed_by"].get(lender["name"], 0) > 0:
                        borrower["owed_by"][lender["name"]] = round(
                            borrower["owed_by"][lender["name"]] - lender_owes_borrower, 2
                        )
                        if borrower["owed_by"][lender["name"]] == 0:
                            del borrower["owed_by"][lender["name"]]
                    # Add new debt: borrower owes lender
                    borrower["owes"][lender["name"]] = round(
                        borrower["owes"].get(lender["name"], 0) + amount, 2
                    )
                    lender["owed_by"][borrower["name"]] = round(
                        lender["owed_by"].get(borrower["name"], 0) + amount, 2
                    )
            else:
                # Lender doesn't owe borrower; add new debt
                borrower["owes"][lender["name"]] = round(
                    borrower["owes"].get(lender["name"], 0) + amount, 2
                )
                lender["owed_by"][borrower["name"]] = round(
                    lender["owed_by"].get(borrower["name"], 0) + amount, 2
                )
        else:
            # amount is negative: borrower lends to lender
            amount = abs(amount)
            borrower_owes_lender = borrower["owes"].get(lender["name"], 0)
            
            if borrower_owes_lender > 0:
                # Borrower already owes lender; reduce that debt
                if borrower_owes_lender >= amount:
                    borrower["owes"][lender["name"]] = round(borrower_owes_lender - amount, 2)
                    if borrower["owes"][lender["name"]] == 0:
                        del borrower["owes"][lender["name"]]
                    # Update lender's owed_by (mirror of borrower's owes)
                    if lender["owed_by"].get(borrower["name"], 0) > 0:
                        lender["owed_by"][borrower["name"]] = round(
                            lender["owed_by"][borrower["name"]] - amount, 2
                        )
                        if lender["owed_by"][borrower["name"]] == 0:
                            del lender["owed_by"][borrower["name"]]
                else:
                    amount -= borrower_owes_lender
                    del borrower["owes"][lender["name"]]
                    # Update lender's owed_by (remove the old debt)
                    if lender["owed_by"].get(borrower["name"], 0) > 0:
                        lender["owed_by"][borrower["name"]] = round(
                            lender["owed_by"][borrower["name"]] - borrower_owes_lender, 2
                        )
                        if lender["owed_by"][borrower["name"]] == 0:
                            del lender["owed_by"][borrower["name"]]
                    # Add new debt: lender owes borrower
                    lender["owes"][borrower["name"]] = round(
                        lender["owes"].get(borrower["name"], 0) + amount, 2
                    )
                    borrower["owed_by"][lender["name"]] = round(
                        borrower["owed_by"].get(lender["name"], 0) + amount, 2
                    )
            else:
                # Borrower doesn't owe lender; add new debt
                lender["owes"][borrower["name"]] = round(
                    lender["owes"].get(borrower["name"], 0) + amount, 2
                )
                borrower["owed_by"][lender["name"]] = round(
                    borrower["owed_by"].get(lender["name"], 0) + amount, 2
                )

    def _user_object(self, user):
        return {
            "name": user["name"],
            "owes": dict(user["owes"]),
            "owed_by": dict(user["owed_by"]),
            "balance": user["balance"],
        }

    def get(self, url, payload=None):
        if url == "/users":
            if payload:
                data = json.loads(payload)
                names = data.get("users", [])
                users = [self._find_user(n) for n in names]
                users = [u for u in users if u is not None]
                users = sorted(users, key=lambda u: u["name"])
                return json.dumps({"users": [self._user_object(u) for u in users]})
            else:
                users = sorted(self.database["users"], key=lambda u: u["name"])
                return json.dumps({"users": [self._user_object(u) for u in users]})
        return json.dumps({"error": "not found"})

    def post(self, url, payload=None):
        data = json.loads(payload) if payload else {}

        if url == "/add":
            name = data.get("user")
            if not name:
                return json.dumps({"error": "user name required"})
            existing = self._find_user(name)
            if existing:
                return json.dumps(self._user_object(existing))
            user = {"name": name, "owes": {}, "owed_by": {}, "balance": 0.0}
            self.database["users"].append(user)
            return json.dumps(self._user_object(user))

        elif url == "/iou":
            lender_name = data.get("lender")
            borrower_name = data.get("borrower")
            amount = float(data.get("amount", 0))

            lender = self._find_user(lender_name)
            borrower = self._find_user(borrower_name)

            if not lender or not borrower:
                return json.dumps({"error": "user not found"})

            self._update_iou(lender, borrower, amount)
            self._recalc_balance(lender)
            self._recalc_balance(borrower)

            users = sorted([lender, borrower], key=lambda u: u["name"])
            return json.dumps({"users": [self._user_object(u) for u in users]})

        return json.dumps({"error": "not found"})