"""
Pydantic v2 Request & Response Schemas for DropGrid SaaS.
Zero unused schemas.
"""

from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel


# --- Auth & Multi-Tenant Onboarding ---
class UserLogin(BaseModel):
    username: str
    password: str


class UserRegister(BaseModel):
    username: str
    password: str
    full_name: str
    phone: str
    email: Optional[str] = None
    role: str = "FIELD_AGENT"  # ORG_ADMIN | HUB_MANAGER | FIELD_AGENT
    org_id: Optional[int] = None
    hub_id: Optional[int] = None
    # Optional new business workspace creation during self-signup
    new_org_name: Optional[str] = None
    new_org_industry: Optional[str] = "Last-Mile Logistics"
    new_hub_name: Optional[str] = None
    new_hub_city: Optional[str] = None
    new_hub_pincode: Optional[str] = None
    new_hub_lat: Optional[float] = 28.4595
    new_hub_lon: Optional[float] = 77.0266


class UserResponse(BaseModel):
    id: int
    org_id: int
    hub_id: Optional[int] = None
    username: str
    email: Optional[str] = None
    full_name: str
    phone: str
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


# --- Dispatch Hubs & Verified Gates ---
class DispatchHubCreate(BaseModel):
    name: str
    code: str
    city: str
    area_name: str
    pincode: str
    service_radius_km: float = 8.0
    zone_tags: Optional[str] = ""
    latitude: float
    longitude: float
    phone: Optional[str] = None


class DispatchHubResponse(DispatchHubCreate):
    id: int
    org_id: int
    created_at: datetime

    class Config:
        from_attributes = True


class VerifiedGateResponse(BaseModel):
    id: int
    org_id: int
    hub_id: int
    gridpin: str
    latitude: float
    longitude: float
    gps_accuracy_meters: float
    address_text: str
    landmark_notes: Optional[str] = None
    gate_photo_url: Optional[str] = None
    status: str
    confidence_score: int
    tagged_by_agent_id: Optional[int] = None
    tagged_by_agent_name: Optional[str] = None
    created_at: datetime
    verified_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# --- Dispatch Orders ---
class DispatchOrderCreate(BaseModel):
    order_ref: Optional[str] = None
    customer_name: str
    customer_phone: str
    delivery_address: str
    pincode: Optional[str] = None
    hub_id: Optional[int] = None
    assigned_agent_id: Optional[int] = None
    gate_id: Optional[int] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class OrderAssignRequest(BaseModel):
    agent_id: int


class OrderDeliverRequest(BaseModel):
    latitude: float
    longitude: float
    gps_accuracy_meters: float = 3.0
    landmark_notes: Optional[str] = None
    gate_photo_base64: Optional[str] = None
    confirm_existing_verified: bool = False


class CustomerPinShareSubmit(BaseModel):
    latitude: float
    longitude: float
    landmark_notes: Optional[str] = None


class DispatchOrderResponse(BaseModel):
    id: int
    org_id: int
    hub_id: int
    assigned_agent_id: Optional[int] = None
    gate_id: Optional[int] = None
    order_ref: str
    customer_name: str
    customer_phone: str
    delivery_address: str
    pincode: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    distance_km: Optional[float] = None
    status: str
    share_token: Optional[str] = None
    customer_pinned: bool = False
    delivered_at: Optional[datetime] = None
    created_at: datetime
    gridpin: Optional[str] = None
    is_doorstep_verified: bool = False
    gate: Optional[VerifiedGateResponse] = None
    assigned_agent_name: Optional[str] = None

    class Config:
        from_attributes = True


# --- Cadastre Search ---
class CadastreMatchRequest(BaseModel):
    query: str
    hub_id: Optional[int] = None
