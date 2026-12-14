"""
Multi-Tenant Dispatch Hubs & Analytics Routes for DropGrid SaaS.
"""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import DispatchHub, DispatchOrder, Organization, User, VerifiedGate
from app.schemas import DispatchHubCreate, DispatchHubResponse, UserResponse
from app.security import get_current_user, require_roles

router = APIRouter(prefix="/api/hubs", tags=["Dispatch Hubs & Analytics"])


@router.get("/directory")
def get_public_org_directory(db: Session = Depends(get_db)):
    """Public org & hub list used solely on login/registration selector dropdowns."""
    orgs = db.query(Organization).all()
    hubs = db.query(DispatchHub).all()
    return {
        "organizations": [{"id": o.id, "name": o.name, "industry": o.industry, "plan": o.plan} for o in orgs],
        "hubs": [
            {
                "id": h.id,
                "org_id": h.org_id,
                "name": h.name,
                "code": h.code,
                "city": h.city,
                "area_name": h.area_name,
                "pincode": h.pincode,
                "service_radius_km": h.service_radius_km,
                "latitude": h.latitude,
                "longitude": h.longitude,
            }
            for h in hubs
        ],
    }


@router.get("", response_model=List[DispatchHubResponse])
def list_org_hubs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all DispatchHubs owned by the authenticated user's Organization."""
    return (
        db.query(DispatchHub)
        .filter(DispatchHub.org_id == current_user.org_id)
        .order_by(DispatchHub.id.asc())
        .all()
    )


@router.post("", response_model=DispatchHubResponse)
def create_dispatch_hub(
    payload: DispatchHubCreate,
    current_user: User = Depends(require_roles("ORG_ADMIN")),
    db: Session = Depends(get_db),
):
    """ORG_ADMIN creates a new DispatchHub anywhere in India with dynamic radius geofence."""
    existing = (
        db.query(DispatchHub)
        .filter(DispatchHub.org_id == current_user.org_id, DispatchHub.code == payload.code.strip().upper())
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Hub code already exists in your organization")

    hub = DispatchHub(
        org_id=current_user.org_id,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        city=payload.city.strip(),
        area_name=payload.area_name.strip(),
        pincode=payload.pincode.strip(),
        service_radius_km=max(0.5, float(payload.service_radius_km)),
        zone_tags=payload.zone_tags or "",
        latitude=payload.latitude,
        longitude=payload.longitude,
        phone=payload.phone,
    )
    db.add(hub)
    db.commit()
    db.refresh(hub)
    return hub


@router.get("/{hub_id}/agents", response_model=List[UserResponse])
def get_hub_agents(
    hub_id: int,
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Return active field agents belonging to the requested hub within the same organization."""
    return (
        db.query(User)
        .filter(
            User.org_id == current_user.org_id,
            User.hub_id == hub_id,
            User.role == "FIELD_AGENT",
            User.is_active == True,
        )
        .all()
    )


@router.get("/analytics")
def get_analytics(
    hub_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Live operational analytics scoped strictly by tenant org_id."""
    o_q = db.query(DispatchOrder).filter(DispatchOrder.org_id == current_user.org_id)
    g_q = db.query(VerifiedGate).filter(VerifiedGate.org_id == current_user.org_id)

    effective_hub = hub_id or (current_user.hub_id if current_user.role == "HUB_MANAGER" else None)
    if effective_hub:
        o_q = o_q.filter(DispatchOrder.hub_id == effective_hub)
        g_q = g_q.filter(VerifiedGate.hub_id == effective_hub)

    total_orders = o_q.count()
    pending_assign = o_q.filter(DispatchOrder.status == "PENDING_ASSIGNMENT").count()
    out_for_delivery = o_q.filter(DispatchOrder.status == "OUT_FOR_DELIVERY").count()
    proof_submitted = o_q.filter(DispatchOrder.status == "PROOF_SUBMITTED").count()
    delivered_verified = o_q.filter(DispatchOrder.status == "DELIVERED_VERIFIED").count()
    verified_gates = g_q.filter(VerifiedGate.status == "VERIFIED").count()

    return {
        "orders": {
            "total": total_orders,
            "pending_assignment": pending_assign,
            "out_for_delivery": out_for_delivery,
            "proof_submitted": proof_submitted,
            "delivered_verified": delivered_verified,
            "verified_rate_percent": round((delivered_verified / total_orders * 100), 1) if total_orders > 0 else 0.0,
        },
        "cadastre": {
            "total_gates": g_q.count(),
            "verified_gates": verified_gates,
        },
    }
