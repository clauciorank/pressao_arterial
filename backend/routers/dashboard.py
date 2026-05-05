from uuid import UUID
from typing import Optional
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from core.database import get_db
from dependencies.auth import get_current_user
from models.models import Measurement, User, AdminPatient
from routers.measurements import classify_sbc

router = APIRouter()


@router.get("/stats")
async def get_stats(
    period: int = Query(30, description="Dias para o cálculo"),
    patient_id: Optional[UUID] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if current_user.role.value == "admin" and patient_id:
        link = await db.execute(
            select(AdminPatient).where(
                AdminPatient.admin_id == current_user.id,
                AdminPatient.patient_id == patient_id,
                AdminPatient.unlinked_at.is_(None),
            )
        )
        if not link.scalar_one_or_none():
            raise HTTPException(403, "Paciente não vinculado")
        target_id = patient_id
    else:
        target_id = current_user.id

    since = datetime.now(timezone.utc) - timedelta(days=period)

    result = await db.execute(
        select(Measurement)
        .where(
            Measurement.patient_id == target_id,
            Measurement.deleted_at.is_(None),
            Measurement.measured_at >= since,
        )
        .order_by(Measurement.measured_at.asc())
    )
    measurements = result.scalars().all()

    if not measurements:
        return {
            "period_days": period,
            "total": 0,
            "systolic_avg": None,
            "diastolic_avg": None,
            "pulse_avg": None,
            "classification_distribution": {},
            "critical_count": 0,
            "recent": [],
        }

    sys_avg = sum(m.systolic for m in measurements) / len(measurements)
    dia_avg = sum(m.diastolic for m in measurements) / len(measurements)
    pulses = [m.pulse for m in measurements if m.pulse is not None]
    pulse_avg = sum(pulses) / len(pulses) if pulses else None

    distribution: dict = {}
    critical = 0
    for m in measurements:
        cls = classify_sbc(m.systolic, m.diastolic)
        distribution[cls] = distribution.get(cls, 0) + 1
        if m.systolic >= 180 or m.diastolic >= 110:
            critical += 1

    recent = sorted(measurements, key=lambda x: x.measured_at, reverse=True)[:10]

    return {
        "period_days": period,
        "total": len(measurements),
        "systolic_avg": round(sys_avg, 1),
        "diastolic_avg": round(dia_avg, 1),
        "pulse_avg": round(pulse_avg, 1) if pulse_avg else None,
        "classification_distribution": distribution,
        "critical_count": critical,
        "recent": [
            {
                "id": str(m.id),
                "measured_at": m.measured_at.isoformat(),
                "systolic": m.systolic,
                "diastolic": m.diastolic,
                "pulse": m.pulse,
                "classification": classify_sbc(m.systolic, m.diastolic),
            }
            for m in recent
        ],
    }
