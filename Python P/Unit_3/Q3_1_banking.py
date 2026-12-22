# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 3
# Question: 3.1 - Multi-Account Banking Application
from datetime import datetime


class BankAccount:
    total_accounts = 0          # class variables
    interest_rate = 4.0         # percent

    def __init__(self, acc_no, holder, opening_balance=0.0):
        if not BankAccount.validate_account_number(acc_no):
            raise ValueError("Account number must be exactly 8 digits.")
        if opening_balance < 0:
            raise ValueError("Opening balance cannot be negative.")
        self._account_number = acc_no          # protected
        self.holder = holder
        self.__balance = opening_balance       # private
        self.history = []
        BankAccount.total_accounts += 1
        self._log("OPEN", opening_balance)

    # ---------- helpers ----------
    def _log(self, kind, amount):
        t = datetime.now().strftime("%d-%m-%Y %H:%M:%S")
        self.history.append(f"{t} | {kind:<12} | {amount:>10.2f} | Balance: {self.__balance:.2f}")

    @property
    def account_number(self):
        return self._account_number

    @property
    def balance(self):
        return self.__balance

    # ---------- operations ----------
    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("Deposit amount must be positive.")
        self.__balance += amount
        self._log("DEPOSIT", amount)

    def withdraw(self, amount):
        if amount <= 0:
            raise ValueError("Withdrawal amount must be positive.")
        if amount > self.__balance:             # overdraft protection
            raise ValueError(f"Insufficient funds! Available balance: {self.__balance:.2f}")
        self.__balance -= amount
        self._log("WITHDRAW", amount)

    def transfer(self, other, amount):
        if other is self:
            raise ValueError("Cannot transfer to the same account.")
        if amount <= 0:
            raise ValueError("Transfer amount must be positive.")
        if amount > self.__balance:
            raise ValueError(f"Insufficient funds! Available balance: {self.__balance:.2f}")
        self.__balance -= amount
        other.__balance += amount               # same class -> allowed
        self._log("TRANSFER OUT", amount)
        other._log("TRANSFER IN", amount)

    def __str__(self):
        return (f"A/C {self._account_number} | {self.holder} | Balance: {self.__balance:.2f} "
                f"| Interest: {BankAccount.interest_rate}%")

    @classmethod
    def update_interest_rate(cls, rate):
        if rate < 0:
            raise ValueError("Interest rate cannot be negative.")
        cls.interest_rate = rate

    @staticmethod
    def validate_account_number(acc_no):
        return isinstance(acc_no, str) and acc_no.isdigit() and len(acc_no) == 8


accounts = {}


def get_account(prompt="Account number: "):
    acc = accounts.get(input(prompt).strip())
    if acc is None:
        raise ValueError("Account not found.")
    return acc


while True:
    print("\n1.Create  2.Deposit  3.Withdraw  4.Transfer  5.History  6.Show all  7.Set interest rate  8.Exit")
    ch = input("Choice: ").strip()
    try:
        if ch == "1":
            no = input("New 8-digit account number: ").strip()
            if no in accounts:
                raise ValueError("Account already exists.")
            accounts[no] = BankAccount(no, input("Holder name: "), float(input("Opening balance: ")))
            print("Account created.")
        elif ch == "2":
            get_account().deposit(float(input("Amount: ")))
            print("Deposit successful.")
        elif ch == "3":
            get_account().withdraw(float(input("Amount: ")))
            print("Withdrawal successful.")
        elif ch == "4":
            src = get_account("From account: ")
            dst = get_account("To account: ")
            src.transfer(dst, float(input("Amount: ")))
            print("Transfer successful.")
        elif ch == "5":
            print(*get_account().history, sep="\n")
        elif ch == "6":
            print(*accounts.values(), sep="\n") if accounts else print("No accounts yet.")
            print("Total accounts:", BankAccount.total_accounts)
        elif ch == "7":
            BankAccount.update_interest_rate(float(input("New interest rate (%): ")))
            print("Interest rate updated to", BankAccount.interest_rate)
        elif ch == "8":
            print("Goodbye!")
            break
        else:
            print("Invalid choice.")
    except ValueError as e:
        print("Error:", e)
