from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.entities import MembershipPlan, PaymentOrder, User
from app.schemas.common import CreditTopupRequest, PaymentCompleteRequest
from app.services.workflow_service import complete_qr_payment_order, create_qr_payment_order


router = APIRouter(tags=["Membership Plans & Simulated QR Payments"])


@router.get("/plans")
def list_plans(role_type: str | None = None, db: Session = Depends(get_db)):
    query = db.query(MembershipPlan)
    if role_type:
        query = query.filter(MembershipPlan.role_type == role_type)
    plans = query.order_by(MembershipPlan.role_type.asc(), MembershipPlan.price_inr.asc()).all()
    return [
        {
            "id": p.id,
            "slug": p.slug,
            "role_type": p.role_type,
            "name": p.name,
            "price_inr": p.price_inr,
            "badge_label": p.badge_label,
            "badge_color": p.badge_color,
            "monthly_credits": p.monthly_credits,
            "search_priority": p.search_priority,
            "can_message": p.can_message,
            "max_active_jobs": p.max_active_jobs,
            "hr_seats_limit": p.hr_seats_limit,
            "sourcing_allowance": p.sourcing_allowance,
            "client_workspaces_limit": p.client_workspaces_limit,
            "is_purchasable": p.is_purchasable,
            "is_agency_plan": p.is_agency_plan,
            "recommended_for_size": p.recommended_for_size,
            "pricing_note": p.pricing_note,
            "is_featured_tier": p.is_featured_tier,
            "features": p.features,
        }
        for p in plans
    ]


@router.post("/plans/{plan_id}/checkout")
def initiate_plan_checkout(
    plan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.query(MembershipPlan).filter(MembershipPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Membership plan not found")
    if not plan.is_purchasable:
        raise HTTPException(
            status_code=400,
            detail="Verified Candidate cannot be purchased. Submit verification evidence for Admin review instead.",
        )
    if current_user.role != "admin" and plan.role_type != current_user.role:
        raise HTTPException(
            status_code=403,
            detail=f"This plan belongs to '{plan.role_type}' accounts, not '{current_user.role}'.",
        )

    order = create_qr_payment_order(
        db,
        user=current_user,
        purpose="membership_plan",
        reference_id=plan.id,
        amount_inr=plan.price_inr,
        metadata={"plan_slug": plan.slug, "plan_name": plan.name, "badge_label": plan.badge_label},
    )

    # Free plans activate immediately without forcing payment wait, or can still show QR summary
    if plan.price_inr == 0:
        result = complete_qr_payment_order(db, order, current_user)
        db.commit()
        return {
            "order_code": order.order_code,
            "status": order.status,
            "amount_inr": order.amount_inr,
            "qr_payload": order.qr_payload,
            "auto_activated": True,
            "plan": {"id": plan.id, "slug": plan.slug, "name": plan.name, "badge_label": plan.badge_label},
            "credits_balance": result.get("credits_balance", current_user.credits_balance),
        }

    db.commit()
    return {
        "order_code": order.order_code,
        "status": order.status,
        "amount_inr": order.amount_inr,
        "qr_payload": order.qr_payload,
        "auto_activated": False,
        "plan": {"id": plan.id, "slug": plan.slug, "name": plan.name, "badge_label": plan.badge_label},
    }


@router.post("/payments/topup")
def initiate_credit_topup(
    body: CreditTopupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    amount_inr = body.credits * 20  # INR 20 per AI credit
    order = create_qr_payment_order(
        db,
        user=current_user,
        purpose="credit_topup",
        reference_id=current_user.id,
        amount_inr=amount_inr,
        metadata={"credits": body.credits},
    )
    db.commit()
    return {
        "order_code": order.order_code,
        "status": order.status,
        "amount_inr": order.amount_inr,
        "credits_to_add": body.credits,
        "qr_payload": order.qr_payload,
    }


@router.post("/payments/{order_code}/complete")
def complete_simulated_payment(
    order_code: str,
    body: PaymentCompleteRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = db.query(PaymentOrder).filter(PaymentOrder.order_code == order_code).first()
    if not order:
        raise HTTPException(status_code=404, detail="Payment order not found")
    if order.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Cannot complete another user's payment order")

    result = complete_qr_payment_order(db, order, current_user)
    db.commit()
    return {
        "order_code": order.order_code,
        "status": order.status,
        "amount_inr": order.amount_inr,
        "purpose": order.purpose,
        "paid_at": order.paid_at,
        "details": {k: v for k, v in result.items() if k != "order"},
    }


@router.get("/payments/my")
def list_my_payments(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = (
        db.query(PaymentOrder)
        .filter(PaymentOrder.user_id == current_user.id)
        .order_by(PaymentOrder.created_at.desc())
        .all()
    )
    return [
        {
            "id": o.id,
            "order_code": o.order_code,
            "purpose": o.purpose,
            "amount_inr": o.amount_inr,
            "status": o.status,
            "paid_at": o.paid_at,
            "created_at": o.created_at,
            "metadata": o.metadata_json,
        }
        for o in orders
    ]
