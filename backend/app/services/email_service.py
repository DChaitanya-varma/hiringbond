import html
import smtplib
from email.message import EmailMessage
import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import EmailOutbox, Notification


def _send_via_smtp(recipient_email: str, subject: str, body_text: str, body_html: str) -> bool:
    if not settings.SMTP_HOST or not settings.SMTP_USER:
        return False
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM
    msg["To"] = recipient_email
    msg.set_content(body_text)
    msg.add_alternative(body_html, subtype="html")
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=8) as server:
            server.starttls()
            if settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception:
        return False


def _send_via_resend(recipient_email: str, subject: str, body_text: str, body_html: str) -> bool:
    if not settings.RESEND_API_KEY:
        return False
    try:
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={
                "from": settings.SMTP_FROM,
                "to": [recipient_email],
                "subject": subject,
                "html": body_html,
                "text": body_text,
            },
            timeout=8.0,
        )
        return resp.status_code in (200, 201)
    except Exception:
        return False


def dispatch_workflow_email(
    db: Session,
    *,
    recipient_email: str,
    subject: str,
    body_text: str,
    event_type: str,
    recipient_user_id: int | None = None,
    notification_title: str | None = None,
    link_path: str = "/dashboard",
) -> EmailOutbox:
    safe_body = html.escape(body_text).replace("\n", "<br/>")
    body_html = (
        f"<div style='font-family:Inter,Arial,sans-serif;padding:20px;color:#0f172a'>"
        f"<h2 style='margin:0 0 12px;color:#0f172a'>{html.escape(subject)}</h2>"
        f"<p style='line-height:1.6'>{safe_body}</p>"
        f"<hr style='border:none;border-top:1px solid #e2e8f0;margin:16px 0'/>"
        f"<small style='color:#64748b'>Jobbers Trusted Hiring Marketplace · Event: {html.escape(event_type)}</small>"
        f"</div>"
    )

    delivery_mode = "in_app_outbox"
    if _send_via_resend(recipient_email, subject, body_text, body_html):
        delivery_mode = "resend"
    elif _send_via_smtp(recipient_email, subject, body_text, body_html):
        delivery_mode = "smtp"

    outbox = EmailOutbox(
        recipient_email=recipient_email,
        recipient_user_id=recipient_user_id,
        subject=subject,
        body_html=body_html,
        body_text=body_text,
        event_type=event_type,
        delivery_mode=delivery_mode,
    )
    db.add(outbox)

    if recipient_user_id is not None:
        db.add(
            Notification(
                user_id=recipient_user_id,
                title=notification_title or subject,
                message=body_text,
                event_type=event_type,
                link_path=link_path,
            )
        )

    db.flush()
    return outbox
