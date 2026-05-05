from datetime import datetime, date
from uuid import UUID
from typing import Optional
from pydantic import BaseModel, EmailStr
from models.models import Role


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    name: str
    role: Role
    crm: Optional[str] = None
    specialty: Optional[str] = None
    phone: Optional[str] = None
    birth_date: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    crm: Optional[str] = None
    specialty: Optional[str] = None
    phone: Optional[str] = None
    birth_date: Optional[datetime] = None


class PatientCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
