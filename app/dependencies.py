from fastapi import Depends
from fastapi.security import HTTPBearer

from app.adapters.drugs import OpenFDA
from app.adapters.storage import Storage
from app.database import get_session
from app.exceptions import Unauthorized
from app.repositories.base import Appointments, Doctors, Patients, Records, Users
from app.services.auth import AuthService
from app.services.clinic import (
    AppointmentService,
    DoctorService,
    PatientService,
    RecordService,
)
from app.services.drugs import DrugService


def auth_service(session=Depends(get_session)):
    return AuthService(Users(session))


bearer = HTTPBearer(auto_error=False)


async def current_user(credentials=Depends(bearer), service=Depends(auth_service)):
    if not credentials:
        raise Unauthorized()
    return await service.verify(credentials.credentials, "access")


def doctor_service(session=Depends(get_session)):
    return DoctorService(Doctors(session), Appointments(session))


def patient_service(session=Depends(get_session)):
    return PatientService(Patients(session), Records(session))


def appointment_service(session=Depends(get_session)):
    return AppointmentService(
        Appointments(session), Doctors(session), Patients(session)
    )


def record_service(session=Depends(get_session), storage=Depends(Storage)):
    return RecordService(Records(session), Patients(session), storage)


def drug_service(adapter=Depends(OpenFDA)):
    return DrugService(adapter)
