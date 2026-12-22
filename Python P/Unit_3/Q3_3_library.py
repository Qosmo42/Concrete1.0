# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 3
# Question: 3.3 - OOP Library Management Capstone
from datetime import date, datetime, timedelta


class LibraryError(Exception):
    pass


class Book:
    def __init__(self, isbn, title, author):
        if not Book.is_valid_isbn(isbn):
            raise LibraryError("ISBN must be 10 or 13 digits.")
        self.isbn, self.title, self.author = isbn, title, author
        self.available = True

    @staticmethod
    def is_valid_isbn(isbn):
        return isbn.isdigit() and len(isbn) in (10, 13)

    def __str__(self):
        status = "Available" if self.available else "Issued"
        return f"{self.isbn} | {self.title} by {self.author} [{status}]"


class Member:
    MAX_BOOKS = 3

    def __init__(self, member_id, name):
        self.member_id, self.name = member_id, name
        self.borrowed = {}        # isbn -> issue date
        self.fine = 0

    def __str__(self):
        return f"{self.member_id} | {self.name} | Books: {list(self.borrowed)} | Fine: Rs.{self.fine}"


class Library:
    loan_days = 14
    FINE_PER_DAY = 5

    def __init__(self):
        self.catalog, self.members, self.log = {}, {}, []

    @classmethod
    def set_loan_days(cls, days):
        cls.loan_days = days

    def _log(self, msg):
        self.log.append(f"{datetime.now():%d-%m-%Y %H:%M:%S} | {msg}")

    def add_book(self, book):
        self.catalog[book.isbn] = book

    def add_member(self, member):
        self.members[member.member_id] = member

    def search(self, keyword):
        k = keyword.lower()
        return [b for b in self.catalog.values() if k in b.title.lower() or k in b.author.lower()]

    def _find(self, isbn, member_id):
        if isbn not in self.catalog:
            raise LibraryError("Book not found in catalog.")
        if member_id not in self.members:
            raise LibraryError("Member not found.")
        return self.catalog[isbn], self.members[member_id]

    def issue(self, isbn, member_id):
        book, m = self._find(isbn, member_id)
        if not book.available:
            raise LibraryError(f"'{book.title}' is currently unavailable.")
        if m.fine > 0:
            raise LibraryError(f"Clear pending fine of Rs.{m.fine} first.")
        if len(m.borrowed) >= Member.MAX_BOOKS:
            raise LibraryError(f"Borrowing limit ({Member.MAX_BOOKS}) reached.")
        book.available = False
        m.borrowed[isbn] = date.today()
        self._log(f"ISSUED '{book.title}' to {m.name}")
        return f"Issued '{book.title}'. Due in {Library.loan_days} days."

    def return_book(self, isbn, member_id, days_kept):
        book, m = self._find(isbn, member_id)
        if isbn not in m.borrowed:
            raise LibraryError("This member has not borrowed that book.")
        return_date = m.borrowed.pop(isbn) + timedelta(days=days_kept)
        late = max(0, days_kept - Library.loan_days)
        fine = late * Library.FINE_PER_DAY
        m.fine += fine
        book.available = True
        self._log(f"RETURNED '{book.title}' by {m.name} (late {late} days, fine Rs.{fine})")
        return f"Returned on {return_date:%d-%m-%Y}. Late days: {late}, Fine: Rs.{fine}"

    def pay_fine(self, member_id):
        if member_id not in self.members:
            raise LibraryError("Member not found.")
        m = self.members[member_id]
        paid, m.fine = m.fine, 0
        self._log(f"FINE PAID Rs.{paid} by {m.name}")
        return f"Fine of Rs.{paid} paid."


lib = Library()
for isbn, t, a in [("9780131103627", "The C Programming Language", "Kernighan"),
                   ("9780596007126", "Head First Design Patterns", "Freeman"),
                   ("1449355730", "Learning Python", "Mark Lutz"),
                   ("9781491957660", "Fluent Python", "Luciano Ramalho"),
                   ("0132350882", "Clean Code", "Robert Martin")]:
    lib.add_book(Book(isbn, t, a))
lib.add_member(Member("M1", "Asha"))
lib.add_member(Member("M2", "Ravi"))

while True:
    print("\n1.Search 2.Issue 3.Return 4.Member info 5.Pay fine 6.Transaction log 7.Exit")
    ch = input("Choice: ").strip()
    try:
        if ch == "1":
            res = lib.search(input("Title/Author keyword: "))
            print(*res, sep="\n") if res else print("No matching books.")
        elif ch == "2":
            print(lib.issue(input("ISBN: ").strip(), input("Member ID: ").strip()))
        elif ch == "3":
            isbn, mid = input("ISBN: ").strip(), input("Member ID: ").strip()
            print(lib.return_book(isbn, mid, int(input("Days book was kept: "))))
        elif ch == "4":
            mid = input("Member ID: ").strip()
            print(lib.members[mid] if mid in lib.members else "Member not found.")
        elif ch == "5":
            print(lib.pay_fine(input("Member ID: ").strip()))
        elif ch == "6":
            print(*lib.log, sep="\n") if lib.log else print("No transactions yet.")
        elif ch == "7":
            print("Goodbye!")
            break
        else:
            print("Invalid choice.")
    except LibraryError as e:
        print("Error:", e)
    except ValueError:
        print("Error: please enter a valid number.")
