import math
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import require_roles
from app.models.entities import Application, CandidateProfile, JobPosting, User
from app.routers.jobs import serialize_job
from app.schemas.common import (
    AIJobDescRequest,
    AIResumeEnhanceRequest,
    EliteInterviewAnswerRequest,
    EliteInterviewPrepRequest,
    MawaAiChatRequest,
)
from app.services.ai_service import (
    analyze_skill_gap,
    ask_mawa_job_ai,
    compute_candidate_match,
    enhance_candidate_resume,
    evaluate_applicant_ats_with_nvidia,
    evaluate_jd_interview_answer,
    generate_interview_practice,
    generate_jd_interview_prep,
    generate_job_description,
    get_active_ai_provider_label,
    get_ai_provider_routing_map,
    recommend_jobs_for_candidate,
)
from app.services.workflow_service import advance_application_stage, get_user_company


router = APIRouter(prefix="/ai", tags=["AI & Smart Automation"])

AI_CREDIT_COSTS = {
    "job_description": 1,
    "resume_enhance": 1,
    "skill_gap": 1,
    "interview_practice": 2,
    "elite_interview_prep": 1,
    "elite_interview_answer": 1,
    "mawa_chat": 1,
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


@router.get("/provider-info")
def get_ai_provider_info():
    return {
        "active_provider": get_active_ai_provider_label(),
        "routing": get_ai_provider_routing_map(),
        "requires_candidate_consent": True,
        "credit_costs": AI_CREDIT_COSTS,
    }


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


@router.get("/jobs/{job_id}/ats-applicants")
def ai_ats_score_applicants(
    job_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=25),
    min_score: int | None = Query(default=None, ge=0, le=100),
    with_ai_note: bool = False,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Plan-tiered ATS scoring strictly for applicants to this company's own job."""
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    tier_slug = "hiring-partner"
    if current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot access ATS for another company's job")
        tier_slug = comp.membership_tier_slug

    if tier_slug == "startup-employer":
        raise HTTPException(
            status_code=403,
            detail="Startup Employer does not include AI ATS scoring. Review applicants manually or upgrade to Professional+.",
        )

    apps = (
        db.query(Application)
        .options(joinedload(Application.candidate).joinedload(CandidateProfile.user))
        .filter(Application.job_id == job_id, Application.status != "Pending Payment")
        .all()
    )

    scored = []
    for app in apps:
        c = app.candidate
        match = compute_candidate_match(c, job)
        scored.append(
            {
                "application_id": app.id,
                "application_status": app.status,
                "candidate_id": c.id,
                "slug": c.slug,
                "full_name": c.user.full_name,
                "headline": c.headline,
                "skills": c.skills,
                "projects": c.projects,
                "experience_years": c.experience_years,
                "location": c.location,
                "photo_url": c.photo_url,
                "is_verified": c.is_verified,
                **match,
            }
        )

    scored.sort(key=lambda r: r["score"], reverse=True)

    def _attach_nvidia_notes(items: list[dict]) -> list[dict]:
        if not with_ai_note:
            return items
        app_map = {a.id: a for a in apps}
        for item in items[:10]:
            app_obj = app_map.get(item["application_id"])
            if app_obj:
                if app_obj.candidate and app_obj.candidate.ai_consent:
                    nv = evaluate_applicant_ats_with_nvidia(app_obj.candidate, job, item)
                    item["ats_ai_provider"] = nv["provider"]
                    item["ats_ai_note"] = nv["ai_ats_note"]
                else:
                    matched_sk = ", ".join(item.get("matched_skills") or []) or "none"
                    matched_pr = ", ".join(p["title"] for p in (item.get("matched_projects") or [])) or "none"
                    item["ats_ai_provider"] = "local-smart-engine (consent not granted for external AI)"
                    item["ats_ai_note"] = (
                        f"Local deterministic ATS review: {item['score']}% match. "
                        f"Matched skills: {matched_sk}. Matched projects: {matched_pr}."
                    )
        return items

    if tier_slug == "professional-employer":
        return {
            "job_id": job.id,
            "job_title": job.title,
            "tier_slug": tier_slug,
            "mode": "all_applicants",
            "min_ats_score": 0,
            "page": 1,
            "page_size": len(scored) or 25,
            "total": len(scored),
            "total_pages": 1,
            "items": _attach_nvidia_notes(scored),
        }

    # Enterprise & Hiring Partner: filter by threshold & paginate at 25/page
    threshold = min_score if min_score is not None else (job.min_ats_score or 0)
    filtered = [item for item in scored if item["score"] >= threshold]
    total = len(filtered)
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size
    return {
        "job_id": job.id,
        "job_title": job.title,
        "tier_slug": tier_slug,
        "mode": "threshold_paginated",
        "min_ats_score": threshold,
        "page": safe_page,
        "page_size": page_size,
        "total": total,
        "total_pages": total_pages,
        "items": _attach_nvidia_notes(filtered[start : start + page_size]),
    }


@router.post("/jobs/{job_id}/ai-under-review")
def ai_complete_under_review(
    job_id: int,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Run consent-aware AI/ATS Under Review on Applied applicants (Professional+ plans; Startup is manual)."""
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    tier_slug = "hiring-partner"
    if current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot review applicants for another company's job")
        tier_slug = comp.membership_tier_slug

    if tier_slug == "startup-employer":
        raise HTTPException(
            status_code=403,
            detail="Startup Employer reviews applicants manually by opening candidate profiles. Upgrade to Professional+ for AI Under Review.",
        )

    applied_apps = (
        db.query(Application)
        .options(joinedload(Application.candidate).joinedload(CandidateProfile.user))
        .filter(Application.job_id == job_id, Application.status == "Applied")
        .all()
    )

    reviewed_ids: list[int] = []
    for app in applied_apps:
        c = app.candidate
        match = compute_candidate_match(c, job)
        if c and c.ai_consent:
            nv = evaluate_applicant_ats_with_nvidia(c, job, match)
            note = f"AI Under Review ({nv['provider']}): {nv['ai_ats_note']}"
        else:
            note = f"ATS Under Review (local-smart-engine, {match['score']}% fit): {match['summary']}"
        advance_application_stage(
            db,
            app,
            new_stage="Under Review",
            actor_role=current_user.role,
            note=note,
        )
        reviewed_ids.append(app.id)

    if reviewed_ids:
        db.commit()
    return {
        "job_id": job.id,
        "reviewed_count": len(reviewed_ids),
        "reviewed_application_ids": reviewed_ids,
    }


@router.get("/jobs/{job_id}/candidate-matches")
def ai_rank_candidates_for_job(
    job_id: int,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """LinkedIn-style top 10 opted-in candidate discovery recommendations for a company's job."""
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot run AI matching on another company's job")

    candidates = (
        db.query(CandidateProfile)
        .options(joinedload(CandidateProfile.user))
        .filter(CandidateProfile.discoverable.is_(True))
        .all()
    )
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
                "projects": c.projects,
                "experience_years": c.experience_years,
                "location": c.location,
                "is_verified": c.is_verified,
                **match,
            }
        )
    ranked.sort(key=lambda r: r["score"], reverse=True)
    return {"job_id": job.id, "job_title": job.title, "matches": ranked[:10]}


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
    consent = bool(body.external_ai_consent or candidate.ai_consent)
    if body.external_ai_consent and not candidate.ai_consent:
        candidate.ai_consent = True
    result = enhance_candidate_resume(candidate, target_role=body.target_role, external_ai_consent=consent)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, "external_ai_consent": consent, **result}


@router.post("/mawa-chat")
def ai_mawa_interactive_chat(
    body: MawaAiChatRequest,
    current_user: User = Depends(require_roles("candidate", "admin")),
    db: Session = Depends(get_db),
):
    """Mawa AI interactive side assistant exclusive to Premium & Elite Candidates."""
    candidate = current_user.candidate_profile
    if current_user.role == "candidate":
        if not candidate:
            raise HTTPException(status_code=404, detail="Candidate profile missing")
        if candidate.membership_tier_slug not in ("premium-candidate", "elite-candidate"):
            raise HTTPException(
                status_code=403,
                detail="Mawa AI interactive job assistant is exclusive to Premium and Elite Candidate plans.",
            )

    job = None
    if body.job_id is not None:
        job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or (candidate and candidate.ai_consent))
    result = ask_mawa_job_ai(
        candidate=candidate,
        job=job,
        question=body.question,
        chat_history=body.chat_history,
        external_ai_consent=consent,
    )
    db.commit()
    return {
        "credits_remaining": remaining,
        "credit_cost": 1,
        "job_id": job.id if job else None,
        "job_title": job.title if job else None,
        "external_ai_consent": consent,
        **result,
    }


@router.post("/skill-gap/{job_id}")
def ai_skill_gap_for_job(
    job_id: int,
    external_ai_consent: bool = False,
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
    consent = bool(external_ai_consent or candidate.ai_consent)
    result = analyze_skill_gap(candidate, job, external_ai_consent=consent)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, "external_ai_consent": consent, **result}


@router.post("/mawa-chat")
def ai_mawa_interactive_chat(
    body: MawaAiChatRequest,
    current_user: User = Depends(require_roles("candidate", "admin")),
    db: Session = Depends(get_db),
):
    """Mawa AI interactive side assistant exclusive to Premium & Elite Candidates."""
    candidate = current_user.candidate_profile
    if current_user.role == "candidate":
        if not candidate:
            raise HTTPException(status_code=404, detail="Candidate profile missing")
        if candidate.membership_tier_slug not in ("premium-candidate", "elite-candidate"):
            raise HTTPException(
                status_code=403,
                detail="Mawa AI interactive job assistant is exclusive to Premium and Elite Candidate plans.",
            )

    job = None
    if body.job_id is not None:
        job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or (candidate and candidate.ai_consent))
    result = ask_mawa_job_ai(
        candidate=candidate,
        job=job,
        question=body.question,
        chat_history=body.chat_history,
        external_ai_consent=consent,
    )
    db.commit()
    return {
        "credits_remaining": remaining,
        "credit_cost": 1,
        "job_id": job.id if job else None,
        "job_title": job.title if job else None,
        "external_ai_consent": consent,
        **result,
    }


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
    consent = bool(body.external_ai_consent or candidate.ai_consent)
    result = generate_interview_practice(candidate, target_role=body.target_role, external_ai_consent=consent)
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 2, "external_ai_consent": consent, **result}


@router.post("/elite-interview/prep")
def ai_elite_jd_interview_prep(
    body: EliteInterviewPrepRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    """Elite Candidate exclusive: interactive JD-tailored interview questions (OpenAI / Gemini)."""
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")
    if candidate.membership_tier_slug != "elite-candidate":
        raise HTTPException(
            status_code=403,
            detail="Interactive JD-based Interview Prep is exclusive to Elite Candidate plans.",
        )
    job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or candidate.ai_consent)
    result = generate_jd_interview_prep(
        candidate=candidate,
        job=job,
        round_type=body.round_type,
        external_ai_consent=consent,
    )
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, "external_ai_consent": consent, **result}


@router.post("/mawa-chat")
def ai_mawa_interactive_chat(
    body: MawaAiChatRequest,
    current_user: User = Depends(require_roles("candidate", "admin")),
    db: Session = Depends(get_db),
):
    """Mawa AI interactive side assistant exclusive to Premium & Elite Candidates."""
    candidate = current_user.candidate_profile
    if current_user.role == "candidate":
        if not candidate:
            raise HTTPException(status_code=404, detail="Candidate profile missing")
        if candidate.membership_tier_slug not in ("premium-candidate", "elite-candidate"):
            raise HTTPException(
                status_code=403,
                detail="Mawa AI interactive job assistant is exclusive to Premium and Elite Candidate plans.",
            )

    job = None
    if body.job_id is not None:
        job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or (candidate and candidate.ai_consent))
    result = ask_mawa_job_ai(
        candidate=candidate,
        job=job,
        question=body.question,
        chat_history=body.chat_history,
        external_ai_consent=consent,
    )
    db.commit()
    return {
        "credits_remaining": remaining,
        "credit_cost": 1,
        "job_id": job.id if job else None,
        "job_title": job.title if job else None,
        "external_ai_consent": consent,
        **result,
    }


@router.post("/elite-interview/answer")
def ai_elite_jd_interview_answer(
    body: EliteInterviewAnswerRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    """Elite Candidate exclusive: interactive AI evaluation & coaching on candidate's answer."""
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile missing")
    if candidate.membership_tier_slug != "elite-candidate":
        raise HTTPException(
            status_code=403,
            detail="Interactive Interview Answer Coaching is exclusive to Elite Candidate plans.",
        )
    job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or candidate.ai_consent)
    result = evaluate_jd_interview_answer(
        job=job,
        round_type=body.round_type,
        question=body.question,
        candidate_answer=body.candidate_answer,
        external_ai_consent=consent,
    )
    db.commit()
    return {"credits_remaining": remaining, "credit_cost": 1, "external_ai_consent": consent, **result}


@router.post("/mawa-chat")
def ai_mawa_interactive_chat(
    body: MawaAiChatRequest,
    current_user: User = Depends(require_roles("candidate", "admin")),
    db: Session = Depends(get_db),
):
    """Mawa AI interactive side assistant exclusive to Premium & Elite Candidates."""
    candidate = current_user.candidate_profile
    if current_user.role == "candidate":
        if not candidate:
            raise HTTPException(status_code=404, detail="Candidate profile missing")
        if candidate.membership_tier_slug not in ("premium-candidate", "elite-candidate"):
            raise HTTPException(
                status_code=403,
                detail="Mawa AI interactive job assistant is exclusive to Premium and Elite Candidate plans.",
            )

    job = None
    if body.job_id is not None:
        job = db.query(JobPosting).filter(JobPosting.id == body.job_id).first()
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")

    remaining = _consume_credit(db, current_user, cost=1)
    consent = bool(body.external_ai_consent or (candidate and candidate.ai_consent))
    result = ask_mawa_job_ai(
        candidate=candidate,
        job=job,
        question=body.question,
        chat_history=body.chat_history,
        external_ai_consent=consent,
    )
    db.commit()
    return {
        "credits_remaining": remaining,
        "credit_cost": 1,
        "job_id": job.id if job else None,
        "job_title": job.title if job else None,
        "external_ai_consent": consent,
        **result,
    }
