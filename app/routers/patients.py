from fastapi import APIRouter, Depends, Query
from pydantic import PositiveInt

from app.dependencies import patient_service, record_service
from app.schemas import MedicalRecordOut, PatientIn, PatientOut

router = APIRouter(prefix="/patients", tags=["Пациенты"])


@router.get("", response_model=list[PatientOut])
async def list_patients(
    name: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service=Depends(patient_service),
):
    return await service.list(limit, offset, name=name)


@router.post("", response_model=PatientOut, status_code=201)
async def create_patient(data: PatientIn, service=Depends(patient_service)):
    return await service.create(data)


@router.get("/{id}", response_model=PatientOut)
async def get_patient(id: PositiveInt, service=Depends(patient_service)):
    return await service.get(id)


@router.put("/{id}", response_model=PatientOut)
async def update_patient(
    id: PositiveInt, data: PatientIn, service=Depends(patient_service)
):
    return await service.update(id, data)


@router.delete("/{id}", status_code=204)
async def delete_patient(id: PositiveInt, service=Depends(patient_service)):
    await service.delete(id)


@router.get("/{id}/history", response_model=list[MedicalRecordOut])
async def history(
    id: PositiveInt,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service=Depends(record_service),
):
    return await service.history(id, limit, offset)
