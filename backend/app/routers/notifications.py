from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.entities import EmailOutbox, Notification, User


router = APIRouter(prefix="/notifications", tags=["Notifications & Email Outbox"])


@router.get("")
def list_my_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": n.id,
            "title": n.title,
            "message": n.message,
            "event_type": n.event_type,
            "link_path": n.link_path,
            "is_read": n.is_read,
            "created_at": n.created_at,
        }
        for n in items
    ]


@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    n = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == current_user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    db.commit()
    return {"id": n.id, "is_read": True}


@router.get("/outbox")
def list_email_outbox(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(EmailOutbox)
    if current_user.role != "admin":
        query = query.filter(EmailOutbox.recipient_user_id == current_user.id)
    emails = query.order_by(EmailOutbox.sent_at.desc()).limit(50).all()
    return [
        {
            "id": e.id,
            "recipient_email": e.recipient_email,
            "subject": e.subject,
            "body_text": e.body_text,
            "body_html": e.body_html,
            "event_type": e.event_type,
            "delivery_mode": e.delivery_mode,
            "sent_at": e.sent_at,
        }
        for e in emails
    ]
