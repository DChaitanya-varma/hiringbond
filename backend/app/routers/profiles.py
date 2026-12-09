import secrets
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user, get_current_user_optional, hash_password, require_roles
from app.models.entities import Application, CandidateProfile, CompanyProfile, CompanyReview, JobPosting, MembershipPlan, User
from app.routers.jobs import serialize_job
from app.schemas.common import (
    CandidateProfileUpdateRequest,
    CandidateVerificationRequest,
    CompanyProfileUpdateRequest,
    CompanyReviewCreateRequest,
    InviteSeatRequest,
    ResumeVersionCreateRequest,
)
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import compute_candidate_completion, get_user_company


router = APIRouter(prefix="/profiles", tags=["Custom Resume & Company Landing Profiles"])

ELIGIBLE_REVIEW_STAGES = {"Technical Interview", "HR Interview", "Selected", "Rejected", "Joined"}


def _serialize_candidate_full(c: CandidateProfile) -> dict:
    return {
        "id": c.id,
        "slug": c.slug,
        "full_name": c.user.full_name,
        "email": c.user.email,
        "headline": c.headline,
        "summary": c.summary,
        "education": c.education,
        "education_level": c.education_level,
        "experience_years": c.experience_years,
        "experience_level": c.experience_level,
        "skills": c.skills,
        "certifications": c.certifications,
        "languages": c.languages,
        "location": c.location,
        "expected_salary_inr": c.expected_salary_inr,
        "notice_period_days": c.notice_period_days,
        "availability": c.availability,
        "resume_url": c.resume_url,
        "supporting_docs": c.supporting_docs,
        "linkedin_url": c.linkedin_url,
        "github_url": c.github_url,
        "portfolio_url": c.portfolio_url,
        "projects": c.projects,
        "work_history": c.work_history,
        "is_verified": c.is_verified,
        "verification_status": c.verification_status,
        "verification_evidence": c.verification_evidence,
        "verification_note": c.verification_note,
        "discoverable": c.discoverable,
        "resume_versions": c.resume_versions,
        "membership_tier_slug": c.membership_tier_slug,
        "is_featured": c.is_featured,
        "saved_job_ids": c.saved_job_ids,
        "completion_score": c.completion_score,
    }


def _serialize_company_full(db: Session, c: CompanyProfile) -> dict:
    open_jobs = (
        db.query(JobPosting)
        .filter(JobPosting.company_id == c.id, JobPosting.status == "open")
        .order_by(JobPosting.created_at.desc())
        .all()
    )
    reviews = (
        db.query(CompanyReview)
        .filter(CompanyReview.company_id == c.id)
        .order_by(CompanyReview.created_at.desc())
        .all()
    )
    avg_rating = round(sum(r.rating for r in reviews) / len(reviews), 1) if reviews else None
    return {
        "id": c.id,
        "slug": c.slug,
        "company_name": c.company_name,
        "tagline": c.tagline,
        "overview": c.overview,
        "industry": c.industry,
        "company_type": c.company_type,
        "company_size": c.company_size,
        "website": c.website,
        "gst_number": c.gst_number,
        "hiring_departments": c.hiring_departments,
        "office_locations": c.office_locations,
        "primary_location": c.primary_location,
        "culture": c.culture,
        "benefits": c.benefits,
        "hiring_process": c.hiring_process,
        "hiring_status": c.hiring_status,
        "membership_tier_slug": c.membership_tier_slug,
        "is_featured": c.is_featured,
        "is_verified": c.is_verified,
        "average_rating": avg_rating,
        "open_jobs": [serialize_job(j, include_applicant_count=False) for j in open_jobs],
        "reviews": [
            {
                "id": r.id,
                "rating": r.rating,
                "title": r.title,
                "pros": r.pros,
                "cons": r.cons,
                "interview_experience": r.interview_experience,
                "verified_stage": r.verified_stage,
                "created_at": r.created_at,
            }
            for r in reviews
        ],
    }


@router.get("/candidate/me")
def get_my_candidate_profile(current_user: User = Depends(require_roles("candidate")), db: Session = Depends(get_db)):
    if not current_user.candidate_profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")
    return _serialize_candidate_full(current_user.candidate_profile)


@router.put("/candidate/me")
def update_my_candidate_profile(
    body: CandidateProfileUpdateRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    profile = current_user.candidate_profile
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")

    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(profile, k, v)
    profile.completion_score = compute_candidate_completion(profile)
    db.commit()
    db.refresh(profile)
    return _serialize_candidate_full(profile)


@router.post("/candidate/resume")
def upload_candidate_resume(
    file: UploadFile = File(...),
    doc_type: str = "resume",
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    profile = current_user.candidate_profile
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")

    ext = Path(file.filename or "document.pdf").suffix or ".pdf"
    filename = f"cand_{profile.id}_{secrets.token_hex(4)}{ext}"
    dest = settings.upload_path / filename
    content = file.file.read()
    dest.write_bytes(content)

    public_url = f"/uploads/{filename}"
    if doc_type == "resume":
        profile.resume_url = public_url
    else:
        docs = list(profile.supporting_docs or [])
        docs.append({"name": file.filename or filename, "url": public_url})
        profile.supporting_docs = docs

    profile.completion_score = compute_candidate_completion(profile)
    db.commit()
    return {
        "url": public_url,
        "completion_score": profile.completion_score,
    }


@router.post("/candidate/request-verification")
def request_candidate_verification(
    body: CandidateVerificationRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    profile = current_user.candidate_profile
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")

    profile.verification_evidence = body.evidence.strip()
    profile.verification_status = "pending"
    dispatch_workflow_email(
        db,
        recipient_email=current_user.email,
        recipient_user_id=current_user.id,
        subject="Verification Request Submitted for Admin Review",
        body_text=(
            f"Hi {current_user.full_name},\n\n"
            "Your verification evidence has been submitted. An administrator will review your evidence "
            "before granting a Verified Candidate badge. Verification is free (INR 0) and never sold."
        ),
        event_type="verification_requested",
        notification_title="Verification Evidence Submitted",
        link_path="/resume-builder",
    )
    db.commit()
    return {"verification_status": profile.verification_status, "evidence": profile.verification_evidence}


@router.post("/candidate/resume-versions")
def add_resume_version(
    body: ResumeVersionCreateRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    profile = current_user.candidate_profile
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")
    if profile.membership_tier_slug != "elite-candidate":
        raise HTTPException(
            status_code=403,
            detail="Multiple resume versions are an Elite Candidate tool. Current tier can edit the primary resume.",
        )
    versions = list(profile.resume_versions or [])
    versions.append(
        {
            "id": len(versions) + 1,
            "name": body.name.strip(),
            "headline": body.headline.strip() or profile.headline,
            "summary": body.summary.strip() or profile.summary,
            "skills": body.skills or profile.skills,
        }
    )
    profile.resume_versions = versions
    db.commit()
    return {"resume_versions": profile.resume_versions}


@router.get("/candidates/{slug}")
def get_candidate_resume_page(
    slug: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(CandidateProfile).filter(CandidateProfile.slug == slug).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate profile not found")

    if current_user.role == "candidate" and profile.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Candidates cannot inspect other candidates' private resume profiles")

    return _serialize_candidate_full(profile)


@router.get("/company/me")
def get_my_company_profile(current_user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    comp = get_user_company(db, current_user)
    if not comp:
        raise HTTPException(status_code=404, detail="Company profile not found")
    return _serialize_company_full(db, comp)


@router.put("/company/me")
def update_my_company_profile(
    body: CompanyProfileUpdateRequest,
    current_user: User = Depends(require_roles("recruiter")),
    db: Session = Depends(get_db),
):
    company = get_user_company(db, current_user)
    if not company:
        raise HTTPException(status_code=404, detail="Company profile not found")

    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(company, k, v)
    db.commit()
    db.refresh(company)
    return _serialize_company_full(db, company)


@router.get("/company/team")
def list_company_team_seats(current_user: User = Depends(require_roles("recruiter")), db: Session = Depends(get_db)):
    company = get_user_company(db, current_user)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    plan = db.query(MembershipPlan).filter(MembershipPlan.slug == company.membership_tier_slug).first()
    seats = db.query(User).filter(User.company_id == company.id).order_by(User.id.asc()).all()
    return {
        "company_name": company.company_name,
        "plan_name": plan.name if plan else company.membership_tier_slug,
        "hr_seats_limit": plan.hr_seats_limit if plan else 1,
        "seats": [
            {"id": s.id, "full_name": s.full_name, "email": s.email, "seat_role": s.seat_role}
            for s in seats
        ],
    }


@router.post("/company/invite-seat", status_code=status.HTTP_201_CREATED)
def invite_company_team_seat(
    body: InviteSeatRequest,
    current_user: User = Depends(require_roles("recruiter")),
    db: Session = Depends(get_db),
):
    company = get_user_company(db, current_user)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    plan = db.query(MembershipPlan).filter(MembershipPlan.slug == company.membership_tier_slug).first()
    limit = plan.hr_seats_limit if plan else 1
    current_seats = db.query(User).filter(User.company_id == company.id).count()
    if current_seats >= limit:
        raise HTTPException(
            status_code=403,
            detail=f"Company plan allows up to {limit} HR seat(s). Upgrade company plan to add more recruiters.",
        )
    if db.query(User).filter(User.email == body.email.lower()).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    seat_user = User(
        email=body.email.lower(),
        password_hash=hash_password(body.password),
        role="recruiter",
        seat_role=body.seat_role,
        full_name=body.full_name.strip(),
        company_id=company.id,
        credits_balance=0,
    )
    db.add(seat_user)
    db.flush()
    dispatch_workflow_email(
        db,
        recipient_email=seat_user.email,
        recipient_user_id=seat_user.id,
        subject=f"Invited to {company.company_name} Hiring Workspace ({body.seat_role})",
        body_text=(
            f"Hi {seat_user.full_name},\n\n"
            f"You have been added as a {body.seat_role} under {company.company_name}'s shared subscription ({company.membership_tier_slug})."
        ),
        event_type="team_seat_invited",
        notification_title=f"Added to {company.company_name}",
        link_path="/dashboard",
    )
    db.commit()
    return {"id": seat_user.id, "email": seat_user.email, "seat_role": seat_user.seat_role, "company_id": company.id}


@router.get("/companies/{slug}")
def get_company_landing_page(
    slug: str,
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    company = db.query(CompanyProfile).filter(CompanyProfile.slug == slug).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company profile not found")

    if current_user and current_user.role == "recruiter":
        my_comp = get_user_company(db, current_user)
        if not my_comp or company.id != my_comp.id:
            raise HTTPException(status_code=403, detail="Recruiters cannot view other companies' landing pages")

    return _serialize_company_full(db, company)


@router.post("/companies/{slug}/reviews", status_code=status.HTTP_201_CREATED)
def submit_verified_company_review(
    slug: str,
    body: CompanyReviewCreateRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    company = db.query(CompanyProfile).filter(CompanyProfile.slug == slug).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    app = db.query(Application).filter(Application.id == body.application_id).first()
    if not app or not current_user.candidate_profile or app.candidate_id != current_user.candidate_profile.id:
        raise HTTPException(status_code=403, detail="Invalid application for review")
    if app.job.company_id != company.id:
        raise HTTPException(status_code=400, detail="Application does not belong to this company")
    if app.status not in ELIGIBLE_REVIEW_STAGES and len(app.interviews) == 0:
        raise HTTPException(
            status_code=403,
            detail="Verified reviews require completing at least an interview round or onboarding with this company.",
        )

    existing = db.query(CompanyReview).filter(CompanyReview.application_id == app.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="You have already submitted a verified review for this application")

    review = CompanyReview(
        company_id=company.id,
        candidate_user_id=current_user.id,
        application_id=app.id,
        rating=body.rating,
        title=body.title.strip(),
        pros=body.pros.strip(),
        cons=body.cons.strip(),
        interview_experience=body.interview_experience,
        verified_stage=app.status,
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    return {
        "id": review.id,
        "rating": review.rating,
        "title": review.title,
        "verified_stage": review.verified_stage,
        "created_at": review.created_at,
    }
