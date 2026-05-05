import re
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from core.database import get_db
from core.security import hash_password
from dependencies.auth import require_admin
from models.models import User, AdminPatient, Measurement, Role
from schemas.user import PatientCreate
from routers.measurements import classify_sbc

router = APIRouter()

PASSWORD_RE = re.compile(r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{10,}$")


@router.get("/")
async def list_patients(
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    links = await db.execute(
        select(AdminPatient).where(
            AdminPatient.admin_id == admin.id,
            AdminPatient.unlinked_at.is_(None),
        )
    )
    patient_ids = [lnk.patient_id for lnk in links.scalars().all()]

    if not patient_ids:
        return []

    patients = await db.execute(
        select(User).where(User.id.in_(patient_ids), User.deleted_at.is_(None))
    )
    patient_list = patients.scalars().all()

    result = []
    for p in patient_list:
        last = await db.execute(
            select(Measurement)
            .where(Measurement.patient_id == p.id, Measurement.deleted_at.is_(None))
            .order_by(Measurement.measured_at.desc())
            .limit(1)
        )
        last_m = last.scalar_one_or_none()

        count_r = await db.execute(
            select(func.count()).select_from(Measurement).where(
                Measurement.patient_id == p.id, Measurement.deleted_at.is_(None)
            )
        )

        result.append({
            "id": str(p.id),
            "name": p.name,
            "email": p.email,
            "total_measurements": count_r.scalar(),
            "last_measured_at": last_m.measured_at.isoformat() if last_m else None,
            "last_systolic": last_m.systolic if last_m else None,
            "last_diastolic": last_m.diastolic if last_m else None,
            "last_classification": classify_sbc(last_m.systolic, last_m.diastolic) if last_m else None,
        })

    return result


@router.post("/", status_code=201)
async def create_patient(
    data: PatientCreate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if not PASSWORD_RE.match(data.password):
        raise HTTPException(
            400,
            "Senha deve ter mínimo 10 caracteres, 1 maiúscula, 1 minúscula, 1 dígito e 1 especial",
        )

    existing = await db.execute(select(User).where(User.email == data.email))
    if existing.scalar_one_or_none():
        raise HTTPException(400, "E-mail já cadastrado")

    patient = User(
        email=data.email,
        password_hash=hash_password(data.password),
        name=data.name,
        role=Role.patient,
    )
    db.add(patient)
    await db.flush()

    link = AdminPatient(admin_id=admin.id, patient_id=patient.id)
    db.add(link)
    await db.commit()
    await db.refresh(patient)

    return {"id": str(patient.id), "name": patient.name, "email": patient.email}


@router.get("/{patient_id}")
async def get_patient(
    patient_id: UUID,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    link = await db.execute(
        select(AdminPatient).where(
            AdminPatient.admin_id == admin.id,
            AdminPatient.patient_id == patient_id,
            AdminPatient.unlinked_at.is_(None),
        )
    )
    if not link.scalar_one_or_none():
        raise HTTPException(403, "Paciente não vinculado")

    result = await db.execute(
        select(User).where(User.id == patient_id, User.deleted_at.is_(None))
    )
    patient = result.scalar_one_or_none()
    if not patient:
        raise HTTPException(404, "Paciente não encontrado")

    return {
        "id": str(patient.id),
        "name": patient.name,
        "email": patient.email,
        "phone": patient.phone,
        "birth_date": patient.birth_date.isoformat() if patient.birth_date else None,
        "created_at": patient.created_at.isoformat(),
    }
