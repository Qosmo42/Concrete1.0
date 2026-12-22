import string

class PhoneNumber:
    def __init__(self, number):
        # letters check
        if any(c.isalpha() for c in number):
            raise ValueError("letters not permitted")
        # punctuation: allowed are space, -, ., (, ), +
        allowed = set(" -.()+\t")
        if any(not c.isdigit() and c not in allowed for c in number):
            raise ValueError("punctuations not permitted")
        digits = "".join(c for c in number if c.isdigit())
        if len(digits) < 10:
            raise ValueError("must not be fewer than 10 digits")
        if len(digits) > 11:
            raise ValueError("must not be greater than 11 digits")
        if len(digits) == 11:
            if not digits.startswith("1"):
                raise ValueError("11 digits must start with 1")
            digits = digits[1:]
        if digits[0] == "0":
            raise ValueError("area code cannot start with zero")
        if digits[0] == "1":
            raise ValueError("area code cannot start with one")
        if digits[3] == "0":
            raise ValueError("exchange code cannot start with zero")
        if digits[3] == "1":
            raise ValueError("exchange code cannot start with one")
        self.number = digits
        self.area_code = digits[:3]

    def pretty(self):
        return f"({self.area_code})-{self.number[3:6]}-{self.number[6:]}"
