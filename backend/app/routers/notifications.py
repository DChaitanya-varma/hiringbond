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
            "delivery_status": e.delivery_status,
            "delivery_error": e.delivery_error,
            "related_type": e.related_type,
            "related_id": e.related_id,
            "link_path": e.link_path,
            "sent_at": e.sent_at,
        }
        for e in emails
    ]


@router.delete("/outbox/{outbox_id}")
def delete_outbox_message(
    outbox_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(EmailOutbox).filter(EmailOutbox.id == outbox_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Outbox message not found")
    if current_user.role != "admin" and row.recipient_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot remove another user's outbox message")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": outbox_id}


@router.post("/outbox/clear")
def clear_email_outbox(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Manually clears all outbox messages visible to the signed-in user and marks their alerts read."""
    query = db.query(EmailOutbox)
    if current_user.role != "admin":
        query = query.filter(EmailOutbox.recipient_user_id == current_user.id)
    cleared_count = query.delete(synchronize_session=False)
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read.is_(False),
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"cleared_count": cleared_count}


@router.post("/clear-read")
def clear_read_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Removes read notifications for the signed-in user."""
    cleared_count = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(True))
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"cleared_count": cleared_count}


@router.post("/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updated = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"marked_read": updated}
