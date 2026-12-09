from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_roles
from app.models.entities import CandidateProfile, CareerArticle, MembershipPlan, User, UserMembership
from app.schemas.common import AdminArticleDraftRequest, ArticleCreateRequest, PlanAdminUpdateRequest, VerifyCandidateRequest
from app.services.ai_service import draft_admin_career_article
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import unique_slug


router = APIRouter(prefix="/admin", tags=["Admin Verification & Editorial"])


@router.put("/plans/{plan_id}")
def admin_update_plan(
    plan_id: int,
    body: PlanAdminUpdateRequest,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    plan = db.query(MembershipPlan).filter(MembershipPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(plan, k, v)
    db.commit()
    db.refresh(plan)
    return {
        "id": plan.id,
        "slug": plan.slug,
        "name": plan.name,
        "price_inr": plan.price_inr,
        "monthly_credits": plan.monthly_credits,
        "max_active_jobs": plan.max_active_jobs,
        "hr_seats_limit": plan.hr_seats_limit,
        "sourcing_allowance": plan.sourcing_allowance,
        "pricing_note": plan.pricing_note,
    }


@router.post("/candidates/{candidate_id}/verify")
def verify_candidate_badge(
    candidate_id: int,
    body: VerifyCandidateRequest,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    profile = db.query(CandidateProfile).filter(CandidateProfile.id == candidate_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Candidate not found")

    profile.is_verified = body.is_verified
    profile.verification_status = "verified" if body.is_verified else "rejected"
    profile.verification_note = body.verification_note.strip()

    if body.is_verified and profile.membership_tier_slug == "free-candidate":
        verified_plan = db.query(MembershipPlan).filter(MembershipPlan.slug == "verified-candidate").first()
        if verified_plan:
            profile.membership_tier_slug = verified_plan.slug
            db.add(UserMembership(user_id=profile.user_id, plan_id=verified_plan.id, status="active"))
    elif not body.is_verified and profile.membership_tier_slug == "verified-candidate":
        profile.membership_tier_slug = "free-candidate"

    dispatch_workflow_email(
        db,
        recipient_email=profile.user.email,
        recipient_user_id=profile.user_id,
        subject="Candidate Verification Status Updated",
        body_text=(
            f"Hi {profile.user.full_name},\n\n"
            f"An administrator reviewed your submitted verification evidence. Status: "
            f"{'VERIFIED' if body.is_verified else 'NOT APPROVED'}.\nNote: {profile.verification_note}"
        ),
        event_type="candidate_verified",
        notification_title="Verified Candidate Badge Granted" if body.is_verified else "Verification Updated",
        link_path="/resume-builder",
    )
    db.commit()
    return {
        "candidate_id": profile.id,
        "is_verified": profile.is_verified,
        "verification_status": profile.verification_status,
        "membership_tier_slug": profile.membership_tier_slug,
        "verification_note": profile.verification_note,
    }


@router.post("/articles", status_code=status.HTTP_201_CREATED)
def publish_career_article(
    body: ArticleCreateRequest,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    article = CareerArticle(
        slug=unique_slug(db, CareerArticle, body.title),
        title=body.title.strip(),
        category=body.category.strip(),
        summary=body.summary.strip(),
        content=body.content.strip(),
        author_name=current_user.full_name,
        tags=[t.strip() for t in body.tags if t.strip()],
    )
    db.add(article)
    db.commit()
    db.refresh(article)
    return {"id": article.id, "slug": article.slug, "title": article.title}


@router.post("/articles/draft-ai")
def admin_draft_career_article(
    body: AdminArticleDraftRequest,
    current_user: User = Depends(require_roles("admin")),
):
    """Admin editorial helper routed to OpenAI (with local fallback)."""
    return draft_admin_career_article(topic=body.topic, category=body.category)
