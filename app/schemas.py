from datetime import date, time
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    NaiveDatetime,
    PositiveInt,
    StringConstraints,
    field_validator,
    model_validator,
)

Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)
]
Description = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
]


class Data(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)


class Credentials(Data):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value):
        if len(value.encode()) > 72:
            raise ValueError("Пароль длиннее 72 байт")
        return value


class UserOut(Data):
    id: int
    email: EmailStr


class Refresh(Data):
    refresh_token: str


class Tokens(Refresh):
    access_token: str
    token_type: str = "bearer"


class DoctorIn(Data):
    name: Name
    specialty: Name
    work_start: time = time(9)
    work_end: time = time(18)

    @model_validator(mode="after")
    def check_hours(self):
        for t in (self.work_start, self.work_end):
            if t.tzinfo or t.minute % 30 or t.second or t.microsecond:
                raise ValueError("Укажите местное время с шагом в 30 минут")
        if self.work_start >= self.work_end:
            raise ValueError("Проверьте границы смены")
        return self


class DoctorOut(DoctorIn):
    id: int


class PatientIn(Data):
    name: Name
    birth_date: date
    phone: str = Field(pattern=r"^\+?[0-9]{7,15}$")


class PatientOut(PatientIn):
    id: int


class AppointmentIn(Data):
    doctor_id: PositiveInt
    patient_id: PositiveInt
    starts_at: NaiveDatetime = Field(
        description="Время клиники (Москва), без смещения UTC"
    )


class AppointmentOut(AppointmentIn):
    id: int


class MedicalRecordIn(Data):
    patient_id: PositiveInt
    recorded_on: date
    diagnosis: Description
    treatment: Description


class MedicalRecordOut(MedicalRecordIn):
    id: int
    pdf_key: str | None


class Drug(Data):
    name: str
    generic_name: str | None
    manufacturer: str | None
