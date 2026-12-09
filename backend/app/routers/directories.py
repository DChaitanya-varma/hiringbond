from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import get_current_user, get_current_user_optional, require_roles
from app.models.entities import CandidateProfile, CompanyProfile, JobPosting, User
from app.routers.jobs import serialize_job
from app.schemas.common import SearchHistoryRequest
from app.services.ai_service import compute_candidate_match
from app.services.workflow_service import get_user_company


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
        "photo_url": c.photo_url,
        "projects": c.projects,
        "membership_tier_slug": c.membership_tier_slug,
        "is_featured": c.is_featured,
        "completion_score": c.completion_score,
    }


@router.get("/homepage")
def get_homepage_showcase(
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    is_recruiter = bool(current_user and current_user.role == "recruiter")
    open_jobs = (
        db.query(JobPosting)
        .options(joinedload(JobPosting.company))
        .filter(JobPosting.status == "open")
        .order_by(JobPosting.created_at.desc())
        .all()
    )

    # Role isolation: Recruiters cannot see other companies' jobs or featured companies
    recommended_jobs = []
    if not is_recruiter:
        recommended_jobs = [serialize_job(j) for j in open_jobs if j.is_recommended][:6] or [serialize_job(j) for j in open_jobs[:6]]

    featured_companies = []
    if not is_recruiter:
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
            .options(joinedload(CandidateProfile.user))
            .filter(CandidateProfile.discoverable.is_(True), CandidateProfile.is_featured.is_(True))
            .order_by(CandidateProfile.completion_score.desc(), CandidateProfile.id.asc())
            .limit(10)
            .all()
        )
        featured_candidates = [_serialize_candidate_card(c) for c in candidates]

    return {
        "stats": {
            "open_jobs": len(open_jobs) if not is_recruiter else sum(1 for j in open_jobs if current_user and j.company_id == (get_user_company(db, current_user).id if get_user_company(db, current_user) else -1)),
            "verified_companies": 0 if is_recruiter else db.query(CompanyProfile).filter(CompanyProfile.is_verified.is_(True)).count(),
            "verified_candidates": db.query(CandidateProfile).filter(CandidateProfile.is_verified.is_(True)).count(),
        },
        "featured_companies": featured_companies,
        "featured_candidates": featured_candidates,
        "recommended_jobs": recommended_jobs,
        "popular_categories": [] if is_recruiter else _build_category_hierarchy(open_jobs),
    }


@router.post("/search-history")
def save_candidate_search_history(
    body: SearchHistoryRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    profile = current_user.candidate_profile
    if not profile:
        return {"saved": False}
    kw = body.keyword.strip()
    hist = list(profile.search_history or [])
    if kw and kw not in hist:
        profile.search_history = ([kw] + hist)[:10]
        db.commit()
    return {"saved": True, "search_history": profile.search_history}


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
    page: int = 1,
    page_size: int = 25,
    current_user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    if current_user and current_user.role == "recruiter":
        raise HTTPException(
            status_code=403,
            detail="Role isolation enforced: Recruiters cannot browse other companies' job postings.",
        )

    query = (
        db.query(JobPosting)
        .options(joinedload(JobPosting.company))
        .filter(JobPosting.status == "open")
    )
    if industry:
        query = query.filter(JobPosting.industry.ilike(industry.strip()))
    if department:
        query = query.filter(JobPosting.department.ilike(department.strip()))
    if location:
        query = query.filter(JobPosting.location.ilike(f"%{location.strip()}%"))
    if work_mode:
        query = query.filter(JobPosting.work_mode.ilike(work_mode.strip()))
    if employment_type:
        query = query.filter(JobPosting.employment_type.ilike(employment_type.strip()))
    if experience_level:
        query = query.filter(JobPosting.experience_level.ilike(experience_level.strip()))
    if min_salary is not None:
        query = query.filter(JobPosting.salary_max_inr >= min_salary)
    if max_deposit is not None:
        query = query.filter(JobPosting.deposit_amount_inr <= max_deposit)

    jobs = query.order_by(JobPosting.created_at.desc()).all()

    results = []
    for j in jobs:
        if keyword:
            kw = keyword.strip().lower()
            blob = f"{j.title} {j.description} {j.job_role} {j.company.company_name} {' '.join(j.required_skills or [])}".lower()
            if kw not in blob:
                continue
        if job_role and job_role.strip().lower() not in j.job_role.lower():
            continue
        if skill and not any(skill.strip().lower() in s.lower() for s in (j.required_skills or [])):
            continue
        results.append(serialize_job(j))

    total = len(results)
    start = max(0, (page - 1) * page_size)
    paged = results[start : start + page_size]
    return {"total": total, "page": page, "page_size": page_size, "items": paged}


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
    page: int = 1,
    page_size: int = 25,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    # Only opted-in candidates appear in discovery; plan tiers NEVER boost ranking
    query = (
        db.query(CandidateProfile)
        .options(joinedload(CandidateProfile.user))
        .filter(CandidateProfile.discoverable.is_(True))
    )
    if experience_level:
        query = query.filter(CandidateProfile.experience_level.ilike(experience_level.strip()))
    if min_experience is not None:
        query = query.filter(CandidateProfile.experience_years >= min_experience)
    if location:
        query = query.filter(CandidateProfile.location.ilike(f"%{location.strip()}%"))
    if availability:
        query = query.filter(CandidateProfile.availability.ilike(availability.strip()))
    if max_notice_days is not None:
        query = query.filter(CandidateProfile.notice_period_days <= max_notice_days)
    if max_expected_salary is not None:
        query = query.filter(CandidateProfile.expected_salary_inr <= max_expected_salary)
    if membership_level:
        query = query.filter(CandidateProfile.membership_tier_slug.ilike(membership_level.strip()))
    if verified_only:
        query = query.filter(CandidateProfile.is_verified.is_(True))

    candidates = query.order_by(CandidateProfile.completion_score.desc(), CandidateProfile.experience_years.desc()).all()

    filtered = []
    for c in candidates:
        if keyword:
            kw = keyword.strip().lower()
            blob = f"{c.user.full_name} {c.headline} {c.summary} {' '.join(c.skills or [])}".lower()
            if kw not in blob:
                continue
        if skill and not any(skill.strip().lower() in s.lower() for s in (c.skills or [])):
            continue
        if education and education.strip().lower() not in f"{c.education} {c.education_level}".lower():
            continue
        if certification and not any(certification.strip().lower() in cert.lower() for cert in (c.certifications or [])):
            continue
        filtered.append(c)

    total = len(filtered)
    start = max(0, (page - 1) * page_size)
    paged = filtered[start : start + page_size]
    return {"total": total, "page": page, "page_size": page_size, "items": [_serialize_candidate_card(c) for c in paged]}


@router.get("/candidates/recommended")
def recommended_candidates_for_company(
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """LinkedIn-style top 10 opted-in candidate recommendations matched against the company's open jobs."""
    company = get_user_company(db, current_user) if current_user.role == "recruiter" else None
    jobs_q = db.query(JobPosting).filter(JobPosting.status == "open")
    if company:
        jobs_q = jobs_q.filter(JobPosting.company_id == company.id)
    company_jobs = jobs_q.all()
    if not company_jobs:
        return {"total": 0, "items": []}

    candidates = (
        db.query(CandidateProfile)
        .options(joinedload(CandidateProfile.user))
        .filter(CandidateProfile.discoverable.is_(True))
        .all()
    )
    ranked = []
    for c in candidates:
        best_match = None
        best_job = None
        for j in company_jobs:
            m = compute_candidate_match(c, j)
            if best_match is None or m["score"] > best_match["score"]:
                best_match = m
                best_job = j
        if best_match and best_job:
            card = _serialize_candidate_card(c)
            card["best_job_title"] = best_job.title
            card["best_job_id"] = best_job.id
            card["match"] = best_match
            ranked.append(card)

    ranked.sort(key=lambda item: item["match"]["score"], reverse=True)
    top_ten = ranked[:10]
    return {"total": len(top_ten), "items": top_ten}
