import re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from core.database import get_db
from dependencies.auth import get_current_user
from models.models import User
from schemas.user import ProfileUpdate

router = APIRouter()

CRM_RE = re.compile(r"^\d{4,6}/[A-Z]{2}$")


@router.get("/")
async def get_profile(current_user: User = Depends(get_current_user)):
    return {
        "id": str(current_user.id),
        "name": current_user.name,
        "email": current_user.email,
        "role": current_user.role.value,
        "crm": current_user.crm,
        "specialty": current_user.specialty,
        "phone": current_user.phone,
        "birth_date": current_user.birth_date.isoformat() if current_user.birth_date else None,
        "created_at": current_user.created_at.isoformat(),
    }


@router.put("/")
async def update_profile(
    data: ProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.crm and not CRM_RE.match(data.crm):
        raise HTTPException(400, "CRM inválido. Formato esperado: 123456/SP")

    if data.name is not None:
        current_user.name = data.name
    if data.crm is not None:
        current_user.crm = data.crm
    if data.specialty is not None:
        current_user.specialty = data.specialty
    if data.phone is not None:
        current_user.phone = data.phone
    if data.birth_date is not None:
        current_user.birth_date = data.birth_date

    await db.commit()
    await db.refresh(current_user)
    return await get_profile(current_user)
