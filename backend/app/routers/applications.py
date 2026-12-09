from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import (
    Application,
    DepositEscrow,
    JobPosting,
    User,
    WithdrawalRequest,
)
from app.schemas.common import ApplyJobRequest, StageUpdateRequest, WithdrawApplicationRequest
from app.services.ai_service import compute_candidate_match, evaluate_refund_request
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import (
    advance_application_stage,
    create_qr_payment_order,
    get_user_company,
    refund_escrow,
)


router = APIRouter(prefix="/applications", tags=["Applications & Hiring Pipeline Workflow"])


def serialize_application(app: Application, include_candidate: bool = True) -> dict:
    job = app.job
    esc = app.escrow
    data = {
        "id": app.id,
        "job_id": app.job_id,
        "job_slug": job.slug,
        "job_title": job.title,
        "company_name": job.company.company_name,
        "company_slug": job.company.slug,
        "location": job.location,
        "work_mode": job.work_mode,
        "deposit_amount_inr": job.deposit_amount_inr,
        "response_buffer_hours": job.response_buffer_hours,
        "status": app.status,
        "cover_note": app.cover_note,
        "resume_url": app.resume_url,
        "ai_match_score": app.ai_match_score,
        "ai_match_summary": app.ai_match_summary,
        "stage_history": app.stage_history,
        "response_deadline_at": app.response_deadline_at,
        "created_at": app.created_at,
        "updated_at": app.updated_at,
        "escrow": (
            {
                "id": esc.id,
                "amount_inr": esc.amount_inr,
                "escrow_status": esc.escrow_status,
                "refund_reason": esc.refund_reason,
                "refund_trigger_rule": esc.refund_trigger_rule,
                "released_at": esc.released_at,
            }
            if esc
            else None
        ),
        "interviews": [
            {
                "id": iv.id,
                "round_type": iv.round_type,
                "scheduled_at": iv.scheduled_at,
                "duration_minutes": iv.duration_minutes,
                "meeting_link_or_location": iv.meeting_link_or_location,
                "interviewer_name": iv.interviewer_name,
                "status": iv.status,
            }
            for iv in app.interviews
        ],
    }
    if include_candidate and app.candidate:
        c = app.candidate
        data["candidate"] = {
            "id": c.id,
            "slug": c.slug,
            "full_name": c.user.full_name,
            "headline": c.headline,
            "skills": c.skills,
            "experience_years": c.experience_years,
            "location": c.location,
            "is_verified": c.is_verified,
            "membership_tier_slug": c.membership_tier_slug,
        }
    return data


@router.post("/jobs/{job_id}/apply", status_code=status.HTTP_201_CREATED)
def apply_to_job(
    job_id: int,
    body: ApplyJobRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=400, detail="Candidate profile missing")

    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job or job.status != "open":
        raise HTTPException(status_code=400, detail="This job is not open for applications")

    existing = (
        db.query(Application)
        .filter(Application.job_id == job.id, Application.candidate_id == candidate.id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="You have already applied to this job")

    match = compute_candidate_match(candidate, job)
    now = datetime.now(timezone.utc)
    deadline = now + timedelta(hours=job.response_buffer_hours)

    application = Application(
        job_id=job.id,
        candidate_id=candidate.id,
        status="Applied",
        cover_note=body.cover_note.strip(),
        resume_url=body.resume_url.strip() or candidate.resume_url,
        ai_match_score=match["score"],
        ai_match_summary=match["summary"],
        stage_history=[
            {
                "stage": "Applied",
                "actor_role": "candidate",
                "note": f"Applied (AI Fit Score: {match['score']}%)",
                "timestamp": now.isoformat(),
            }
        ],
        last_company_action_at=now,
        response_deadline_at=deadline,
    )
    db.add(application)
    db.flush()

    payment_order = None
    if job.deposit_amount_inr > 0:
        payment_order = create_qr_payment_order(
            db,
            user=current_user,
            purpose="job_deposit",
            reference_id=application.id,
            amount_inr=job.deposit_amount_inr,
            metadata={"job_title": job.title, "company_name": job.company.company_name},
        )
        escrow = DepositEscrow(
            application_id=application.id,
            job_id=job.id,
            candidate_user_id=current_user.id,
            company_id=job.company_id,
            payment_order_id=payment_order.id,
            amount_inr=job.deposit_amount_inr,
            escrow_status="pending_payment",
        )
        db.add(escrow)

    dispatch_workflow_email(
        db,
        recipient_email=job.company.user.email,
        recipient_user_id=job.company.user_id,
        subject=f"New Applicant ({match['score']}% AI Match): {current_user.full_name} for {job.title}",
        body_text=(
            f"Candidate {current_user.full_name} applied to '{job.title}'.\n"
            f"AI Match Summary: {match['summary']}\n"
            f"Response Buffer SLA: {job.response_buffer_hours} hours."
        ),
        event_type="new_application",
        notification_title=f"New Applicant for {job.title}",
        link_path="/dashboard",
    )
    db.commit()
    db.refresh(application)

    return {
        "application": serialize_application(application, include_candidate=False),
        "requires_deposit_qr": payment_order is not None,
        "payment_order": (
            {
                "order_code": payment_order.order_code,
                "amount_inr": payment_order.amount_inr,
                "qr_payload": payment_order.qr_payload,
                "status": payment_order.status,
            }
            if payment_order
            else None
        ),
    }


@router.get("/mine")
def list_my_applications(
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        return []
    apps = (
        db.query(Application)
        .filter(Application.candidate_id == candidate.id)
        .order_by(Application.created_at.desc())
        .all()
    )
    return [serialize_application(a, include_candidate=False) for a in apps]


@router.post("/jobs/{job_id}/save")
def toggle_save_job(
    job_id: int,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = current_user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=400, detail="Candidate profile missing")
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    saved = list(candidate.saved_job_ids or [])
    if job_id in saved:
        saved.remove(job_id)
        is_saved = False
    else:
        saved.append(job_id)
        is_saved = True
    candidate.saved_job_ids = saved
    db.commit()
    return {"job_id": job_id, "saved": is_saved, "saved_job_ids": saved}


@router.get("/jobs/{job_id}/applicants")
def list_job_applicants(
    job_id: int,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    job = db.query(JobPosting).filter(JobPosting.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if current_user.role != "admin":
        comp = get_user_company(db, current_user)
        if not comp or job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot view applicants for another company's job")

    apps = (
        db.query(Application)
        .filter(Application.job_id == job_id)
        .order_by(Application.ai_match_score.desc(), Application.created_at.desc())
        .all()
    )
    return [serialize_application(a, include_candidate=True) for a in apps]


@router.post("/{application_id}/stage")
def update_application_stage(
    application_id: int,
    body: StageUpdateRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    if current_user.role != "admin":
        comp = get_user_company(db, current_user)
        if not comp or app.job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot update another company's applicant")

    try:
        advance_application_stage(db, app, new_stage=body.stage, actor_role=current_user.role, note=body.note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    db.commit()
    db.refresh(app)
    return serialize_application(app)


@router.post("/{application_id}/withdraw")
def withdraw_application(
    application_id: int,
    body: WithdrawApplicationRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    if not current_user.candidate_profile or app.candidate_id != current_user.candidate_profile.id:
        raise HTTPException(status_code=403, detail="Cannot withdraw another candidate's application")
    if app.status in ("Joined", "Rejected", "Withdrawn"):
        raise HTTPException(status_code=400, detail=f"Cannot withdraw from stage '{app.status}'")

    now = datetime.now(timezone.utc)
    last_action = app.last_company_action_at or app.created_at
    if last_action.tzinfo is None:
        last_action = last_action.replace(tzinfo=timezone.utc)
    hours_elapsed = (now - last_action).total_seconds() / 3600.0

    ai_eval = evaluate_refund_request(
        reason=body.reason,
        proof_text=body.proof_text,
        application_status=app.status,
        hours_since_last_action=hours_elapsed,
        response_buffer_hours=app.job.response_buffer_hours,
    )

    req = WithdrawalRequest(
        application_id=app.id,
        candidate_user_id=current_user.id,
        reason=body.reason.strip(),
        proof_text=body.proof_text.strip(),
        proof_document_url=body.proof_document_url.strip(),
        status="approved" if ai_eval["recommendation"] == "APPROVE_REFUND" else "pending",
        ai_evaluation=ai_eval,
    )
    db.add(req)

    advance_application_stage(
        db,
        app,
        new_stage="Withdrawn",
        actor_role="candidate",
        note=f"Withdrawn: {body.reason}",
    )

    if app.escrow and app.escrow.escrow_status == "held":
        if ai_eval["recommendation"] == "APPROVE_REFUND":
            refund_escrow(
                db,
                app.escrow,
                reason=f"Withdrawal approved ({ai_eval['rationale']})",
                trigger_rule=ai_eval["rule_matched"],
                ai_eval=ai_eval,
            )
        else:
            app.escrow.escrow_status = "refund_requested"
            app.escrow.ai_refund_evaluation = ai_eval

    db.commit()
    db.refresh(app)
    return {
        "application": serialize_application(app, include_candidate=False),
        "withdrawal_request": {
            "id": req.id,
            "status": req.status,
            "ai_evaluation": req.ai_evaluation,
        },
    }
