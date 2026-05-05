import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, DateTime, Enum, Text, ForeignKey, Uuid
from core.database import Base


class Role(str, enum.Enum):
    admin = "admin"
    patient = "patient"


class Source(str, enum.Enum):
    manual = "manual"
    ocr = "ocr"


class Arm(str, enum.Enum):
    left = "esquerdo"
    right = "direito"


class Position(str, enum.Enum):
    sitting = "sentado"
    lying = "deitado"
    standing = "em_pe"


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, nullable=False, index=True)
    password_hash = Column(String, nullable=False)
    name = Column(String, nullable=False)
    role = Column(Enum(Role), nullable=False)
    crm = Column(String, nullable=True)
    specialty = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    birth_date = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    deleted_at = Column(DateTime(timezone=True), nullable=True)


class AdminPatient(Base):
    __tablename__ = "admin_patient"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False)
    linked_at = Column(DateTime(timezone=True), default=utcnow)
    unlinked_at = Column(DateTime(timezone=True), nullable=True)


class Measurement(Base):
    __tablename__ = "measurements"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    recorded_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False)
    systolic = Column(Integer, nullable=False)
    diastolic = Column(Integer, nullable=False)
    pulse = Column(Integer, nullable=True)
    measured_at = Column(DateTime(timezone=True), nullable=False)
    arm = Column(Enum(Arm), nullable=True)
    position = Column(Enum(Position), nullable=True)
    notes = Column(Text, nullable=True)
    source = Column(Enum(Source), default=Source.manual, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
