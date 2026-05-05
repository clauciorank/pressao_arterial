from datetime import datetime, timezone
from uuid import UUID
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from core.database import get_db
from dependencies.auth import get_current_user
from models.models import Measurement, User, AdminPatient
from schemas.measurement import MeasurementCreate, MeasurementUpdate

router = APIRouter()


def classify_sbc(systolic: int, diastolic: int) -> str:
    if systolic < 90 or diastolic < 60:
        return "Hipotensão"

    classes = [
        "Ótima", "Normal", "Normal-Alta",
        "Hipertensão Estágio 1", "Hipertensão Estágio 2", "Hipertensão Estágio 3",
    ]

    def sys_idx(s):
        if s < 120: return 0
        if s < 130: return 1
        if s < 140: return 2
        if s < 160: return 3
        if s < 180: return 4
        return 5

    def dia_idx(d):
        if d < 80: return 0
        if d < 85: return 1
        if d < 90: return 2
        if d < 100: return 3
        if d < 110: return 4
        return 5

    return classes[max(sys_idx(systolic), dia_idx(diastolic))]


def measurement_to_dict(m: Measurement) -> dict:
    return {
        "id": str(m.id),
        "patient_id": str(m.patient_id),
        "recorded_by": str(m.recorded_by),
        "systolic": m.systolic,
        "diastolic": m.diastolic,
        "pulse": m.pulse,
        "measured_at": m.measured_at.isoformat(),
        "arm": m.arm.value if m.arm else None,
        "position": m.position.value if m.position else None,
        "notes": m.notes,
        "source": m.source.value,
        "created_at": m.created_at.isoformat(),
        "classification": classify_sbc(m.systolic, m.diastolic),
    }


async def assert_patient_access(admin: User, patient_id: UUID, db: AsyncSession):
    link = await db.execute(
        select(AdminPatient).where(
            AdminPatient.admin_id == admin.id,
            AdminPatient.patient_id == patient_id,
            AdminPatient.unlinked_at.is_(None),
        )
    )
    if not link.scalar_one_or_none():
        raise HTTPException(403, "Paciente não vinculado a este admin")


@router.post("/", status_code=201)
async def create_measurement(
    data: MeasurementCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.systolic <= data.diastolic:
        raise HTTPException(400, "Sistólica deve ser maior que diastólica")

    if current_user.role.value == "admin" and data.patient_id:
        await assert_patient_access(current_user, data.patient_id, db)
        patient_id = data.patient_id
    else:
        patient_id = current_user.id

    m = Measurement(
        patient_id=patient_id,
        recorded_by=current_user.id,
        systolic=data.systolic,
        diastolic=data.diastolic,
        pulse=data.pulse,
        measured_at=data.measured_at or datetime.now(timezone.utc),
        arm=data.arm,
        position=data.position,
        notes=data.notes,
        source=data.source,
    )
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return measurement_to_dict(m)


@router.get("/")
async def list_measurements(
    page: int = Query(1, ge=1),
    patient_id: Optional[UUID] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    limit = 20
    offset = (page - 1) * limit

    if current_user.role.value == "admin" and patient_id:
        await assert_patient_access(current_user, patient_id, db)
        target_id = patient_id
    else:
        target_id = current_user.id

    result = await db.execute(
        select(Measurement)
        .where(Measurement.patient_id == target_id, Measurement.deleted_at.is_(None))
        .order_by(Measurement.measured_at.desc())
        .offset(offset)
        .limit(limit)
    )
    items = result.scalars().all()

    count_result = await db.execute(
        select(func.count()).select_from(Measurement).where(
            Measurement.patient_id == target_id, Measurement.deleted_at.is_(None)
        )
    )
    total = count_result.scalar()

    return {"items": [measurement_to_dict(m) for m in items], "total": total, "page": page}


@router.put("/{measurement_id}")
async def update_measurement(
    measurement_id: UUID,
    data: MeasurementUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Measurement).where(
            Measurement.id == measurement_id, Measurement.deleted_at.is_(None)
        )
    )
    m = result.scalar_one_or_none()
    if not m:
        raise HTTPException(404, "Medição não encontrada")

    # Authorization
    if current_user.role.value == "patient" and m.patient_id != current_user.id:
        raise HTTPException(403, "Sem permissão")
    if current_user.role.value == "admin":
        await assert_patient_access(current_user, m.patient_id, db)

    # 10-minute lock
    now = datetime.now(timezone.utc)
    created = m.created_at if m.created_at.tzinfo else m.created_at.replace(tzinfo=timezone.utc)
    if (now - created).total_seconds() > 600:
        raise HTTPException(403, "Janela de edição de 10 minutos expirada")

    if data.systolic is not None:
        m.systolic = data.systolic
    if data.diastolic is not None:
        m.diastolic = data.diastolic
    if data.pulse is not None:
        m.pulse = data.pulse
    if data.arm is not None:
        m.arm = data.arm
    if data.position is not None:
        m.position = data.position
    if data.notes is not None:
        m.notes = data.notes

    if m.systolic <= m.diastolic:
        raise HTTPException(400, "Sistólica deve ser maior que diastólica")

    await db.commit()
    await db.refresh(m)
    return measurement_to_dict(m)


@router.delete("/{measurement_id}", status_code=204)
async def delete_measurement(
    measurement_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Measurement).where(
            Measurement.id == measurement_id, Measurement.deleted_at.is_(None)
        )
    )
    m = result.scalar_one_or_none()
    if not m:
        raise HTTPException(404, "Medição não encontrada")

    if current_user.role.value == "patient" and m.patient_id != current_user.id:
        raise HTTPException(403, "Sem permissão")
    if current_user.role.value == "admin":
        await assert_patient_access(current_user, m.patient_id, db)

    m.deleted_at = datetime.now(timezone.utc)
    await db.commit()
