class PhoneNumber:
    def __init__(self, number):
        if any(char.isalpha() for char in number):
            raise ValueError("letters not permitted")

        digits = ""
        parens = 0
        for char in number:
            if char.isdigit():
                digits += char
            elif char == "(":
                parens += 1
            elif char == ")":
                parens -= 1
            elif char in "-+. \t":
                continue
            else:
                raise ValueError("punctuations not permitted")
        if parens != 0:
            raise ValueError("punctuations not permitted")

        if len(digits) < 10:
            raise ValueError("must not be fewer than 10 digits")
        if len(digits) > 11:
            raise ValueError("must not be greater than 11 digits")
        if len(digits) == 11 and digits[0] != "1":
            raise ValueError("11 digits must start with 1")

        if len(digits) == 11:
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

    @property
    def area_code(self):
        return self.number[:3]

    def pretty(self):
        return f"({self.area_code})-{self.number[3:6]}-{self.number[6:]}"