from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import Application, Interview, User
from app.schemas.common import InterviewCreateRequest
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import advance_application_stage, get_user_company


router = APIRouter(prefix="/interviews", tags=["Interview Scheduling Workflow"])


def _serialize_interview(iv: Interview) -> dict:
    return {
        "id": iv.id,
        "application_id": iv.application_id,
        "job_id": iv.job_id,
        "job_title": iv.application.job.title if iv.application else "",
        "company_name": iv.application.job.company.company_name if iv.application else "",
        "candidate_name": iv.application.candidate.user.full_name if iv.application else "",
        "round_type": iv.round_type,
        "scheduled_at": iv.scheduled_at,
        "duration_minutes": iv.duration_minutes,
        "meeting_link_or_location": iv.meeting_link_or_location,
        "interviewer_name": iv.interviewer_name,
        "notes": iv.notes,
        "status": iv.status,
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
        scheduled_at=body.scheduled_at,
        duration_minutes=body.duration_minutes,
        meeting_link_or_location=body.meeting_link_or_location.strip(),
        interviewer_name=body.interviewer_name.strip(),
        notes=body.notes.strip(),
        status="scheduled",
    )
    db.add(interview)

    advance_application_stage(
        db,
        app,
        new_stage=body.round_type,
        actor_role=current_user.role,
        note=f"{body.round_type} scheduled for {body.scheduled_at.isoformat()}",
    )

    candidate_user = app.candidate.user
    dispatch_workflow_email(
        db,
        recipient_email=candidate_user.email,
        recipient_user_id=candidate_user.id,
        subject=f"Interview Invitation: {body.round_type} — {app.job.title} ({app.job.company.company_name})",
        body_text=(
            f"Hi {candidate_user.full_name},\n\n"
            f"You have been invited to a {body.round_type} for '{app.job.title}' at {app.job.company.company_name}.\n"
            f"Date & Time: {body.scheduled_at.isoformat()}\n"
            f"Duration: {body.duration_minutes} minutes\n"
            f"Link / Location: {body.meeting_link_or_location}\n"
            f"Interviewer: {body.interviewer_name}\n"
            f"{('Notes: ' + body.notes) if body.notes else ''}"
        ),
        event_type="interview_scheduled",
        notification_title=f"{body.round_type} Scheduled",
        link_path="/dashboard",
    )
    db.commit()
    db.refresh(interview)
    return _serialize_interview(interview)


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
