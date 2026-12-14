"""
DropGrid Order Creation, Rider Assignment, Doorstep Delivery & Customer Pin-Share Routes.
"""

import base64
from datetime import datetime
import os
import random
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.gridpin import encode_gridpin
from app.models import DeliveryAuditLog, DispatchHub, DispatchOrder, User, VerifiedGate
from app.routing import check_hub_geofence, get_road_route, haversine_distance_km
from app.schemas import (
    CustomerPinShareSubmit,
    DispatchOrderCreate,
    DispatchOrderResponse,
    OrderAssignRequest,
    OrderDeliverRequest,
)
from app.security import get_current_user, require_roles

router = APIRouter(tags=["Orders & Dispatch"])


def serialize_order(order: DispatchOrder) -> DispatchOrderResponse:
    """Serialize DispatchOrder cleanly with verified doorstep flag and GridPin."""
    resp = DispatchOrderResponse.from_orm(order)
    if order.assigned_agent:
        resp.assigned_agent_name = order.assigned_agent.full_name
    if order.gate:
        resp.gridpin = order.gate.gridpin
        resp.is_doorstep_verified = order.gate.status == "VERIFIED"
    else:
        resp.gridpin = None
        resp.is_doorstep_verified = False
    return resp


def match_verified_gate(
    db: Session,
    org_id: int,
    hub_id: Optional[int],
    delivery_address: str,
    gate_id: Optional[int] = None,
) -> Optional[VerifiedGate]:
    """Match an explicit gate_id or exact normalized address / embedded GridPin against VERIFIED gates."""
    if gate_id:
        q = db.query(VerifiedGate).filter(
            VerifiedGate.id == gate_id,
            VerifiedGate.org_id == org_id,
            VerifiedGate.status == "VERIFIED",
        )
        if hub_id:
            q = q.filter(VerifiedGate.hub_id == hub_id)
        found = q.first()
        if found:
            return found

    q = db.query(VerifiedGate).filter(
        VerifiedGate.org_id == org_id,
        VerifiedGate.status == "VERIFIED",
    )
    if hub_id:
        q = q.filter(VerifiedGate.hub_id == hub_id)
    verified_list = q.all()

    addr_norm = " ".join((delivery_address or "").lower().replace(",", " ").split())
    addr_compact = (delivery_address or "").upper().replace("-", "").replace(" ", "")

    for gate in verified_list:
        pin_compact = gate.gridpin.upper().replace("-", "")
        if pin_compact and pin_compact in addr_compact:
            return gate
        gate_norm = " ".join(gate.address_text.lower().replace(",", " ").split())
        if gate_norm and gate_norm == addr_norm:
            return gate
    return None


def create_dispatch_order_record(
    db: Session,
    org_id: int,
    payload: DispatchOrderCreate,
) -> DispatchOrder:
    """Shared order creation pipeline validating geofence and saved VerifiedGate matches."""
    if payload.hub_id:
        hub = db.query(DispatchHub).filter(
            DispatchHub.id == payload.hub_id, DispatchHub.org_id == org_id
        ).first()
    else:
        hub = db.query(DispatchHub).filter(DispatchHub.org_id == org_id).first()

    if not hub:
        raise HTTPException(status_code=404, detail="Dispatch Hub not found for organization")

    all_org_hubs = db.query(DispatchHub).filter(DispatchHub.org_id == org_id).all()

    # Check if reusing an already verified gate
    matched_gate = match_verified_gate(
        db, org_id, hub.id, payload.delivery_address, payload.gate_id
    )

    if matched_gate:
        target_lat = matched_gate.latitude
        target_lon = matched_gate.longitude
        linked_gate_id = matched_gate.id
    else:
        linked_gate_id = None
        target_lat = payload.latitude
        target_lon = payload.longitude

    # Enforce dynamic Hub radius & optional zone Geofence
    geo_check = check_hub_geofence(
        target_hub=hub,
        delivery_address=payload.delivery_address,
        pincode=payload.pincode or hub.pincode,
        latitude=target_lat,
        longitude=target_lon,
        all_org_hubs=all_org_hubs,
    )
    if not geo_check["allowed"]:
        raise HTTPException(status_code=400, detail=geo_check["message"])

    # If still no approximate coordinate, seed a safe random offset well within Hub radius
    if target_lat is None or target_lon is None:
        offset_lat = random.choice([0.004, -0.004, 0.0025, -0.0025])
        offset_lon = random.choice([0.004, -0.004, 0.0025, -0.0025])
        target_lat = round(hub.latitude + offset_lat, 6)
        target_lon = round(hub.longitude + offset_lon, 6)

    if payload.assigned_agent_id:
        agent = db.query(User).filter(
            User.id == payload.assigned_agent_id,
            User.org_id == org_id,
            User.hub_id == hub.id,
            User.role == "FIELD_AGENT",
        ).first()
        if not agent:
            raise HTTPException(status_code=400, detail="Assigned agent must belong to the same hub")

    pincode = (payload.pincode or hub.pincode).strip()
    order_ref = (payload.order_ref or "").strip() or f"ORD-{hub.code}-{random.randint(1000, 9999)}"
    dist_km = haversine_distance_km(hub.latitude, hub.longitude, target_lat, target_lon)

    order = DispatchOrder(
        org_id=org_id,
        hub_id=hub.id,
        assigned_agent_id=payload.assigned_agent_id,
        gate_id=linked_gate_id,
        order_ref=order_ref,
        customer_name=payload.customer_name.strip(),
        customer_phone=payload.customer_phone.strip(),
        delivery_address=payload.delivery_address.strip(),
        pincode=pincode,
        latitude=target_lat,
        longitude=target_lon,
        distance_km=dist_km,
        status="OUT_FOR_DELIVERY" if payload.assigned_agent_id else "PENDING_ASSIGNMENT",
        share_token=secrets.token_urlsafe(8),
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@router.get("/api/orders", response_model=List[DispatchOrderResponse])
def list_orders(
    status: Optional[str] = None,
    hub_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Multi-tenant role-isolated order feed."""
    q = db.query(DispatchOrder).filter(DispatchOrder.org_id == current_user.org_id)
    if current_user.role == "FIELD_AGENT":
        q = q.filter(DispatchOrder.assigned_agent_id == current_user.id)
    elif current_user.role == "HUB_MANAGER" and current_user.hub_id:
        q = q.filter(DispatchOrder.hub_id == current_user.hub_id)
    elif hub_id:
        q = q.filter(DispatchOrder.hub_id == hub_id)

    if status:
        q = q.filter(DispatchOrder.status == status)

    orders = q.order_by(DispatchOrder.distance_km.asc().nullslast()).all()
    return [serialize_order(o) for o in orders]


@router.get("/api/orders/{order_id}")
async def get_order_detail(
    order_id: int,
    user_lat: Optional[float] = Query(None),
    user_lon: Optional[float] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch order metadata + live-origin OSRM/fallback road route."""
    order = db.query(DispatchOrder).filter(
        DispatchOrder.id == order_id,
        DispatchOrder.org_id == current_user.org_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    hub = order.hub
    route_info = None
    start_lat = user_lat if user_lat is not None else (hub.latitude if hub else None)
    start_lon = user_lon if user_lon is not None else (hub.longitude if hub else None)

    if order.latitude and order.longitude and start_lat is not None and start_lon is not None:
        route_info = await get_road_route(start_lat, start_lon, order.latitude, order.longitude)

    return {
        "order": serialize_order(order),
        "hub": {
            "id": hub.id,
            "name": hub.name,
            "code": hub.code,
            "latitude": hub.latitude,
            "longitude": hub.longitude,
            "pincode": hub.pincode,
            "city": hub.city,
        },
        "route": route_info,
    }


@router.post("/api/orders", response_model=DispatchOrderResponse)
def create_order_dashboard(
    payload: DispatchOrderCreate,
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Hub Manager or Org Admin creates a dispatch order with geofence & saved gate check."""
    if current_user.role == "HUB_MANAGER" and current_user.hub_id:
        payload.hub_id = current_user.hub_id
    order = create_dispatch_order_record(db, current_user.org_id, payload)
    return serialize_order(order)


@router.post("/api/orders/{order_id}/assign")
def assign_order(
    order_id: int,
    payload: OrderAssignRequest,
    current_user: User = Depends(require_roles("ORG_ADMIN", "HUB_MANAGER")),
    db: Session = Depends(get_db),
):
    """Assign an order to an active Field Agent belonging to the same organization & hub."""
    order = db.query(DispatchOrder).filter(
        DispatchOrder.id == order_id,
        DispatchOrder.org_id == current_user.org_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    agent = db.query(User).filter(
        User.id == payload.agent_id,
        User.org_id == current_user.org_id,
        User.role == "FIELD_AGENT",
        User.is_active == True,
    ).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Field agent not found")
    if agent.hub_id != order.hub_id:
        raise HTTPException(status_code=400, detail="Cannot assign order to agent from another hub")

    order.assigned_agent_id = agent.id
    order.status = "OUT_FOR_DELIVERY"
    db.commit()
    db.refresh(order)

    return {
        "success": True,
        "message": f"Order #{order.order_ref} assigned to {agent.full_name}",
        "order_id": order.id,
        "assigned_agent_id": agent.id,
    }


@router.post("/api/orders/{order_id}/deliver")
def deliver_order(
    order_id: int,
    payload: OrderDeliverRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Complete field delivery:
    - Reuses VERIFIED gate directly when confirm_existing_verified=True or matching an already VERIFIED GeoPin.
    - Otherwise encodes new GeoPin, saves camera gate proof photo, and queues for Hub Manager approval.
    """
    order = db.query(DispatchOrder).filter(
        DispatchOrder.id == order_id,
        DispatchOrder.org_id == current_user.org_id,
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if current_user.role == "FIELD_AGENT" and order.assigned_agent_id != current_user.id:
        raise HTTPException(status_code=403, detail="This order is assigned to another rider")

    hub = order.hub
    agent_name = current_user.full_name

    # Save optional base64 photo proof
    photo_url = None
    if payload.gate_photo_base64:
        upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "uploads")
        os.makedirs(upload_dir, exist_ok=True)
        filename = f"gate_{order.order_ref}_{int(datetime.utcnow().timestamp())}.jpg"
        try:
            image_bytes = base64.b64decode(payload.gate_photo_base64.split(",")[-1])
            with open(os.path.join(upload_dir, filename), "wb") as f:
                f.write(image_bytes)
            photo_url = f"/uploads/{filename}"
        except Exception:
            photo_url = None

    if payload.confirm_existing_verified and order.gate and order.gate.status == "VERIFIED":
        target_gate = order.gate
        gridpin_code = target_gate.gridpin
        target_lat = target_gate.latitude
        target_lon = target_gate.longitude
        target_gate.confidence_score += 1
        if photo_url:
            target_gate.gate_photo_url = photo_url
        already_verified = True
    else:
        target_lat = payload.latitude
        target_lon = payload.longitude
        gridpin_code = encode_gridpin(target_lat, target_lon)
        existing_gate = db.query(VerifiedGate).filter(
            VerifiedGate.org_id == order.org_id,
            VerifiedGate.gridpin == gridpin_code,
        ).first()

        if existing_gate:
            existing_gate.confidence_score += 1
            if photo_url:
                existing_gate.gate_photo_url = photo_url
            if payload.landmark_notes:
                existing_gate.landmark_notes = payload.landmark_notes
            existing_gate.tagged_by_agent_id = current_user.id
            existing_gate.tagged_by_agent_name = agent_name
            already_verified = existing_gate.status == "VERIFIED"
            if not already_verified:
                existing_gate.status = "PENDING_REVIEW"
            target_gate = existing_gate
            db.commit()
        else:
            already_verified = False
            target_gate = VerifiedGate(
                org_id=order.org_id,
                hub_id=hub.id,
                gridpin=gridpin_code,
                latitude=target_lat,
                longitude=target_lon,
                gps_accuracy_meters=payload.gps_accuracy_meters,
                address_text=order.delivery_address,
                landmark_notes=payload.landmark_notes,
                gate_photo_url=photo_url,
                status="PENDING_REVIEW",
                confidence_score=1,
                tagged_by_agent_id=current_user.id,
                tagged_by_agent_name=agent_name,
            )
            db.add(target_gate)
            db.commit()
            db.refresh(target_gate)

    actual_dist = haversine_distance_km(hub.latitude, hub.longitude, target_lat, target_lon)
    order.gate_id = target_gate.id
    order.latitude = target_lat
    order.longitude = target_lon
    order.distance_km = actual_dist
    order.status = "DELIVERED_VERIFIED" if already_verified else "PROOF_SUBMITTED"
    order.delivered_at = datetime.utcnow()

    db.add(
        DeliveryAuditLog(
            order_id=order.id,
            agent_id=current_user.id,
            agent_name=agent_name,
            latitude=target_lat,
            longitude=target_lon,
            gridpin=gridpin_code,
            accuracy_meters=payload.gps_accuracy_meters,
            photo_captured=bool(photo_url),
        )
    )
    db.commit()
    db.refresh(order)

    return {
        "success": True,
        "requires_approval": not already_verified,
        "message": (
            f"Confirmed at saved verified gate ({gridpin_code})!"
            if already_verified
            else f"Gate tagged ({gridpin_code})! Submitted to Hub Manager for verification."
        ),
        "order_id": order.id,
        "order_ref": order.order_ref,
        "gridpin": gridpin_code,
        "status": order.status,
        "gate_status": target_gate.status,
    }


# --- Public Customer 1-Click Pin-Drop Share Routes (No Login Needed) ---
@router.get("/api/public/pin-share/{token}")
def get_public_pin_share(token: str, db: Session = Depends(get_db)):
    """Allow an end customer to view delivery reference and drop their front-gate pin before dispatch."""
    order = db.query(DispatchOrder).filter(DispatchOrder.share_token == token.strip()).first()
    if not order:
        raise HTTPException(status_code=404, detail="Invalid or expired pin-share link")

    hub = order.hub
    return {
        "order_ref": order.order_ref,
        "organization_name": hub.organization.name if hub and hub.organization else "DropGrid Partner",
        "customer_name": order.customer_name,
        "delivery_address": order.delivery_address,
        "latitude": order.latitude or hub.latitude,
        "longitude": order.longitude or hub.longitude,
        "gridpin": order.gate.gridpin if order.gate else None,
        "customer_pinned": order.customer_pinned,
        "hub_center": {"latitude": hub.latitude, "longitude": hub.longitude, "name": hub.name},
    }


@router.post("/api/public/pin-share/{token}")
def submit_public_pin_share(
    token: str,
    payload: CustomerPinShareSubmit,
    db: Session = Depends(get_db),
):
    """End customer confirms their doorstep GPS/pin ahead of delivery, updating order coordinates."""
    order = db.query(DispatchOrder).filter(DispatchOrder.share_token == token.strip()).first()
    if not order:
        raise HTTPException(status_code=404, detail="Invalid or expired pin-share link")

    hub = order.hub
    gridpin_code = encode_gridpin(payload.latitude, payload.longitude)

    existing_gate = db.query(VerifiedGate).filter(
        VerifiedGate.org_id == order.org_id,
        VerifiedGate.gridpin == gridpin_code,
    ).first()

    if existing_gate:
        existing_gate.landmark_notes = payload.landmark_notes or existing_gate.landmark_notes
        target_gate = existing_gate
    else:
        target_gate = VerifiedGate(
            org_id=order.org_id,
            hub_id=hub.id,
            gridpin=gridpin_code,
            latitude=payload.latitude,
            longitude=payload.longitude,
            gps_accuracy_meters=3.0,
            address_text=order.delivery_address,
            landmark_notes=payload.landmark_notes or "Customer self-pinned doorstep",
            status="PENDING_REVIEW",
            confidence_score=1,
            tagged_by_agent_name=f"Customer ({order.customer_name})",
        )
        db.add(target_gate)
        db.commit()
        db.refresh(target_gate)

    order.gate_id = target_gate.id
    order.latitude = payload.latitude
    order.longitude = payload.longitude
    order.distance_km = haversine_distance_km(hub.latitude, hub.longitude, payload.latitude, payload.longitude)
    order.customer_pinned = True
    db.commit()

    return {
        "success": True,
        "order_ref": order.order_ref,
        "gridpin": gridpin_code,
        "message": f"Doorstep pin saved ({gridpin_code})! Your rider will route directly to this gate.",
    }
