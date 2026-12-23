from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.exceptions import Conflict, NotFound
from app.models import Appointment, Doctor, MedicalRecord, Patient, User


class Repository:
    def __init__(self, session):
        self.session = session

    async def get(self, id, lock=False):
        item = await self.session.get(self.model, id, with_for_update=lock)
        if item is None:
            raise NotFound()
        return item

    async def list(self, limit, offset, **filters):
        filters = {key: value for key, value in filters.items() if value is not None}
        query = select(self.model).filter_by(**filters)
        query = query.order_by(*self.order_by()).offset(offset).limit(limit)
        return (await self.session.scalars(query)).all()

    def order_by(self):
        return (self.model.id.desc(),)

    async def save(self, item):
        self.session.add(item)
        await self.commit()
        return item

    async def delete(self, item):
        await self.session.delete(item)
        await self.commit()

    async def commit(self):
        try:
            await self.session.commit()
        except IntegrityError as exc:
            await self.session.rollback()
            raise Conflict() from exc


class Users(Repository):
    model = User

    async def by_email(self, email):
        return await self.session.scalar(select(User).where(User.email == email))

    async def by_id(self, id, lock=False):
        return await self.session.get(User, id, with_for_update=lock)


class Doctors(Repository):
    model = Doctor


class Patients(Repository):
    model = Patient


class Appointments(Repository):
    model = Appointment

    async def occupied(self, starts_at, exclude=None, **filters):
        query = select(Appointment.id).filter_by(starts_at=starts_at, **filters)
        if exclude is not None:
            query = query.where(Appointment.id != exclude)
        return await self.session.scalar(query) is not None

    async def future(self, doctor_id, now):
        return await self.session.scalars(
            select(Appointment).where(
                Appointment.doctor_id == doctor_id, Appointment.starts_at >= now
            )
        )


class Records(Repository):
    model = MedicalRecord

    def order_by(self):
        return MedicalRecord.recorded_on.desc(), MedicalRecord.id.desc()

    async def before_birth(self, patient_id, birth_date):
        query = select(MedicalRecord.id).where(
            MedicalRecord.patient_id == patient_id,
            MedicalRecord.recorded_on < birth_date,
        )
        return await self.session.scalar(query) is not None
