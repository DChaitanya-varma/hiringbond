from collections.abc import Generator
import ssl
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.core.config import settings


db_url = settings.normalized_database_url
connect_args: dict = {}
if db_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
elif db_url.startswith("postgresql+pg8000") and settings.requires_postgres_ssl:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    connect_args = {"ssl_context": ctx}

engine = create_engine(
    db_url,
    connect_args=connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def ensure_schema_columns(target_engine=engine) -> None:
    """Safely add newly introduced columns on existing SQLite or PostgreSQL databases."""
    insp = inspect(target_engine)
    existing_tables = set(insp.get_table_names())
    is_pg = target_engine.dialect.name == "postgresql"

    migrations: list[tuple[str, str, str]] = [
        ("candidate_profiles", "photo_url", "VARCHAR(500) NOT NULL DEFAULT ''"),
        ("candidate_profiles", "ai_consent", f"BOOLEAN NOT NULL DEFAULT {'FALSE' if is_pg else '0'}"),
        ("job_postings", "min_ats_score", "INTEGER NOT NULL DEFAULT 0"),
        ("withdrawal_requests", "company_context", "TEXT NOT NULL DEFAULT ''"),
        ("email_outbox", "delivery_status", "VARCHAR(32) NOT NULL DEFAULT 'sent'"),
        ("email_outbox", "delivery_error", "TEXT NOT NULL DEFAULT ''"),
        ("email_outbox", "related_type", "VARCHAR(40) NOT NULL DEFAULT ''"),
        ("email_outbox", "related_id", "INTEGER"),
        ("email_outbox", "link_path", "VARCHAR(300) NOT NULL DEFAULT '/dashboard'"),
        ("interviews", "interview_mode", "VARCHAR(20) NOT NULL DEFAULT 'online'"),
        ("interviews", "candidate_response", "VARCHAR(32) NOT NULL DEFAULT 'pending'"),
        ("interviews", "reschedule_reason", "TEXT NOT NULL DEFAULT ''"),
        ("interviews", "feedback", "TEXT NOT NULL DEFAULT ''"),
        ("interviews", "interview_score", "INTEGER"),
    ]

    with target_engine.begin() as conn:
        for table_name, col_name, col_def in migrations:
            if table_name not in existing_tables:
                continue
            existing_cols = {c["name"] for c in insp.get_columns(table_name)}
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"))


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
