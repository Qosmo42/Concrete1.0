from fastapi import APIRouter, Depends, Query
from pydantic import PositiveInt

from app.dependencies import doctor_service
from app.schemas import DoctorIn, DoctorOut

router = APIRouter(prefix="/doctors", tags=["Врачи"])


@router.get("", response_model=list[DoctorOut])
async def list_doctors(
    specialty: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service=Depends(doctor_service),
):
    return await service.list(limit, offset, specialty=specialty)


@router.post("", response_model=DoctorOut, status_code=201)
async def create_doctor(data: DoctorIn, service=Depends(doctor_service)):
    return await service.create(data)


@router.get("/{id}", response_model=DoctorOut)
async def get_doctor(id: PositiveInt, service=Depends(doctor_service)):
    return await service.get(id)


@router.put("/{id}", response_model=DoctorOut)
async def update_doctor(
    id: PositiveInt, data: DoctorIn, service=Depends(doctor_service)
):
    return await service.update(id, data)


@router.delete("/{id}", status_code=204)
async def delete_doctor(id: PositiveInt, service=Depends(doctor_service)):
    await service.delete(id)
