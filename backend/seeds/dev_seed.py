"""
Popula o banco com dados de desenvolvimento.
Uso: docker compose exec fastapi python seeds/dev_seed.py
"""
import asyncio
import random
from datetime import datetime, timedelta, timezone
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from core.config import settings
from core.security import hash_password
from models.models import Base, User, AdminPatient, Measurement, Role, Source, Arm, Position
import models.models  # noqa


async def seed():
    engine = create_async_engine(settings.DATABASE_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    Session = async_sessionmaker(engine, expire_on_commit=False)

    async with Session() as db:
        # Admin
        admin = User(
            email="admin@bpmonitor.com",
            password_hash=hash_password("Admin@12345!"),
            name="Dr. Carlos Silva",
            role=Role.admin,
            crm="123456/SP",
            specialty="Cardiologia",
        )
        db.add(admin)
        await db.flush()

        patients_data = [
            ("João Pereira", "joao@exemplo.com"),
            ("Maria Santos", "maria@exemplo.com"),
            ("Pedro Oliveira", "pedro@exemplo.com"),
        ]

        arms = list(Arm)
        positions = list(Position)

        for name, email in patients_data:
            patient = User(
                email=email,
                password_hash=hash_password("Paciente@12345!"),
                name=name,
                role=Role.patient,
            )
            db.add(patient)
            await db.flush()

            db.add(AdminPatient(admin_id=admin.id, patient_id=patient.id))

            # 20 medições nos últimos 90 dias
            for i in range(20):
                days_ago = random.randint(0, 90)
                hours_ago = random.randint(6, 22)
                measured = datetime.now(timezone.utc) - timedelta(days=days_ago, hours=hours_ago)

                sys_val = random.randint(110, 175)
                dia_val = random.randint(65, min(sys_val - 15, 110))

                db.add(Measurement(
                    patient_id=patient.id,
                    recorded_by=admin.id,
                    systolic=sys_val,
                    diastolic=dia_val,
                    pulse=random.randint(55, 95),
                    measured_at=measured,
                    arm=random.choice(arms),
                    position=random.choice(positions),
                    source=Source.manual,
                ))

        await db.commit()
        print("Seed concluído!")
        print("  Admin:    admin@bpmonitor.com  / Admin@12345!")
        print("  Paciente: joao@exemplo.com     / Paciente@12345!")
        print("  Paciente: maria@exemplo.com    / Paciente@12345!")
        print("  Paciente: pedro@exemplo.com    / Paciente@12345!")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed())
