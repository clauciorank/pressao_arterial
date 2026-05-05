from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from core.database import engine, Base
from routers import auth, measurements, patients, dashboard, profile
import models.models  # noqa: F401 — ensure models are registered


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(title="BP Monitor API", version="0.1.0-poc", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(measurements.router, prefix="/measurements", tags=["measurements"])
app.include_router(patients.router, prefix="/patients", tags=["patients"])
app.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
app.include_router(profile.router, prefix="/profile", tags=["profile"])
