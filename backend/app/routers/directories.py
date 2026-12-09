from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, get_current_user_optional, require_roles
from app.models.entities import CandidateProfile, CompanyProfile, JobPosting, MembershipPlan, User
from app.routers.jobs import serialize_job


router = APIRouter(prefix="/directories", tags=["Dual Directories & Custom Filters"])


def _build_category_hierarchy(jobs: list[JobPosting]) -> list[dict]:
    tree: dict[str, dict[str, dict[str, set[str]]]] = {}
    for j in jobs:
        if j.status != "open":
            continue
        dept_map = tree.setdefault(j.industry, {})
        role_map = dept_map.setdefault(j.department, {})
        skill_set = role_map.setdefault(j.job_role, set())
        for sk in (j.required_skills or []):
            skill_set.add(sk)

    result = []
    for industry, depts in sorted(tree.items()):
        dept_list = []
        for dept, roles in sorted(depts.items()):
            role_list = []
            for role, skills in sorted(roles.items()):
                role_list.append({"job_role": role, "skills": sorted(skills)})
            dept_list.append({"department": dept, "roles": role_list})
        result.append({"industry": industry, "departments": dept_list})
    return result


def _serialize_company_card(c: CompanyProfile) -> dict:
    open_jobs = [j for j in c.jobs if j.status == "open"]
    return {
        "id": c.id,
        "slug": c.slug,
        "company_name": c.company_name,
        "tagline": c.tagline,
        "industry": c.industry,
        "company_type": c.company_type,
        "company_size": c.company_size,
        "primary_location": c.primary_location,
        "office_locations": c.office_locations,
        "hiring_departments": c.hiring_departments,
        "hiring_status": c.hiring_status,
        "membership_tier_slug": c.membership_tier_slug,
        "is_featured": c.is_featured,
        "is_verified": c.is_verified,
        "open_jobs_count": len(open_jobs),
    }


def _serialize_candidate_card(c: CandidateProfile) -> dict:
    return {
        "id": c.id,
        "slug": c.slug,
        "full_name": c.user.full_name,
        "headline": c.headline,
        "education": c.education,
        "education_level": c.education_level,
        "experience_years": c.experience_years,
        "experience_level": c.experience_level,
        "skills": c.skills,
        "certifications": c.certifications,
        "location": c.location,
        "expected_salary_inr": c.expected_salary_inr,
        "notice_period_days": c.notice_period_days,
        "availability": c.availability,
        "is_verified": c.is_verified,
        "verification_status": c.verification_status,
        "verification_evidence": c.verification_evidence,
        "discoverable": c.discoverable,
        "membership_tier_slug": c.membership_tier_slug,
        "is_featured": c.is_featured,
        "completion_score": c.completion_score,
    }


@router.get("/homepage")
def get_homepage_showcase(
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    open_jobs = db.query(JobPosting).filter(JobPosting.status == "open").order_by(JobPosting.created_at.desc()).all()
    recommended_jobs = [serialize_job(j) for j in open_jobs if j.is_recommended][:6] or [serialize_job(j) for j in open_jobs[:6]]

    # Role isolation on homepage showcase:
    # Recruiters must not see other recruiters/companies; Candidates must not browse candidate directory
    featured_companies = []
    if not current_user or current_user.role != "recruiter":
        companies = (
            db.query(CompanyProfile)
            .filter(CompanyProfile.is_featured.is_(True))
            .order_by(CompanyProfile.id.asc())
            .all()
        )
        featured_companies = [_serialize_company_card(c) for c in companies]

    featured_candidates = []
    if not current_user or current_user.role in ("recruiter", "admin"):
        candidates = (
            db.query(CandidateProfile)
            .filter(CandidateProfile.is_featured.is_(True))
            .order_by(CandidateProfile.is_verified.desc(), CandidateProfile.id.asc())
            .all()
        )
        featured_candidates = [_serialize_candidate_card(c) for c in candidates]

    return {
        "stats": {
            "open_jobs": len(open_jobs),
            "verified_companies": db.query(CompanyProfile).filter(CompanyProfile.is_verified.is_(True)).count(),
            "verified_candidates": db.query(CandidateProfile).filter(CandidateProfile.is_verified.is_(True)).count(),
        },
        "featured_companies": featured_companies,
        "featured_candidates": featured_candidates,
        "recommended_jobs": recommended_jobs,
        "popular_categories": _build_category_hierarchy(open_jobs),
    }


@router.get("/jobs")
def search_jobs_directory(
    keyword: str | None = None,
    job_role: str | None = None,
    industry: str | None = None,
    department: str | None = None,
    skill: str | None = None,
    location: str | None = None,
    work_mode: str | None = None,
    employment_type: str | None = None,
    experience_level: str | None = None,
    min_salary: int | None = None,
    max_deposit: int | None = None,
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    jobs = db.query(JobPosting).filter(JobPosting.status == "open").order_by(JobPosting.created_at.desc()).all()

    if keyword and current_user and current_user.role == "candidate" and current_user.candidate_profile:
        hist = list(current_user.candidate_profile.search_history or [])
        if keyword.strip() and keyword.strip() not in hist:
            hist = ([keyword.strip()] + hist)[:10]
            current_user.candidate_profile.search_history = hist
            db.commit()

    results = []
    for j in jobs:
        if keyword:
            kw = keyword.strip().lower()
            blob = f"{j.title} {j.description} {j.job_role} {j.company.company_name} {' '.join(j.required_skills or [])}".lower()
            if kw not in blob:
                continue
        if job_role and job_role.strip().lower() not in j.job_role.lower():
            continue
        if industry and industry.strip().lower() != j.industry.lower():
            continue
        if department and department.strip().lower() != j.department.lower():
            continue
        if skill and not any(skill.strip().lower() in s.lower() for s in (j.required_skills or [])):
            continue
        if location and location.strip().lower() not in j.location.lower():
            continue
        if work_mode and work_mode.strip().lower() != j.work_mode.lower():
            continue
        if employment_type and employment_type.strip().lower() != j.employment_type.lower():
            continue
        if experience_level and experience_level.strip().lower() != j.experience_level.lower():
            continue
        if min_salary is not None and j.salary_max_inr < min_salary:
            continue
        if max_deposit is not None and j.deposit_amount_inr > max_deposit:
            continue
        results.append(serialize_job(j))

    return {"total": len(results), "items": results}


@router.get("/companies")
def search_companies_directory(
    industry: str | None = None,
    company_type: str | None = None,
    department: str | None = None,
    company_size: str | None = None,
    location: str | None = None,
    hiring_status: str | None = None,
    membership_tier: str | None = None,
    keyword: str | None = None,
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    if current_user and current_user.role == "recruiter":
        raise HTTPException(
            status_code=403,
            detail="Role isolation enforced: Recruiters cannot browse other recruiters or companies.",
        )

    companies = db.query(CompanyProfile).order_by(CompanyProfile.is_featured.desc(), CompanyProfile.id.asc()).all()
    results = []
    for c in companies:
        if keyword:
            kw = keyword.strip().lower()
            if kw not in f"{c.company_name} {c.tagline} {c.overview} {c.industry}".lower():
                continue
        if industry and industry.strip().lower() != c.industry.lower():
            continue
        if company_type and company_type.strip().lower() != c.company_type.lower():
            continue
        if department and not any(department.strip().lower() in d.lower() for d in (c.hiring_departments or [])):
            continue
        if company_size and company_size.strip().lower() != c.company_size.lower():
            continue
        if location:
            loc_q = location.strip().lower()
            locs = [c.primary_location] + list(c.office_locations or [])
            if not any(loc_q in l.lower() for l in locs):
                continue
        if hiring_status and hiring_status.strip().lower() != c.hiring_status.lower():
            continue
        if membership_tier and membership_tier.strip().lower() != c.membership_tier_slug.lower():
            continue
        results.append(_serialize_company_card(c))

    return {"total": len(results), "items": results}


@router.get("/candidates")
def search_candidates_directory(
    keyword: str | None = None,
    experience_level: str | None = None,
    min_experience: float | None = None,
    skill: str | None = None,
    education: str | None = None,
    certification: str | None = None,
    location: str | None = None,
    availability: str | None = None,
    max_notice_days: int | None = None,
    max_expected_salary: int | None = None,
    membership_level: str | None = None,
    verified_only: bool = False,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    # Only opted-in candidates appear in discovery; plan tiers NEVER boost ranking
    candidates = db.query(CandidateProfile).filter(CandidateProfile.discoverable.is_(True)).all()

    filtered = []
    for c in candidates:
        if keyword:
            kw = keyword.strip().lower()
            blob = f"{c.user.full_name} {c.headline} {c.summary} {' '.join(c.skills or [])}".lower()
            if kw not in blob:
                continue
        if experience_level and experience_level.strip().lower() != c.experience_level.lower():
            continue
        if min_experience is not None and c.experience_years < min_experience:
            continue
        if skill and not any(skill.strip().lower() in s.lower() for s in (c.skills or [])):
            continue
        if education and education.strip().lower() not in f"{c.education} {c.education_level}".lower():
            continue
        if certification and not any(certification.strip().lower() in cert.lower() for cert in (c.certifications or [])):
            continue
        if location and location.strip().lower() not in c.location.lower():
            continue
        if availability and availability.strip().lower() != c.availability.lower():
            continue
        if max_notice_days is not None and c.notice_period_days > max_notice_days:
            continue
        if max_expected_salary is not None and c.expected_salary_inr > max_expected_salary:
            continue
        if membership_level and membership_level.strip().lower() != c.membership_tier_slug.lower():
            continue
        if verified_only and not c.is_verified:
            continue
        filtered.append(c)

    filtered.sort(
        key=lambda x: (x.completion_score, x.experience_years),
        reverse=True,
    )
    return {"total": len(filtered), "items": [_serialize_candidate_card(c) for c in filtered]}
