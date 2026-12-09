from urllib.parse import quote_plus
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import Application, Interview, User
from app.schemas.common import InterviewCreateRequest, InterviewRespondRequest, InterviewUpdateRequest
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import advance_application_stage, get_user_company


router = APIRouter(prefix="/interviews", tags=["Interview Scheduling Workflow"])


def _build_maps_url(interview_mode: str, location: str) -> str:
    if (interview_mode or "online") == "offline" and (location or "").strip():
        return f"https://www.google.com/maps/search/?api=1&query={quote_plus(location.strip())}"
    return ""


def _serialize_interview(iv: Interview) -> dict:
    mode = getattr(iv, "interview_mode", "online") or "online"
    return {
        "id": iv.id,
        "application_id": iv.application_id,
        "job_id": iv.job_id,
        "job_slug": iv.application.job.slug if iv.application else "",
        "job_title": iv.application.job.title if iv.application else "",
        "company_name": iv.application.job.company.company_name if iv.application else "",
        "candidate_name": iv.application.candidate.user.full_name if iv.application else "",
        "candidate_slug": iv.application.candidate.slug if iv.application else "",
        "round_type": iv.round_type,
        "interview_mode": mode,
        "maps_url": _build_maps_url(mode, iv.meeting_link_or_location),
        "scheduled_at": iv.scheduled_at,
        "duration_minutes": iv.duration_minutes,
        "meeting_link_or_location": iv.meeting_link_or_location,
        "interviewer_name": iv.interviewer_name,
        "notes": iv.notes,
        "status": iv.status,
        "candidate_response": iv.candidate_response,
        "reschedule_reason": iv.reschedule_reason,
        "feedback": iv.feedback,
        "interview_score": iv.interview_score,
        "created_at": iv.created_at,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def schedule_interview(
    body: InterviewCreateRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    app = db.query(Application).filter(Application.id == body.application_id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    if current_user.role != "admin":
        comp = get_user_company(db, current_user)
        if not comp or app.job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot schedule interview for another company's job")

    interview = Interview(
        application_id=app.id,
        job_id=app.job_id,
        company_id=app.job.company_id,
        candidate_user_id=app.candidate.user_id,
        round_type=body.round_type,
        interview_mode=body.interview_mode,
        scheduled_at=body.scheduled_at,
        duration_minutes=body.duration_minutes,
        meeting_link_or_location=body.meeting_link_or_location.strip(),
        interviewer_name=body.interviewer_name.strip(),
        notes=body.notes.strip(),
        status="scheduled",
        candidate_response="pending",
    )
    db.add(interview)

    advance_application_stage(
        db,
        app,
        new_stage=body.round_type,
        actor_role=current_user.role,
        note=f"{body.round_type} ({body.interview_mode}) scheduled for {body.scheduled_at.isoformat()}",
    )

    candidate_user = app.candidate.user
    maps_url = _build_maps_url(body.interview_mode, body.meeting_link_or_location)
    loc_label = "Venue Address" if body.interview_mode == "offline" else "Meeting Link"
    dispatch_workflow_email(
        db,
        recipient_email=candidate_user.email,
        recipient_user_id=candidate_user.id,
        subject=f"Interview Invitation ({body.interview_mode.title()}): {body.round_type} · {app.job.title} ({app.job.company.company_name})",
        body_text=(
            f"Hi {candidate_user.full_name},\n\n"
            f"You have been invited to an {body.interview_mode.title()} {body.round_type} for '{app.job.title}' at {app.job.company.company_name}.\n"
            f"Date & Time: {body.scheduled_at.isoformat()}\n"
            f"Duration: {body.duration_minutes} minutes\n"
            f"{loc_label}: {body.meeting_link_or_location}\n"
            f"{('Google Maps Directions: ' + maps_url + chr(10)) if maps_url else ''}"
            f"Interviewer: {body.interviewer_name}\n"
            f"{('Notes: ' + body.notes) if body.notes else ''}\n\n"
            "Please confirm availability or request a reschedule from your Candidate Dashboard."
        ),
        event_type="interview_scheduled",
        notification_title=f"{body.round_type} Scheduled",
        link_path="/dashboard",
        related_type="job",
        related_id=app.job_id,
    )
    db.commit()
    db.refresh(interview)
    return _serialize_interview(interview)


@router.post("/{interview_id}/respond")
def candidate_respond_to_interview(
    interview_id: int,
    body: InterviewRespondRequest,
    current_user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if iv.candidate_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot respond to another candidate's interview")
    if iv.status in ("cancelled", "completed"):
        raise HTTPException(status_code=400, detail=f"Interview is already {iv.status}")

    iv.candidate_response = body.candidate_response
    iv.reschedule_reason = body.reschedule_reason.strip()

    company_user = iv.application.job.company.user
    dispatch_workflow_email(
        db,
        recipient_email=company_user.email,
        recipient_user_id=company_user.id,
        subject=(
            f"Interview {'Confirmed' if body.candidate_response == 'confirmed' else 'Reschedule Requested'}: "
            f"{current_user.full_name} ({iv.application.job.title})"
        ),
        body_text=(
            f"Candidate {current_user.full_name} responded '{body.candidate_response}' for {iv.round_type} "
            f"({iv.application.job.title}).\n"
            f"{('Reason / Preferred Slots: ' + iv.reschedule_reason) if iv.reschedule_reason else ''}"
        ),
        event_type="interview_candidate_response",
        notification_title=f"Interview {body.candidate_response.replace('_', ' ').title()}",
        link_path="/dashboard",
        related_type="candidate",
        related_id=iv.application.candidate_id,
    )
    db.commit()
    db.refresh(iv)
    return _serialize_interview(iv)


@router.patch("/{interview_id}")
def update_interview_by_recruiter(
    interview_id: int,
    body: InterviewUpdateRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    iv = db.query(Interview).filter(Interview.id == interview_id).first()
    if not iv:
        raise HTTPException(status_code=404, detail="Interview not found")
    if current_user.role != "admin":
        comp = get_user_company(db, current_user)
        if not comp or iv.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot manage another company's interview")

    updates = body.model_dump(exclude_unset=True)
    rescheduled = "scheduled_at" in updates or updates.get("status") == "rescheduled"
    for key, val in updates.items():
        setattr(iv, key, val)

    if rescheduled:
        if updates.get("status") is None:
            iv.status = "rescheduled"
        iv.candidate_response = "pending"
        iv.reschedule_reason = ""

    candidate_user = iv.application.candidate.user
    mode = getattr(iv, "interview_mode", "online") or "online"
    maps_url = _build_maps_url(mode, iv.meeting_link_or_location)
    dispatch_workflow_email(
        db,
        recipient_email=candidate_user.email,
        recipient_user_id=candidate_user.id,
        subject=f"Interview Updated ({iv.status.upper()}): {iv.round_type} · {iv.application.job.title}",
        body_text=(
            f"Hi {candidate_user.full_name},\n\n"
            f"Your {mode.title()} {iv.round_type} for '{iv.application.job.title}' is now '{iv.status}'.\n"
            f"Scheduled Time: {iv.scheduled_at.isoformat()}\n"
            f"Link / Location: {iv.meeting_link_or_location}\n"
            f"{('Google Maps: ' + maps_url + chr(10)) if maps_url else ''}"
            f"{('Feedback: ' + iv.feedback) if iv.feedback else ''}"
        ),
        event_type="interview_updated",
        notification_title=f"Interview {iv.status.title()}: {iv.round_type}",
        link_path="/dashboard",
        related_type="job",
        related_id=iv.job_id,
    )
    db.commit()
    db.refresh(iv)
    return _serialize_interview(iv)


@router.get("/mine")
def list_my_interviews(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(Interview)
    if current_user.role == "candidate":
        query = query.filter(Interview.candidate_user_id == current_user.id)
    elif current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp:
            return []
        query = query.filter(Interview.company_id == comp.id)
    items = query.order_by(Interview.scheduled_at.asc()).all()
    return [_serialize_interview(iv) for iv in items]
