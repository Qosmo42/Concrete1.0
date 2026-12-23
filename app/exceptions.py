class ClinicError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


class NotFound(ClinicError):
    def __init__(self):
        super().__init__(404, "Объект не найден")


class Conflict(ClinicError):
    def __init__(self, message="Конфликт данных или имеются связанные записи"):
        super().__init__(409, message)


class Unauthorized(ClinicError):
    def __init__(self):
        super().__init__(401, "Неверные учётные данные или токен")
