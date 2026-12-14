"""
Internal DropGrid Cadastre & Live Map Routing Routes.
Strictly authenticated via Bearer JWT for hub dispatchers, org admins, and field riders.
"""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, VerifiedGate
from app.routing import get_road_route
from app.schemas import CadastreMatchRequest, VerifiedGateResponse
from app.security import get_current_user

router = APIRouter(prefix="/api", tags=["Cadastre & Routing"])


@router.get("/cadastre", response_model=List[VerifiedGateResponse])
def list_cadastre(
    status: Optional[str] = None,
    hub_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List verified or pending gates scoped strictly to the authenticated organization."""
    q = db.query(VerifiedGate).filter(VerifiedGate.org_id == current_user.org_id)
    if status:
        q = q.filter(VerifiedGate.status == status)
    if current_user.role == "HUB_MANAGER" and current_user.hub_id:
        q = q.filter(VerifiedGate.hub_id == current_user.hub_id)
    elif hub_id:
        q = q.filter(VerifiedGate.hub_id == hub_id)
    return q.order_by(VerifiedGate.created_at.desc()).all()


@router.post("/cadastre/match", response_model=List[VerifiedGateResponse])
def match_cadastre(
    payload: CadastreMatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Search VERIFIED gates by GeoPin, street, apartment name, or landmark keywords."""
    q = db.query(VerifiedGate).filter(
        VerifiedGate.org_id == current_user.org_id,
        VerifiedGate.status == "VERIFIED",
    )
    effective_hub = payload.hub_id or (
        current_user.hub_id if current_user.role == "HUB_MANAGER" else None
    )
    if effective_hub:
        q = q.filter(VerifiedGate.hub_id == effective_hub)

    candidates = q.order_by(VerifiedGate.confidence_score.desc()).all()
    query_str = (payload.query or "").strip().lower()
    if not query_str:
        return candidates[:8]

    clean_pin = query_str.replace("-", "")
    tokens = [t for t in query_str.replace(",", " ").split() if len(t) >= 2]
    scored = []
    for gate in candidates:
        digi_norm = gate.gridpin.lower().replace("-", "")
        hay = f"{gate.address_text} {gate.landmark_notes or ''}".lower()
        score = 100 if (clean_pin and clean_pin in digi_norm) else 0
        for tok in tokens:
            if tok in hay:
                score += 10
        if score > 0:
            scored.append((score, gate))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [pair[1] for pair in scored[:8]]


@router.get("/route")
async def get_standalone_route(
    start_lat: float = Query(...),
    start_lon: float = Query(...),
    end_lat: float = Query(...),
    end_lon: float = Query(...),
    _current_user: User = Depends(get_current_user),
):
    """Live route computation between rider GPS and any clicked pin on the map."""
    route = await get_road_route(start_lat, start_lon, end_lat, end_lon)
    return {"route": route}
