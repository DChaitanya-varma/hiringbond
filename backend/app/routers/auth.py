from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from urllib.parse import quote_plus
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, get_current_user, hash_password, verify_password
from app.models.entities import (
    CandidateProfile,
    CompanyProfile,
    MembershipPlan,
    Notification,
    PasswordResetToken,
    User,
    UserMembership,
)
from app.schemas.common import (
    CandidateRegisterRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RecruiterRegisterRequest,
    ResetPasswordRequest,
)
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import compute_candidate_completion, get_user_company, unique_slug


router = APIRouter(prefix="/auth", tags=["Authentication & Registration"])


def _recommended_company_plan_slug(company_size: str, company_type: str) -> str:
    if "agency" in company_type.lower() or "agency" in company_size.lower():
        return "hiring-partner"
    if company_size == "1-10":
        return "startup-employer"
    if company_size in ("11-50", "51-200", "11-200"):
        return "professional-employer"
    if company_size in ("201-500", "500+", "201+"):
        return "enterprise-employer"
    return "startup-employer"


def _serialize_user(db: Session, user: User) -> dict:
    company = get_user_company(db, user) if user.role == "recruiter" else None
    plan = None
    if user.role == "recruiter" and company:
        plan = db.query(MembershipPlan).filter(MembershipPlan.slug == company.membership_tier_slug).first()
    else:
        active_membership = (
            db.query(UserMembership)
            .filter(UserMembership.user_id == user.id, UserMembership.status == "active")
            .order_by(UserMembership.id.desc())
            .first()
        )
        plan = active_membership.plan if active_membership else None

    unread_count = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .count()
    )
    payload = {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "seat_role": user.seat_role,
        "full_name": user.full_name,
        "credits_balance": company.company_credits if company else user.credits_balance,
        "unread_notifications": unread_count,
        "membership_plan": (
            {
                "slug": plan.slug,
                "name": plan.name,
                "badge_label": plan.badge_label,
                "badge_color": plan.badge_color,
                "price_inr": plan.price_inr,
                "hr_seats_limit": plan.hr_seats_limit,
                "max_active_jobs": plan.max_active_jobs,
                "sourcing_allowance": plan.sourcing_allowance,
                "is_agency_plan": plan.is_agency_plan,
            }
            if plan
            else None
        ),
    }
    if user.role == "candidate" and user.candidate_profile:
        p = user.candidate_profile
        payload["candidate_profile"] = {
            "id": p.id,
            "slug": p.slug,
            "headline": p.headline,
            "is_verified": p.is_verified,
            "verification_status": p.verification_status,
            "discoverable": p.discoverable,
            "membership_tier_slug": p.membership_tier_slug,
            "completion_score": p.completion_score,
            "location": p.location,
            "experience_level": p.experience_level,
        }
    if user.role == "recruiter" and company:
        payload["company_profile"] = {
            "id": company.id,
            "slug": company.slug,
            "company_name": company.company_name,
            "company_size": company.company_size,
            "industry": company.industry,
            "membership_tier_slug": company.membership_tier_slug,
            "is_verified": company.is_verified,
            "hiring_status": company.hiring_status,
            "company_credits": company.company_credits,
            "client_workspaces": company.client_workspaces,
        }
    return payload


@router.post("/register/candidate", status_code=status.HTTP_201_CREATED)
def register_candidate(body: CandidateRegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == body.email.lower()).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    plan = db.query(MembershipPlan).filter(MembershipPlan.slug == "free-candidate").first()
    now = datetime.now(timezone.utc)

    user = User(
        email=body.email.lower(),
        password_hash=hash_password(body.password),
        role="candidate",
        full_name=body.full_name.strip(),
        credits_balance=plan.monthly_credits if plan else 10,
    )
    db.add(user)
    db.flush()

    if plan:
        db.add(
            UserMembership(
                user_id=user.id,
                plan_id=plan.id,
                status="active",
                started_at=now,
                expires_at=now + timedelta(days=30),
            )
        )

    profile = CandidateProfile(
        user_id=user.id,
        slug=unique_slug(db, CandidateProfile, body.full_name),
        headline=body.headline.strip() or f"{body.experience_level} Professional",
        education=body.education.strip(),
        education_level=body.education_level,
        experience_years=body.experience_years,
        experience_level=body.experience_level,
        skills=[s.strip() for s in body.skills if s.strip()],
        location=body.location.strip(),
        expected_salary_inr=body.expected_salary_inr,
        notice_period_days=body.notice_period_days,
        availability=body.availability,
        resume_url=body.resume_url.strip(),
        linkedin_url=body.linkedin_url.strip(),
        github_url=body.github_url.strip(),
        portfolio_url=body.portfolio_url.strip(),
        membership_tier_slug=plan.slug if plan else "free-candidate",
    )
    profile.completion_score = compute_candidate_completion(profile)
    db.add(profile)
    db.flush()

    dispatch_workflow_email(
        db,
        recipient_email=user.email,
        recipient_user_id=user.id,
        subject="Welcome to Jobbers — Candidate Account Created",
        body_text=(
            f"Hi {user.full_name},\n\n"
            "Your Jobbers candidate resume profile is active. You can now search verified companies, "
            "apply with escrow-protected deposits, and track every stage from your Candidate Dashboard."
        ),
        event_type="candidate_registered",
        notification_title="Welcome to Jobbers!",
        link_path="/dashboard",
    )
    db.commit()

    token = create_access_token(user.id, user.role, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(db, user)}


@router.post("/register/recruiter", status_code=status.HTTP_201_CREATED)
def register_recruiter(body: RecruiterRegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == body.email.lower()).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    plan = db.query(MembershipPlan).filter(MembershipPlan.slug == "startup-employer").first()
    now = datetime.now(timezone.utc)

    user = User(
        email=body.email.lower(),
        password_hash=hash_password(body.password),
        role="recruiter",
        full_name=body.full_name.strip(),
        credits_balance=plan.monthly_credits if plan else 15,
    )
    db.add(user)
    db.flush()

    if plan:
        db.add(
            UserMembership(
                user_id=user.id,
                plan_id=plan.id,
                status="active",
                started_at=now,
                expires_at=now + timedelta(days=30),
            )
        )

    office_locs = body.office_locations or [body.primary_location]
    company = CompanyProfile(
        user_id=user.id,
        slug=unique_slug(db, CompanyProfile, body.company_name),
        company_name=body.company_name.strip(),
        tagline=body.tagline.strip() or f"Hiring across {', '.join(body.hiring_departments[:3])}",
        overview=body.overview.strip() or f"{body.company_name} is a {body.company_type} organization in {body.industry}.",
        industry=body.industry.strip(),
        company_type=body.company_type,
        company_size=body.company_size,
        website=body.website.strip(),
        gst_number=body.gst_number.strip(),
        hiring_departments=[d.strip() for d in body.hiring_departments if d.strip()],
        office_locations=office_locs,
        primary_location=body.primary_location.strip(),
        hiring_process=["Application Review", "Technical Interview", "HR Interview", "Offer & Onboarding"],
        company_credits=plan.monthly_credits if plan else 15,
        client_workspaces=["Internal Hiring"],
        membership_tier_slug=plan.slug if plan else "startup-employer",
        is_verified=True,
    )
    db.add(company)
    db.flush()
    user.company_id = company.id
    db.flush()

    rec_slug = _recommended_company_plan_slug(body.company_size, body.company_type)
    rec_plan = db.query(MembershipPlan).filter(MembershipPlan.slug == rec_slug).first()

    dispatch_workflow_email(
        db,
        recipient_email=user.email,
        recipient_user_id=user.id,
        subject=f"Welcome to Jobbers — {company.company_name} Employer Workspace Ready",
        body_text=(
            f"Hi {user.full_name},\n\n"
            f"Your employer workspace for {company.company_name} started on the Free Startup Employer tier (INR 0). "
            f"Based on your size ({body.company_size}), the recommended plan is '{rec_plan.name if rec_plan else 'Startup Employer'}' "
            f"(optional upgrade only after simulated checkout confirmation)."
        ),
        event_type="recruiter_registered",
        notification_title=f"{company.company_name} Workspace Ready",
        link_path="/plans",
    )
    db.commit()

    token = create_access_token(user.id, user.role, user.email)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _serialize_user(db, user),
        "recommended_plan": (
            {
                "id": rec_plan.id,
                "slug": rec_plan.slug,
                "name": rec_plan.name,
                "price_inr": rec_plan.price_inr,
                "pricing_note": rec_plan.pricing_note,
            }
            if rec_plan
            else None
        ),
    }


@router.post("/login")
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == body.email.strip().lower()).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    token = create_access_token(user.id, user.role, user.email)
    return {"access_token": token, "token_type": "bearer", "user": _serialize_user(db, user)}


@router.post("/forgot-password")
def forgot_password(body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email_norm = body.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email_norm).first()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=404,
            detail=f"No registered account found for '{email_norm}'. Please register first or verify the email.",
        )

    smtp_ready = bool((settings.SMTP_HOST and settings.SMTP_USER) or settings.RESEND_API_KEY)
    sender_email = (
        settings.SMTP_USER
        if (not settings.SMTP_FROM or settings.SMTP_FROM.strip() == "noreply@jobbers.local")
        else settings.SMTP_FROM.strip()
    ) or "in-app-outbox"

    now = datetime.now(timezone.utc)
    # Invalidate any prior unused reset OTPs for this account
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})

    code = f"{secrets.randbelow(900000) + 100000}"
    token_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()
    reset_row = PasswordResetToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=now + timedelta(minutes=15),
    )
    db.add(reset_row)
    db.flush()

    frontend_base = (settings.FRONTEND_URL or "http://localhost:5173").rstrip("/")
    reset_link = f"{frontend_base}/auth?mode=reset&email={quote_plus(user.email)}&code={code}"
    outbox = dispatch_workflow_email(
        db,
        recipient_email=user.email,
        recipient_user_id=user.id,
        subject="Jobbers Password Reset OTP",
        body_text=(
            f"Hi {user.full_name},\n\n"
            f"Your 6-digit password reset OTP is: {code}\n"
            f"This OTP expires in 15 minutes.\n\n"
            f"Direct reset link: {reset_link}\n\n"
            "If you did not request this reset, you can safely ignore this message."
        ),
        event_type="password_reset",
        notification_title="Password Reset OTP Sent",
        link_path=f"/auth?mode=reset&email={quote_plus(user.email)}",
    )
    db.commit()

    if outbox.delivery_status == "failed":
        raise HTTPException(
            status_code=502,
            detail=f"Could not send OTP via SMTP: {outbox.delivery_error or 'SMTP delivery failed'}",
        )

    return {
        "message": (
            f"6-digit reset OTP sent from {sender_email} to {user.email}."
            if outbox.delivery_status == "sent"
            else f"6-digit reset OTP created for {user.email} (saved to Email Outbox; SMTP not configured)."
        ),
        "email": user.email,
        "delivery_status": outbox.delivery_status,
        "smtp_configured": smtp_ready,
    }


@router.post("/reset-password")
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    email_norm = body.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email_norm).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="Invalid email or reset code")

    code_hash = hashlib.sha256(body.code.strip().encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    token_row = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.token_hash == code_hash,
            PasswordResetToken.used_at.is_(None),
        )
        .order_by(PasswordResetToken.id.desc())
        .first()
    )
    if not token_row:
        raise HTTPException(status_code=400, detail="Invalid or already used reset code")

    exp = token_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=400, detail="Reset code has expired. Request a new code.")

    user.password_hash = hash_password(body.new_password)
    token_row.used_at = now
    dispatch_workflow_email(
        db,
        recipient_email=user.email,
        recipient_user_id=user.id,
        subject="Jobbers Password Changed Successfully",
        body_text=(
            f"Hi {user.full_name},\n\n"
            "Your Jobbers account password has been updated. You can now sign in with your new password."
        ),
        event_type="password_reset_completed",
        notification_title="Password Updated",
        link_path="/auth",
    )
    db.commit()
    return {"message": "Password reset successfully. You can now sign in with your new password."}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user(db, current_user)
