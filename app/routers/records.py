from fastapi import APIRouter, Depends, Query, Response, UploadFile
from pydantic import PositiveInt

from app.dependencies import record_service
from app.schemas import MedicalRecordIn, MedicalRecordOut

router = APIRouter(prefix="/records", tags=["Медицинские записи"])


@router.get("", response_model=list[MedicalRecordOut])
async def list_records(
    patient_id: PositiveInt | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service=Depends(record_service),
):
    return await service.list(limit, offset, patient_id=patient_id)


@router.post("", response_model=MedicalRecordOut, status_code=201)
async def create_record(data: MedicalRecordIn, service=Depends(record_service)):
    return await service.create(data)


@router.get("/{id}", response_model=MedicalRecordOut)
async def get_record(id: PositiveInt, service=Depends(record_service)):
    return await service.get(id)


@router.put("/{id}", response_model=MedicalRecordOut)
async def update_record(
    id: PositiveInt, data: MedicalRecordIn, service=Depends(record_service)
):
    return await service.update(id, data)


@router.delete("/{id}", status_code=204)
async def delete_record(id: PositiveInt, service=Depends(record_service)):
    await service.delete(id)


@router.post("/{id}/pdf", response_model=MedicalRecordOut)
async def upload_pdf(
    id: PositiveInt, file: UploadFile, service=Depends(record_service)
):
    return await service.upload(id, file)


@router.get(
    "/{id}/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def download_pdf(id: PositiveInt, service=Depends(record_service)):
    return Response(
        await service.download(id),
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=results.pdf"},
    )
