from asyncio import to_thread
from datetime import datetime
from io import BytesIO
from uuid import uuid4
from zoneinfo import ZoneInfo

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from app.exceptions import ClinicError, Conflict, NotFound

MAX_PDF_BYTES = 5 * 1024 * 1024


def now():
    return datetime.now(ZoneInfo("Europe/Moscow")).replace(tzinfo=None)


def in_shift(start, doctor):
    # Начало приёма и обе границы смены кратны 30 минутам.
    return doctor.work_start <= start.time() < doctor.work_end


class CrudService:
    def __init__(self, repo):
        self.repo = repo

    async def get(self, id):
        return await self.repo.get(id)

    async def list(self, limit, offset, **filters):
        return await self.repo.list(limit, offset, **filters)

    async def validate(self, data, item=None):
        pass

    async def create(self, data):
        await self.validate(data)
        return await self.repo.save(self.repo.model(**data.model_dump()))

    async def update(self, id, data):
        item = await self.repo.get(id, lock=True)
        await self.validate(data, item)
        for key, value in data.model_dump().items():
            setattr(item, key, value)
        return await self.repo.save(item)

    async def delete(self, id):
        await self.repo.delete(await self.repo.get(id, lock=True))


class PatientService(CrudService):
    def __init__(self, repo, records):
        super().__init__(repo)
        self.records = records

    async def validate(self, data, item=None):
        if data.birth_date > now().date():
            raise ClinicError(422, "Дата рождения в будущем")
        if item and await self.records.before_birth(item.id, data.birth_date):
            raise Conflict("У пациента есть медзаписи раньше новой даты рождения")


class DoctorService(CrudService):
    def __init__(self, repo, appointments):
        super().__init__(repo)
        self.appointments = appointments

    async def validate(self, data, item=None):
        if item:
            visits = await self.appointments.future(item.id, now())
            if any(not in_shift(v.starts_at, data) for v in visits):
                raise Conflict("За пределами новой смены остались приёмы")


class AppointmentService(CrudService):
    def __init__(self, repo, doctors, patients):
        super().__init__(repo)
        self.doctors = doctors
        self.patients = patients

    async def validate(self, data, item=None):
        doctor = await self.doctors.get(data.doctor_id, lock=True)
        await self.patients.get(data.patient_id, lock=True)
        start = data.starts_at
        if (
            start <= now()
            or start.minute % 30
            or start.second
            or start.microsecond
            or not in_shift(start, doctor)
        ):
            raise ClinicError(422, "Выберите будущий получасовой слот в пределах смены")
        exclude = item.id if item else None
        if await self.repo.occupied(start, exclude, doctor_id=doctor.id):
            raise Conflict("Врач занят в это время")
        if await self.repo.occupied(start, exclude, patient_id=data.patient_id):
            raise Conflict("У пациента уже есть приём в это время")


class RecordService(CrudService):
    def __init__(self, repo, patients, storage):
        super().__init__(repo)
        self.patients = patients
        self.storage = storage

    async def validate(self, data, item=None):
        patient = await self.patients.get(data.patient_id, lock=True)
        if item and item.patient_id != data.patient_id:
            raise Conflict("Нельзя перенести медзапись другому пациенту")
        if not patient.birth_date <= data.recorded_on <= now().date():
            raise ClinicError(
                422,
                "Дата записи должна быть от дня рождения пациента до сегодняшнего дня",
            )

    async def history(self, patient_id, limit, offset):
        await self.patients.get(patient_id)
        return await self.list(limit, offset, patient_id=patient_id)

    async def upload(self, id, file):
        body = await file.read(MAX_PDF_BYTES + 1)
        if len(body) > MAX_PDF_BYTES:
            raise ClinicError(413, "Файл больше 5 МиБ")
        if file.content_type != "application/pdf" or not await to_thread(
            valid_pdf, body
        ):
            raise ClinicError(422, "Нужен корректный PDF")
        item = await self.repo.get(id, lock=True)
        old = item.pdf_key
        item.pdf_key = f"results/{uuid4().hex}.pdf"
        await self.storage.upload(item.pdf_key, body)
        saved = await self.repo.save(item)
        if old:
            await self.storage.delete(old)
        return saved

    async def download(self, id):
        record = await self.get(id)
        if not record.pdf_key:
            raise NotFound()
        return await self.storage.download(record.pdf_key)

    async def delete(self, id):
        item = await self.repo.get(id, lock=True)
        if item.pdf_key:
            await self.storage.delete(item.pdf_key)
        await self.repo.delete(item)


def valid_pdf(body):
    if not body.startswith(b"%PDF-"):
        return False
    try:
        reader = PdfReader(BytesIO(body), strict=True)
        return not reader.is_encrypted and len(reader.pages) > 0
    except (PyPdfError, ValueError, IndexError, KeyError, TypeError, RecursionError):
        return False
