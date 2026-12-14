"""
Authentication & Multi-Tenant Workspace Onboarding Routes.
Uses Salted SHA-256 credentials + HS256 JWT tokens.
"""

import re
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import DispatchHub, Organization, User
from app.schemas import UserLogin, UserRegister, UserResponse
from app.security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _slugify(name: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return clean or "tenant-org"


@router.post("/register")
def register_user(payload: UserRegister, db: Session = Depends(get_db)):
    """
    Register a staff account into an existing Organization/Hub OR onboard a brand-new company workspace.
    """
    clean_username = payload.username.strip().lower()
    if db.query(User).filter(User.username == clean_username).first():
        raise HTTPException(status_code=400, detail="Username already registered")

    normalized_role = payload.role.strip().upper()
    if normalized_role not in {"ORG_ADMIN", "HUB_MANAGER", "FIELD_AGENT"}:
        raise HTTPException(status_code=400, detail="Role must be ORG_ADMIN, HUB_MANAGER, or FIELD_AGENT")

    org_id = payload.org_id
    hub_id = payload.hub_id

    # Allow any customer/business to sign up with their own Organization + first DispatchHub!
    if payload.new_org_name and payload.new_org_name.strip():
        base_slug = _slugify(payload.new_org_name)
        slug = base_slug
        suffix = 1
        while db.query(Organization).filter(Organization.slug == slug).first():
            suffix += 1
            slug = f"{base_slug}-{suffix}"

        new_org = Organization(
            name=payload.new_org_name.strip(),
            slug=slug,
            industry=payload.new_org_industry or "Last-Mile Logistics",
            plan="Starter",
        )
        db.add(new_org)
        db.commit()
        db.refresh(new_org)
        org_id = new_org.id

        # Create initial DispatchHub for the new company
        first_hub = DispatchHub(
            org_id=org_id,
            name=(payload.new_hub_name or f"{new_org.name} Primary Hub").strip(),
            code=f"{slug[:4].upper()}-01",
            city=(payload.new_hub_city or "Delhi NCR").strip(),
            area_name=(payload.new_hub_city or "Primary Service Zone").strip(),
            pincode=(payload.new_hub_pincode or "110001").strip(),
            service_radius_km=8.0,
            latitude=payload.new_hub_lat or 28.6139,
            longitude=payload.new_hub_lon or 77.2090,
            phone=payload.phone.strip(),
        )
        db.add(first_hub)
        db.commit()
        db.refresh(first_hub)
        hub_id = first_hub.id
        normalized_role = "ORG_ADMIN"
    else:
        if not org_id:
            # Resolve org from hub_id if supplied, else default first org
            if hub_id:
                hub = db.query(DispatchHub).filter(DispatchHub.id == hub_id).first()
                if not hub:
                    raise HTTPException(status_code=404, detail="Selected Dispatch Hub does not exist")
                org_id = hub.org_id
            else:
                raise HTTPException(status_code=400, detail="Organization or new_org_name is required")

        if normalized_role in {"HUB_MANAGER", "FIELD_AGENT"}:
            if not hub_id:
                raise HTTPException(status_code=400, detail="Dispatch Hub selection required for this role")
            hub = db.query(DispatchHub).filter(DispatchHub.id == hub_id, DispatchHub.org_id == org_id).first()
            if not hub:
                raise HTTPException(status_code=404, detail="Selected Dispatch Hub does not belong to Organization")

    user = User(
        org_id=org_id,
        hub_id=hub_id if normalized_role != "ORG_ADMIN" or payload.new_org_name else None,
        username=clean_username,
        email=payload.email.strip().lower() if payload.email else None,
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip(),
        password_hash=hash_password(payload.password),
        role=normalized_role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return {
        "success": True,
        "token": token,
        "user": _serialize_user(user),
    }


@router.post("/login")
def login_user(payload: UserLogin, db: Session = Depends(get_db)):
    """Authenticate credentials and issue an HS256 JWT."""
    clean_username = payload.username.strip().lower()
    user = db.query(User).filter(User.username == clean_username).first()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is deactivated")

    return {
        "success": True,
        "token": create_access_token(user),
        "user": _serialize_user(user),
    }


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Return authenticated user metadata from verified Bearer JWT."""
    return current_user


def _serialize_user(user: User) -> dict:
    hub_info = None
    if user.hub:
        hub_info = {
            "id": user.hub.id,
            "org_id": user.hub.org_id,
            "name": user.hub.name,
            "code": user.hub.code,
            "city": user.hub.city,
            "area_name": user.hub.area_name,
            "pincode": user.hub.pincode,
            "service_radius_km": user.hub.service_radius_km,
            "latitude": user.hub.latitude,
            "longitude": user.hub.longitude,
        }
    return {
        "id": user.id,
        "org_id": user.org_id,
        "organization_name": user.organization.name if user.organization else "DropGrid Tenant",
        "hub_id": user.hub_id,
        "hub": hub_info,
        "username": user.username,
        "full_name": user.full_name,
        "phone": user.phone,
        "role": user.role,
    }
