from datetime import datetime, timedelta, timezone
import re
import secrets
from sqlalchemy.orm import Session

from app.models.entities import (
    Application,
    CandidateProfile,
    CompanyProfile,
    DepositEscrow,
    Interview,
    JobPosting,
    MembershipPlan,
    PaymentOrder,
    User,
    UserMembership,
)
from app.services.email_service import dispatch_workflow_email


PIPELINE_STAGES = [
    "Pending Payment",
    "Applied",
    "Under Review",
    "Shortlisted",
    "Technical Interview",
    "HR Interview",
    "Selected",
    "Rejected",
    "Joined",
    "Withdrawn",
]

ACTIVE_REVIEW_STAGES = {"Applied", "Under Review", "Shortlisted", "Technical Interview", "HR Interview"}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned or "item"


def unique_slug(db: Session, model_cls, base_text: str) -> str:
    base = slugify(base_text)[:120]
    candidate = base
    idx = 1
    while db.query(model_cls).filter(model_cls.slug == candidate).first() is not None:
        idx += 1
        candidate = f"{base}-{idx}"
    return candidate


def get_user_company(db: Session, user: User) -> CompanyProfile | None:
    if user.company_profile:
        return user.company_profile
    if user.company_id:
        return db.query(CompanyProfile).filter(CompanyProfile.id == user.company_id).first()
    return None


def compute_candidate_completion(profile: CandidateProfile) -> int:
    score = 20
    if (profile.headline or "").strip():
        score += 10
    if (profile.summary or "").strip():
        score += 10
    if (profile.education or "").strip():
        score += 10
    if len(profile.skills or []) >= 3:
        score += 10
    if (profile.resume_url or "").strip():
        score += 15
    if (profile.linkedin_url or "").strip() or (profile.github_url or "").strip() or (profile.portfolio_url or "").strip():
        score += 10
    if len(profile.certifications or []) >= 1:
        score += 5
    if len(profile.projects or []) >= 1:
        score += 10
    return min(100, score)


def create_qr_payment_order(
    db: Session,
    *,
    user: User,
    purpose: str,
    reference_id: int,
    amount_inr: int,
    metadata: dict | None = None,
) -> PaymentOrder:
    order_code = f"RZP_SIM_{secrets.token_hex(4).upper()}"
    qr_payload = (
        f"upi://pay?pa=jobbers.escrow@razorpay&pn=Jobbers%20Trusted%20Marketplace"
        f"&am={amount_inr}&cu=INR&tr={order_code}&tn={purpose}"
    )
    order = PaymentOrder(
        order_code=order_code,
        user_id=user.id,
        purpose=purpose,
        reference_id=reference_id,
        amount_inr=amount_inr,
        currency="INR",
        qr_payload=qr_payload,
        status="pending",
        metadata_json=metadata or {},
    )
    db.add(order)
    db.flush()
    return order


def complete_qr_payment_order(db: Session, order: PaymentOrder, user: User) -> dict:
    if order.status in ("paid", "held_in_escrow"):
        return {"order": order, "message": "Payment already completed"}

    now = utcnow()
    order.paid_at = now

    if order.purpose == "membership_plan":
        plan = db.query(MembershipPlan).filter(MembershipPlan.id == order.reference_id).first()
        if not plan:
            raise ValueError("Referenced membership plan not found")
        order.status = "paid"

        db.query(UserMembership).filter(
            UserMembership.user_id == user.id, UserMembership.status == "active"
        ).update({"status": "expired"})

        membership = UserMembership(
            user_id=user.id,
            plan_id=plan.id,
            status="active",
            started_at=now,
            expires_at=now + timedelta(days=30),
        )
        db.add(membership)
        user.credits_balance += plan.monthly_credits

        if user.role == "candidate" and user.candidate_profile:
            user.candidate_profile.membership_tier_slug = plan.slug
            user.candidate_profile.is_featured = plan.is_featured_tier
        elif user.role == "recruiter":
            comp = get_user_company(db, user)
            if comp:
                comp.membership_tier_slug = plan.slug
                comp.is_featured = plan.is_featured_tier
                comp.company_credits += plan.monthly_credits

        dispatch_workflow_email(
            db,
            recipient_email=user.email,
            recipient_user_id=user.id,
            subject=f"[Simulated Demo] Membership Activated: {plan.name}",
            body_text=(
                f"Hi {user.full_name},\n\n"
                f"Your simulated demo checkout ({order.order_code}) for INR {order.amount_inr} is confirmed (no real money charged).\n"
                f"Plan: {plan.name} ({plan.badge_label})\n"
                f"Monthly AI Allowance Added: +{plan.monthly_credits} credits."
            ),
            event_type="membership_activated",
            notification_title=f"{plan.name} Activated (Demo)",
            link_path="/dashboard",
        )
        db.flush()
        return {"order": order, "plan": plan.slug, "credits_balance": user.credits_balance}

    if order.purpose == "credit_topup":
        credits_added = int(order.metadata_json.get("credits", 25))
        order.status = "paid"
        if user.role == "recruiter":
            comp = get_user_company(db, user)
            if comp:
                comp.company_credits += credits_added
        else:
            user.credits_balance += credits_added
        dispatch_workflow_email(
            db,
            recipient_email=user.email,
            recipient_user_id=user.id,
            subject=f"[Simulated Demo] AI Credits Added (+{credits_added} Credits)",
            body_text=(
                f"Hi {user.full_name},\n\n"
                f"Simulated demo checkout {order.order_code} of INR {order.amount_inr} succeeded (no real money charged).\n"
                f"{credits_added} AI tool credits added to your workspace."
            ),
            event_type="credit_topup",
            notification_title="AI Credits Added (Demo)",
            link_path="/dashboard",
        )
        db.flush()
        return {"order": order, "credits_balance": user.credits_balance}

    if order.purpose == "job_deposit":
        order.status = "held_in_escrow"
        application = db.query(Application).filter(Application.id == order.reference_id).first()
        if application:
            if application.status == "Pending Payment":
                application.status = "Applied"
                history = list(application.stage_history or [])
                history.append(
                    {
                        "stage": "Applied",
                        "actor_role": "candidate",
                        "note": f"Simulated deposit confirmed ({order.order_code}); application submitted.",
                        "timestamp": now.isoformat(),
                    }
                )
                application.stage_history = history
            escrow = db.query(DepositEscrow).filter(DepositEscrow.application_id == application.id).first()
            if escrow:
                escrow.payment_order_id = order.id
                escrow.escrow_status = "held"
            dispatch_workflow_email(
                db,
                recipient_email=user.email,
                recipient_user_id=user.id,
                subject=f"[Simulated Deposit Workflow] Application Confirmed: {application.job.title} ({order.order_code})",
                body_text=(
                    f"Hi {user.full_name},\n\n"
                    f"Your simulated one-time job application deposit of INR {order.amount_inr} is recorded (no real money charged).\n"
                    f"Application Status: Applied to '{application.job.title}' at {application.job.company.company_name}."
                ),
                event_type="deposit_held",
                notification_title=f"Applied: {application.job.title}",
                link_path=f"/jobs/{application.job.slug}",
                related_type="job",
                related_id=application.job_id,
            )
            dispatch_workflow_email(
                db,
                recipient_email=application.job.company.user.email,
                recipient_user_id=application.job.company.user_id,
                subject=f"New Applicant ({application.ai_match_score}% Match): {user.full_name} for {application.job.title}",
                body_text=(
                    f"Candidate {user.full_name} completed application for '{application.job.title}'.\n"
                    f"AI Fit Summary: {application.ai_match_summary}"
                ),
                event_type="new_application",
                notification_title=f"New Applicant for {application.job.title}",
                link_path=f"/candidates/{application.candidate.slug}",
                related_type="candidate",
                related_id=application.candidate_id,
            )
        db.flush()
        return {"order": order, "escrow_status": "held", "application_status": application.status if application else None}

    order.status = "paid"
    db.flush()
    return {"order": order}


def refund_escrow(
    db: Session,
    escrow: DepositEscrow,
    *,
    reason: str,
    trigger_rule: str,
    ai_eval: dict | None = None,
) -> DepositEscrow:
    if escrow.escrow_status == "refunded":
        return escrow

    now = utcnow()
    escrow.escrow_status = "refunded"
    escrow.refund_reason = reason
    escrow.refund_trigger_rule = trigger_rule
    if ai_eval:
        escrow.ai_refund_evaluation = ai_eval
    escrow.released_at = now

    if escrow.payment_order_id:
        order = db.query(PaymentOrder).filter(PaymentOrder.id == escrow.payment_order_id).first()
        if order:
            order.status = "refunded"

    candidate_user = db.query(User).filter(User.id == escrow.candidate_user_id).first()
    job = db.query(JobPosting).filter(JobPosting.id == escrow.job_id).first()
    if candidate_user:
        dispatch_workflow_email(
            db,
            recipient_email=candidate_user.email,
            recipient_user_id=candidate_user.id,
            subject=f"Refund Processed: INR {escrow.amount_inr} Returned",
            body_text=(
                f"Hi {candidate_user.full_name},\n\n"
                f"Good news! Your refundable deposit of INR {escrow.amount_inr} for "
                f"'{job.title if job else 'Job Application'}' has been released back to you.\n"
                f"Trigger Rule: {trigger_rule}\n"
                f"Details: {reason}"
            ),
            event_type="deposit_refunded",
            notification_title=f"INR {escrow.amount_inr} Deposit Refunded",
            link_path=f"/jobs/{job.slug}" if job else "/dashboard",
            related_type="application",
            related_id=escrow.application_id,
        )
    db.flush()
    return escrow


def advance_application_stage(
    db: Session,
    application: Application,
    *,
    new_stage: str,
    actor_role: str,
    note: str = "",
) -> Application:
    if new_stage not in PIPELINE_STAGES:
        raise ValueError(f"Invalid pipeline stage: {new_stage}")
    if new_stage == "Pending Payment":
        raise ValueError("Cannot manually move an application to Pending Payment.")

    if actor_role in ("recruiter", "admin"):
        if new_stage == "Selected":
            has_completed_iv = (
                db.query(Interview)
                .filter(Interview.application_id == application.id, Interview.status == "completed")
                .first()
                is not None
            )
            if not has_completed_iv:
                raise ValueError(
                    "Selected outcome requires completing a Technical or HR Interview first."
                )
        elif new_stage == "Rejected":
            has_completed_iv = (
                db.query(Interview)
                .filter(Interview.application_id == application.id, Interview.status == "completed")
                .first()
                is not None
            )
            allowed_pre_iv = {"Under Review", "Shortlisted", "Technical Interview", "HR Interview"}
            if application.status not in allowed_pre_iv and not has_completed_iv:
                raise ValueError(
                    "Complete Under Review or an interview before rejecting an application."
                )
        elif new_stage == "Joined" and application.status != "Selected":
            raise ValueError("Candidate must reach Selected before confirming Joined.")

    now = utcnow()
    application.status = new_stage
    history = list(application.stage_history or [])
    history.append(
        {
            "stage": new_stage,
            "actor_role": actor_role,
            "note": note,
            "timestamp": now.isoformat(),
        }
    )
    application.stage_history = history
    if actor_role in ("recruiter", "admin"):
        application.last_company_action_at = now
        buffer_hours = application.job.response_buffer_hours if application.job else 72
        application.response_deadline_at = now + timedelta(hours=buffer_hours)

    candidate_user = application.candidate.user if application.candidate else None
    job = application.job

    if application.escrow and application.escrow.escrow_status == "held":
        if new_stage == "Rejected":
            refund_escrow(
                db,
                application.escrow,
                reason="Automatic full refund issued because the candidate was not selected.",
                trigger_rule="candidate_rejected",
            )
        elif new_stage == "Joined":
            refund_escrow(
                db,
                application.escrow,
                reason="Automatic full refund issued upon successful candidate onboarding completion.",
                trigger_rule="candidate_onboarded",
            )

    if candidate_user and job:
        dispatch_workflow_email(
            db,
            recipient_email=candidate_user.email,
            recipient_user_id=candidate_user.id,
            subject=f"Application Update: {job.title} — {new_stage}",
            body_text=(
                f"Hi {candidate_user.full_name},\n\n"
                f"Your application for '{job.title}' at {job.company.company_name} moved to stage: {new_stage}.\n"
                f"{('Note: ' + note) if note else ''}"
            ),
            event_type="application_stage_updated",
            notification_title=f"{job.title}: {new_stage}",
            link_path=f"/jobs/{job.slug}",
            related_type="job",
            related_id=job.id,
        )

    db.flush()
    return application


def check_and_process_sla_refunds(db: Session, company_id: int | None = None) -> list[DepositEscrow]:
    now = utcnow()
    query = (
        db.query(DepositEscrow)
        .join(Application, DepositEscrow.application_id == Application.id)
        .filter(DepositEscrow.escrow_status == "held")
    )
    if company_id is not None:
        query = query.filter(DepositEscrow.company_id == company_id)

    refunded_items: list[DepositEscrow] = []
    for escrow in query.all():
        app = escrow.application
        if not app or app.status not in ("Applied", "Under Review"):
            continue
        deadline = app.response_deadline_at
        if deadline is not None:
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            if now > deadline:
                refund_escrow(
                    db,
                    escrow,
                    reason="Automatic refund triggered because company exceeded the configured response buffer time.",
                    trigger_rule="company_response_buffer_exceeded",
                )
                refunded_items.append(escrow)
    db.flush()
    return refunded_items
