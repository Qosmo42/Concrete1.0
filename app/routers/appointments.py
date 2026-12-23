from fastapi import APIRouter, Depends, Query
from pydantic import PositiveInt

from app.dependencies import appointment_service
from app.schemas import AppointmentIn, AppointmentOut

router = APIRouter(prefix="/appointments", tags=["Приёмы"])


@router.get("", response_model=list[AppointmentOut])
async def list_appointments(
    doctor_id: PositiveInt | None = None,
    patient_id: PositiveInt | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service=Depends(appointment_service),
):
    return await service.list(limit, offset, doctor_id=doctor_id, patient_id=patient_id)


@router.post("", response_model=AppointmentOut, status_code=201)
async def create_appointment(data: AppointmentIn, service=Depends(appointment_service)):
    return await service.create(data)


@router.get("/{id}", response_model=AppointmentOut)
async def get_appointment(id: PositiveInt, service=Depends(appointment_service)):
    return await service.get(id)


@router.put("/{id}", response_model=AppointmentOut)
async def update_appointment(
    id: PositiveInt, data: AppointmentIn, service=Depends(appointment_service)
):
    return await service.update(id, data)


@router.delete("/{id}", status_code=204)
async def delete_appointment(id: PositiveInt, service=Depends(appointment_service)):
    await service.delete(id)
