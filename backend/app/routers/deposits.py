from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import DepositEscrow, User, WithdrawalRequest
from app.schemas.common import WithdrawalContextRequest, WithdrawalDecisionRequest
from app.services.email_service import dispatch_workflow_email
from app.services.workflow_service import check_and_process_sla_refunds, get_user_company, refund_escrow


router = APIRouter(prefix="/deposits", tags=["Deposits, Escrow & Refund Rules"])


def _serialize_escrow(esc: DepositEscrow) -> dict:
    app = esc.application
    job = app.job if app else None
    return {
        "id": esc.id,
        "application_id": esc.application_id,
        "job_id": esc.job_id,
        "job_title": job.title if job else "",
        "company_name": job.company.company_name if job and job.company else "",
        "candidate_name": app.candidate.user.full_name if app and app.candidate else "",
        "application_status": app.status if app else "",
        "amount_inr": esc.amount_inr,
        "escrow_status": esc.escrow_status,
        "refund_reason": esc.refund_reason,
        "refund_trigger_rule": esc.refund_trigger_rule,
        "ai_refund_evaluation": esc.ai_refund_evaluation,
        "released_at": esc.released_at,
        "created_at": esc.created_at,
    }


@router.get("/escrows")
def list_escrows(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(DepositEscrow)
    if current_user.role == "candidate":
        query = query.filter(DepositEscrow.candidate_user_id == current_user.id)
    elif current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp:
            return []
        query = query.filter(DepositEscrow.company_id == comp.id)
    escrows = query.order_by(DepositEscrow.created_at.desc()).all()
    return [_serialize_escrow(e) for e in escrows]


@router.get("/withdrawals")
def list_withdrawal_requests(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(WithdrawalRequest)
    if current_user.role == "candidate":
        query = query.filter(WithdrawalRequest.candidate_user_id == current_user.id)
    elif current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp:
            return []
        company_id = comp.id
        reqs = [w for w in query.order_by(WithdrawalRequest.created_at.desc()).all() if w.application.job.company_id == company_id]
    else:
        reqs = query.order_by(WithdrawalRequest.created_at.desc()).all()

    return [
        {
            "id": w.id,
            "application_id": w.application_id,
            "job_title": w.application.job.title,
            "company_name": w.application.job.company.company_name,
            "candidate_name": w.application.candidate.user.full_name,
            "candidate_slug": w.application.candidate.slug,
            "reason": w.reason,
            "proof_text": w.proof_text,
            "status": w.status,
            "ai_evaluation": w.ai_evaluation,
            "company_context": w.company_context,
            "review_note": w.review_note,
            "escrow_status": w.application.escrow.escrow_status if w.application.escrow else None,
            "created_at": w.created_at,
        }
        for w in reqs
    ]


@router.post("/withdrawals/{withdrawal_id}/context")
def submit_company_withdrawal_context(
    withdrawal_id: int,
    body: WithdrawalContextRequest,
    current_user: User = Depends(require_roles("recruiter")),
    db: Session = Depends(get_db),
):
    req = db.query(WithdrawalRequest).filter(WithdrawalRequest.id == withdrawal_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Withdrawal request not found")
    comp = get_user_company(db, current_user)
    if not comp or req.application.job.company_id != comp.id:
        raise HTTPException(status_code=403, detail="Cannot comment on another company's withdrawal request")

    req.company_context = body.company_context.strip()
    admins = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).all()
    for adm in admins:
        dispatch_workflow_email(
            db,
            recipient_email=adm.email,
            recipient_user_id=adm.id,
            subject=f"Company Context Added: Withdrawal #{req.id} ({req.application.job.title})",
            body_text=f"{comp.company_name} added context for withdrawal #{req.id}: {req.company_context}",
            event_type="withdrawal_company_context",
            notification_title="Company Context Added to Withdrawal",
            link_path="/dashboard",
            related_type="withdrawal",
            related_id=req.id,
        )
    db.commit()
    return {"id": req.id, "company_context": req.company_context}


@router.post("/withdrawals/{withdrawal_id}/decide")
def decide_withdrawal_refund(
    withdrawal_id: int,
    body: WithdrawalDecisionRequest,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    req = db.query(WithdrawalRequest).filter(WithdrawalRequest.id == withdrawal_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Withdrawal request not found")

    req.status = body.decision
    req.reviewed_by_user_id = current_user.id
    req.review_note = body.review_note.strip()

    escrow = req.application.escrow
    if escrow and escrow.escrow_status != "refunded":
        if body.decision == "approved":
            refund_escrow(
                db,
                escrow,
                reason=body.review_note or f"Admin approved withdrawal request: {req.reason}",
                trigger_rule="admin_approved_withdrawal_proof",
                ai_eval=req.ai_evaluation,
            )
        else:
            escrow.escrow_status = "held"
            cand_user = req.application.candidate.user
            dispatch_workflow_email(
                db,
                recipient_email=cand_user.email,
                recipient_user_id=cand_user.id,
                subject=f"Withdrawal Proof Rejected by Admin: {req.application.job.title}",
                body_text=(
                    f"Hi {cand_user.full_name},\n\n"
                    f"Admin reviewed your withdrawal proof for '{req.application.job.title}' and did not approve a refund.\n"
                    f"Note: {req.review_note or 'Insufficient supporting proof.'}"
                ),
                event_type="withdrawal_rejected",
                notification_title="Withdrawal Refund Rejected",
                link_path="/dashboard",
                related_type="withdrawal",
                related_id=req.id,
            )

    db.commit()
    return {"id": req.id, "status": req.status, "escrow_status": escrow.escrow_status if escrow else None}


@router.post("/check-sla")
def run_sla_auto_refund_check(
    current_user: User = Depends(require_roles("admin", "recruiter")),
    db: Session = Depends(get_db),
):
    comp = get_user_company(db, current_user) if current_user.role == "recruiter" else None
    company_id = comp.id if comp else None
    refunded = check_and_process_sla_refunds(db, company_id=company_id)
    db.commit()
    return {
        "processed_count": len(refunded),
        "refunded_escrows": [_serialize_escrow(e) for e in refunded],
    }
