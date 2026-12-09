from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, ensure_schema_columns
from app.models import entities  # noqa: F401
from app.routers import (
    admin,
    ai,
    applications,
    auth,
    content,
    deposits,
    directories,
    interviews,
    jobs,
    notifications,
    plans,
    profiles,
)
from app.services.seed_service import seed_initial_data


@asynccontextmanager
async def lifespan(app: FastAPI):
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())
    missing_tables = [t for t in Base.metadata.sorted_tables if t.name not in existing_tables]
    if missing_tables:
        Base.metadata.create_all(bind=engine, tables=missing_tables)
    ensure_schema_columns(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Jobbers Trusted Hiring Marketplace & Dual Directory API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(settings.upload_path)), name="uploads")

api_prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=api_prefix)
app.include_router(plans.router, prefix=api_prefix)
app.include_router(jobs.router, prefix=api_prefix)
app.include_router(applications.router, prefix=api_prefix)
app.include_router(deposits.router, prefix=api_prefix)
app.include_router(interviews.router, prefix=api_prefix)
app.include_router(directories.router, prefix=api_prefix)
app.include_router(profiles.router, prefix=api_prefix)
app.include_router(ai.router, prefix=api_prefix)
app.include_router(content.router, prefix=api_prefix)
app.include_router(notifications.router, prefix=api_prefix)
app.include_router(admin.router, prefix=api_prefix)


@app.get("/health")
def health_check():
    return {"status": "ok", "database_engine": engine.dialect.name}


FRONTEND_DIST = Path(__file__).resolve().parents[3] / "frontend" / "dist"
if (FRONTEND_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="frontend_assets")


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa_fallback(full_path: str):
    if full_path.startswith(("api/", "uploads/", "docs", "redoc", "openapi.json", "health")):
        raise HTTPException(status_code=404, detail="Not Found")
    if FRONTEND_DIST.is_dir():
        candidate_file = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate_file.relative_to(FRONTEND_DIST.resolve())
            if candidate_file.is_file():
                return FileResponse(str(candidate_file))
        except ValueError:
            pass
        index_file = FRONTEND_DIST / "index.html"
        if index_file.is_file():
            return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="Not Found")
