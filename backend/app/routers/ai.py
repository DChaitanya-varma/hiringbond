from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.entities import CandidateProfile, JobPosting, User
from app.routers.jobs import serialize_job
from app.schemas.common import AIJobDescRequest, AIResumeEnhanceRequest
from app.services.ai_service import (
    analyze_skill_gap,
    compute_candidate_match,
    enhance_candidate_resume,
    generate_interview_practice,
    generate_job_description,
    recommend_jobs_for_candidate,
)
from app.services.workflow_service import get_user_company


router = APIRouter(prefix="/ai", tags=["AI & Smart Automation"])

AI_CREDIT_COSTS = {
    "job_description": 1,
    "resume_enhance": 1,
    "skill_gap": 1,
    "interview_practice": 2,
    "candidate_match": 0,
    "recommended_jobs": 0,
}


def _consume_credit(db: Session, user: User, cost: int = 1) -> int:
    if user.role == "admin" or cost == 0:
        return user.credits_balance
    if user.role == "recruiter":
        comp = get_user_company(db, user)
        if not comp:
            raise HTTPException(status_code=404, detail="Company not found")
        if comp.company_credits < cost:
            raise HTTPException(
                status_code=402,
                detail=f"Insufficient company AI credits (have {comp.company_credits}, need {cost}).",
            )
        comp.company_credits -= cost
        db.flush()
        return comp.company_credits

    if user.credits_balance < cost:
        raise HTTPException(
            status_code=402,
            detail=f"Insufficient AI credits (have {user.credits_balance}, need {cost}).",
        )
    user.credits_balance -= cost
    db.flush()
    return user.credits_balance


@router.get("/cost-catalog")
def get_ai_cost_catalog():
    return AI_CREDIT_COSTS


@router.post("/job-description")
def ai_generate_job_description(
    body: AIJobDescRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    remaining = _consume_credit(db, current_user, cost=1)
    generated = generate_job_description(
        title=body.title,
        department=body.department,
        key_skills=body.key_skills,
        experience_level=body.experience_level,
        industry=body.industry,
        employment_type=body.employment_type,
    )
    db.commit()
    return {"credits_remaining": remaining, **generated}


@router.get("/jobs/{job_id}/candidate-matches")
def ai_rank_candidates_for_job(
    job_id: int,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot run AI matching on another company's job")

    candidates = db.query(CandidateProfile).filter(CandidateProfile.discoverable.is_(True)).all()
    ranked = []
    for c in candidates:
        match = compute_candidate_match(c, job)
        ranked.append(
            {
                "candidate_id": c.id,
                "slug": c.slug,
                "full_name": c.user.full_name,
                "headline": c.headline,
                "skills": c.skills,
                "experience_years": c.experience_years,
                "location": c.location,
                "is_verified": c.is_verified,
                "membership_tier_slug": c.membership_tier_slug,
                **match,
            }
        )
    ranked.sort(key=lambda r: r["score"], reverse=True)
    return {"job_id": job.id, "job_title": job.title, "matches": ranked}


@router.get("/recommended-jobs")
def ai_recommended_jobs_for_candidate(
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")

    open_jobs = db.query(JobPosting).filter(JobPosting.status == "open").all()
    ranked = recommend_jobs_for_candidate(candidate, open_jobs)
    return [
        {
            "recommendation_score": item["recommendation_score"],
            "reasons": item["reasons"],
            "match": item["match"],
            "job": serialize_job(item["job"]),
        }
        for item in ranked
    ]


@router.post("/resume-enhance")
def ai_enhance_resume(
    body: AIResumeEnhanceRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")

    remaining = _consume_credit(db, current_user, cost=1)
    result = enhance_candidate_resume(candidate, target_role=body.target_role)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, **result}


@router.post("/skill-gap/{job_id}")
def ai_skill_gap_for_job(
    job_id: int,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    result = analyze_skill_gap(candidate, job)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, **result}


@router.post("/interview-practice")
def ai_interview_practice(
    body: AIResumeEnhanceRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")

    remaining = _consume_credit(db, current_user, cost=2)
    result = generate_interview_practice(candidate, target_role=body.target_role)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 2, **result}
