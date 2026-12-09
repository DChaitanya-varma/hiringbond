from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import DepositEscrow, User, WithdrawalRequest
from app.schemas.common import WithdrawalDecisionRequest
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
        return [
            {
                "id": w.id,
                "application_id": w.application_id,
                "job_title": w.application.job.title,
                "candidate_name": w.application.candidate.user.full_name,
                "reason": w.reason,
                "proof_text": w.proof_text,
                "status": w.status,
                "ai_evaluation": w.ai_evaluation,
                "review_note": w.review_note,
                "created_at": w.created_at,
            }
            for w in reqs
        ]
    reqs = query.order_by(WithdrawalRequest.created_at.desc()).all()
    return [
        {
            "id": w.id,
            "application_id": w.application_id,
            "job_title": w.application.job.title,
            "candidate_name": w.application.candidate.user.full_name,
            "reason": w.reason,
            "proof_text": w.proof_text,
            "status": w.status,
            "ai_evaluation": w.ai_evaluation,
            "review_note": w.review_note,
            "created_at": w.created_at,
        }
        for w in reqs
    ]


@router.post("/withdrawals/{withdrawal_id}/decide")
def decide_withdrawal_refund(
    withdrawal_id: int,
    body: WithdrawalDecisionRequest,
    current_user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    req = db.query(WithdrawalRequest).filter(WithdrawalRequest.id == withdrawal_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Withdrawal request not found")
    if current_user.role == "recruiter":
        comp = get_user_company(db, current_user)
        if not comp or req.application.job.company_id != comp.id:
            raise HTTPException(status_code=403, detail="Cannot review another company's withdrawal request")

    req.status = body.decision
    req.reviewed_by_user_id = current_user.id
    req.review_note = body.review_note.strip()

    escrow = req.application.escrow
    if escrow and escrow.escrow_status != "refunded":
        if body.decision == "approved":
            refund_escrow(
                db,
                escrow,
                reason=body.review_note or f"Approved withdrawal request: {req.reason}",
                trigger_rule="withdrawal_approved_after_review",
                ai_eval=req.ai_evaluation,
            )
        else:
            escrow.escrow_status = "held"

    db.commit()
    return {"id": req.id, "status": req.status, "escrow_status": escrow.escrow_status if escrow else None}


@router.post("/check-sla")
def run_sla_auto_refund_check(
    current_user: User = Depends(get_current_user),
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
