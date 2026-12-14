"""
Supervisor Proof Verification & Cadastre Approval Routes for DropGrid.
Strictly protected by JWT roles (ORG_ADMIN, HUB_MANAGER).
"""

from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.gridpin import encode_gridpin
from app.models import DispatchOrder, User, VerifiedGate
from app.security import require_roles

router = APIRouter(prefix="/api/approvals", tags=["Proof Approvals"])


@router.get("/pending")
def get_pending_approvals(
    hub_id: Optional[int] = None,
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Return all doorstep proofs awaiting manager review within the tenant organization."""
    q = db.query(DispatchOrder).filter(
        DispatchOrder.org_id == current_user.org_id,
        DispatchOrder.status == "PROOF_SUBMITTED",
    )
    effective_hub = current_user.hub_id if current_user.role == "HUB_MANAGER" else hub_id
    if effective_hub:
        q = q.filter(DispatchOrder.hub_id == effective_hub)

    pending_orders = q.order_by(DispatchOrder.delivered_at.desc().nullslast()).all()
    results = []
    for o in pending_orders:
        gate = o.gate
        gridpin = gate.gridpin if gate else (
            encode_gridpin(o.latitude, o.longitude) if o.latitude and o.longitude else "UNMAPPED"
        )
        results.append({
            "order_id": o.id,
            "order_ref": o.order_ref,
            "customer_name": o.customer_name,
            "customer_phone": o.customer_phone,
            "address_text": o.delivery_address,
            "gridpin": gridpin,
            "latitude": o.latitude,
            "longitude": o.longitude,
            "gps_accuracy_meters": gate.gps_accuracy_meters if gate else 3.0,
            "landmark_notes": gate.landmark_notes if gate else "",
            "gate_photo_url": gate.gate_photo_url if gate else None,
            "tagged_by_agent_name": (
                o.assigned_agent.full_name if o.assigned_agent else (gate.tagged_by_agent_name if gate else "Field Agent")
            ),
            "hub_id": o.hub_id,
            "submitted_at": (o.delivered_at or o.created_at or datetime.utcnow()).isoformat(),
        })
    return results


@router.post("/{order_id}/approve")
def approve_order_proof(
    order_id: int,
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Verify doorstep proof and commit/upgrade the gate into VERIFIED reusable cadastre."""
    order = db.query(DispatchOrder).filter(
        DispatchOrder.id == order_id,
        DispatchOrder.org_id == current_user.org_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order.status = "DELIVERED_VERIFIED"
    if order.gate:
        order.gate.status = "VERIFIED"
        order.gate.verified_at = datetime.utcnow()
        order.gate.confidence_score += 1

    db.commit()
    return {
        "success": True,
        "message": f"Order #{order.order_ref} approved and committed to Verified Cadastre!",
        "order_id": order.id,
        "status": order.status,
    }


@router.post("/{order_id}/reject")
def reject_order_proof(
    order_id: int,
    reason: Optional[str] = "Inaccurate gate location",
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Dispute/reject proof and return order to Field Agent queue for re-attempt."""
    order = db.query(DispatchOrder).filter(
        DispatchOrder.id == order_id,
        DispatchOrder.org_id == current_user.org_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order.status = "OUT_FOR_DELIVERY"
    if order.gate:
        order.gate.status = "DISPUTED"
        order.gate.landmark_notes = f"{order.gate.landmark_notes or ''} [Rejected: {reason}]".strip()

    db.commit()
    return {
        "success": True,
        "message": f"Order #{order.order_ref} rejected and returned to rider queue.",
        "order_id": order.id,
        "status": order.status,
    }
