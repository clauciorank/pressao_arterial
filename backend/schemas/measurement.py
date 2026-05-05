from datetime import datetime
from uuid import UUID
from typing import Optional
from pydantic import BaseModel, field_validator
from models.models import Arm, Position, Source


class MeasurementCreate(BaseModel):
    systolic: int
    diastolic: int
    pulse: Optional[int] = None
    measured_at: Optional[datetime] = None
    arm: Optional[Arm] = None
    position: Optional[Position] = None
    notes: Optional[str] = None
    source: Source = Source.manual
    patient_id: Optional[UUID] = None  # admin só

    @field_validator("systolic")
    @classmethod
    def validate_systolic(cls, v):
        if not 60 <= v <= 300:
            raise ValueError("Sistólica deve estar entre 60 e 300 mmHg")
        return v

    @field_validator("diastolic")
    @classmethod
    def validate_diastolic(cls, v):
        if not 30 <= v <= 200:
            raise ValueError("Diastólica deve estar entre 30 e 200 mmHg")
        return v

    @field_validator("pulse")
    @classmethod
    def validate_pulse(cls, v):
        if v is not None and not 30 <= v <= 250:
            raise ValueError("Pulso deve estar entre 30 e 250 bpm")
        return v


class MeasurementUpdate(BaseModel):
    systolic: Optional[int] = None
    diastolic: Optional[int] = None
    pulse: Optional[int] = None
    arm: Optional[Arm] = None
    position: Optional[Position] = None
    notes: Optional[str] = None


class MeasurementResponse(BaseModel):
    id: UUID
    patient_id: UUID
    recorded_by: UUID
    systolic: int
    diastolic: int
    pulse: Optional[int]
    measured_at: datetime
    arm: Optional[Arm]
    position: Optional[Position]
    notes: Optional[str]
    source: Source
    created_at: datetime
    classification: str

    model_config = {"from_attributes": True}
