from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import get_current_user, get_current_user_optional, require_roles
from app.models.entities import Application, DepositEscrow, JobPosting, MembershipPlan, PaymentOrder, User
from app.schemas.common import JobCreateRequest, JobUpdateRequest
from app.services.workflow_service import get_user_company, refund_escrow, unique_slug


router = APIRouter(prefix="/jobs", tags=["Job Posting & Management Workflow"])


def get_job_applicant_counts(db: Session, job_ids: list[int]) -> dict[int, int]:
    if not job_ids:
        return {}
    rows = (
        db.query(Application.job_id, func.count(Application.id))
        .filter(Application.job_id.in_(job_ids))
        .group_by(Application.job_id)
        .all()
    )
    return {job_id: count for job_id, count in rows}


def serialize_job(
    job: JobPosting,
    include_applicant_count: bool = True,
    applicant_count: int | None = None,
) -> dict:
    company = job.company
    data = {
        "id": job.id,
        "slug": job.slug,
        "title": job.title,
        "description": job.description,
        "responsibilities": job.responsibilities,
        "required_skills": job.required_skills,
        "soft_skills": job.soft_skills,
        "qualification_criteria": job.qualification_criteria,
        "screening_questions": job.screening_questions,
        "salary_min_inr": job.salary_min_inr,
        "salary_max_inr": job.salary_max_inr,
        "location": job.location,
        "work_mode": job.work_mode,
        "experience_min_years": job.experience_min_years,
        "experience_max_years": job.experience_max_years,
        "experience_level": job.experience_level,
        "employment_type": job.employment_type,
        "industry": job.industry,
        "department": job.department,
        "job_role": job.job_role,
        "deposit_amount_inr": job.deposit_amount_inr,
        "response_buffer_hours": job.response_buffer_hours,
        "min_ats_score": job.min_ats_score,
        "client_workspace": job.client_workspace,
        "status": job.status,
        "is_recommended": job.is_recommended,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "company": {
            "id": company.id,
            "slug": company.slug,
            "company_name": company.company_name,
            "industry": company.industry,
            "company_size": company.company_size,
            "primary_location": company.primary_location,
            "membership_tier_slug": company.membership_tier_slug,
            "is_featured": company.is_featured,
            "is_verified": company.is_verified,
        },
    }
    if include_applicant_count:
        data["applicant_count"] = applicant_count if applicant_count is not None else len(job.applications)
    return data


def _get_owned_job(db: Session, job_id: int, user: User) -> JobPosting:
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job posting not found")
    if user.role != "admin":
        comp = get_user_company(db, user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="You can only manage your own company's job postings")
    return job


@router.get("/mine")
def list_my_company_jobs(
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    if current_user.role == "admin":
        jobs = db.query(JobPosting).order_by(JobPosting.created_at.desc()).all()
    else:
        comp = get_user_company(db, current_user)
        if not comp:
            return []
        jobs = (
            db.query(JobPosting)
            .filter(JobPosting.company_id == comp.id)
            .order_by(JobPosting.created_at.desc())
            .all()
        )
    return [serialize_job(j) for j in jobs]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_job(
    body: JobCreateRequest,
    current_user: User = Depends(require_roles("recruiter")),
    db: Session = Depends(get_db),
):
    company = get_user_company(db, current_user)
    if not company:
        raise HTTPException(status_code=400, detail="Company profile not found")
    if body.salary_max_inr < body.salary_min_inr:
        raise HTTPException(status_code=400, detail="salary_max_inr must be >= salary_min_inr")

    plan = db.query(MembershipPlan).filter(MembershipPlan.slug == company.membership_tier_slug).first()
    if plan and plan.max_active_jobs is not None:
        open_count = (
            db.query(JobPosting)
            .filter(JobPosting.company_id == company.id, JobPosting.status == "open")
            .count()
        )
        if open_count >= plan.max_active_jobs:
            raise HTTPException(
                status_code=403,
                detail=f"Plan '{plan.name}' allows up to {plan.max_active_jobs} open jobs. Upgrade to post more.",
            )

    job = JobPosting(
        company_id=company.id,
        slug=unique_slug(db, JobPosting, f"{body.title}-{company.company_name}"),
        title=body.title.strip(),
        description=body.description.strip(),
        responsibilities=body.responsibilities,
        required_skills=[s.strip() for s in body.required_skills if s.strip()],
        soft_skills=body.soft_skills,
        qualification_criteria=body.qualification_criteria.strip(),
        screening_questions=body.screening_questions,
        salary_min_inr=body.salary_min_inr,
        salary_max_inr=body.salary_max_inr,
        location=body.location.strip(),
        work_mode=body.work_mode,
        experience_min_years=body.experience_min_years,
        experience_max_years=body.experience_max_years,
        experience_level=body.experience_level,
        employment_type=body.employment_type,
        industry=body.industry.strip(),
        department=body.department.strip(),
        job_role=body.job_role.strip(),
        deposit_amount_inr=body.deposit_amount_inr,
        response_buffer_hours=body.response_buffer_hours,
        min_ats_score=body.min_ats_score,
        client_workspace=body.client_workspace.strip(),
        status="open",
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return serialize_job(job)


@router.patch("/{job_id}")
def update_job(
    job_id: int,
    body: JobUpdateRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    job = _get_owned_job(db, job_id, current_user)
    updates = body.model_dump(exclude_unset=True)
    for key, val in updates.items():
        setattr(job, key, val)
    db.commit()
    db.refresh(job)
    return serialize_job(job)


@router.post("/{job_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_job(
    job_id: int,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    source = _get_owned_job(db, job_id, current_user)
    copy_job = JobPosting(
        company_id=source.company_id,
        slug=unique_slug(db, JobPosting, f"{source.title}-copy"),
        title=f"{source.title} (Copy)",
        description=source.description,
        responsibilities=list(source.responsibilities or []),
        required_skills=list(source.required_skills or []),
        soft_skills=list(source.soft_skills or []),
        qualification_criteria=source.qualification_criteria,
        screening_questions=list(source.screening_questions or []),
        salary_min_inr=source.salary_min_inr,
        salary_max_inr=source.salary_max_inr,
        location=source.location,
        work_mode=source.work_mode,
        experience_min_years=source.experience_min_years,
        experience_max_years=source.experience_max_years,
        experience_level=source.experience_level,
        employment_type=source.employment_type,
        industry=source.industry,
        department=source.department,
        job_role=source.job_role,
        deposit_amount_inr=source.deposit_amount_inr,
        response_buffer_hours=source.response_buffer_hours,
        status="open",
    )
    db.add(copy_job)
    db.commit()
    db.refresh(copy_job)
    return serialize_job(copy_job)


@router.post("/{job_id}/status")
def change_job_status(
    job_id: int,
    status_value: str,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    if status_value not in ("open", "closed", "archived", "frozen"):
        raise HTTPException(status_code=400, detail="Status must be open, closed, archived, or frozen")

    job = _get_owned_job(db, job_id, current_user)
    job.status = status_value

    refunded_count = 0
    if status_value in ("closed", "frozen"):
        rule = "company_permanently_closed_position" if status_value == "closed" else "company_froze_hiring"
        reason = (
            "Company permanently closed this position; all held candidate deposits refunded."
            if status_value == "closed"
            else "Company froze hiring for this position; all held candidate deposits refunded."
        )
        held_escrows = (
            db.query(DepositEscrow)
            .filter(DepositEscrow.job_id == job.id, DepositEscrow.escrow_status == "held")
            .all()
        )
        for esc in held_escrows:
            refund_escrow(db, esc, reason=reason, trigger_rule=rule)
            refunded_count += 1

    db.commit()
    db.refresh(job)
    return {"job": serialize_job(job), "auto_refunded_deposits": refunded_count}


@router.get("/{job_slug}")
def get_job_detail(
    job_slug: str,
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    job = db.query(JobPosting).filter(JobPosting.slug == job_slug).first()
    if not job and job_slug.isdigit():
        job = db.query(JobPosting).filter(JobPosting.id == int(job_slug)).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if current_user and current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(
                status_code=403,
                detail="Role isolation enforced: Recruiters cannot view other companies' job postings.",
            )

    payload = serialize_job(job)
    if current_user and current_user.role == "candidate" and current_user.candidate_profile:
        existing = (
            db.query(Application)
            .filter(Application.job_id == job.id, Application.candidate_id == current_user.candidate_profile.id)
            .first()
        )
        if existing:
            pending_order = (
                db.query(PaymentOrder)
                .filter(
                    PaymentOrder.purpose == "job_deposit",
                    PaymentOrder.reference_id == existing.id,
                    PaymentOrder.status == "pending",
                )
                .order_by(PaymentOrder.id.desc())
                .first()
            )
            payload["my_application"] = {
                "id": existing.id,
                "status": existing.status,
                "pending_order": (
                    {
                        "order_code": pending_order.order_code,
                        "amount_inr": pending_order.amount_inr,
                        "qr_payload": pending_order.qr_payload,
                        "status": pending_order.status,
                    }
                    if pending_order
                    else None
                ),
            }
    return payload
