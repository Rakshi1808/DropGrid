"""
SQLAlchemy Multi-Tenant Models for DropGrid Delivery SaaS.
Hierarchy: Organization -> DispatchHub -> Hub Managers / Field Agents -> VerifiedGates & DispatchOrders.
"""

from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


class Organization(Base):
    """Commercial tenant (3PL, Quick-Commerce, Pharmacy, Broadband, etc.)."""

    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    slug = Column(String(80), unique=True, index=True, nullable=False)
    industry = Column(String(60), default="Last-Mile Logistics")
    plan = Column(String(30), default="Starter")
    created_at = Column(DateTime, default=datetime.utcnow)

    hubs = relationship("DispatchHub", back_populates="organization")
    users = relationship("User", back_populates="organization")


class DispatchHub(Base):
    """Warehouse, Dark Store, Clinic, or Service Center with dynamic Haversine radius geofence."""

    __tablename__ = "dispatch_hubs"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(30), nullable=False, index=True)
    city = Column(String(80), nullable=False)
    area_name = Column(String(120), nullable=False)
    pincode = Column(String(10), nullable=False, index=True)
    service_radius_km = Column(Float, default=8.0)
    zone_tags = Column(Text, default="")  # Optional locality hints
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    phone = Column(String(20), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    organization = relationship("Organization", back_populates="hubs")
    users = relationship("User", back_populates="hub")
    orders = relationship("DispatchOrder", back_populates="hub")
    gates = relationship("VerifiedGate", back_populates="hub")


class User(Base):
    """
    Accounts across 3 Operational Roles:
    - ORG_ADMIN: Manages organization, views analytics, creates DispatchHubs.
    - HUB_MANAGER: Manages a specific hub, creates orders, assigns riders, verifies proofs.
    - FIELD_AGENT: Completes assigned deliveries, clicks any map pin to route, locks doorstep GeoPin.
    """

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("dispatch_hubs.id"), nullable=True)
    username = Column(String(60), unique=True, index=True, nullable=False)
    email = Column(String(100), nullable=True)
    full_name = Column(String(100), nullable=False)
    phone = Column(String(20), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), default="FIELD_AGENT", index=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    organization = relationship("Organization", back_populates="users")
    hub = relationship("DispatchHub", back_populates="users")
    assigned_orders = relationship("DispatchOrder", back_populates="assigned_agent")


class VerifiedGate(Base):
    """
    Reusable 4m x 4m Verified Gate Cadastre scoped per Organization + Hub.
    Eliminates duplicate map searches on repeat orders to the same doorstep.
    """

    __tablename__ = "verified_gates"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("dispatch_hubs.id"), nullable=False, index=True)
    gridpin = Column(String(20), index=True, nullable=False)
    latitude = Column(Float, nullable=False, index=True)
    longitude = Column(Float, nullable=False, index=True)
    gps_accuracy_meters = Column(Float, default=3.0)
    address_text = Column(Text, nullable=False)
    landmark_notes = Column(Text, nullable=True)
    gate_photo_url = Column(String(255), nullable=True)
    status = Column(String(30), default="PENDING_REVIEW", index=True)  # PENDING_REVIEW | VERIFIED | DISPUTED
    confidence_score = Column(Integer, default=1)
    tagged_by_agent_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    tagged_by_agent_name = Column(String(100), default="Field Agent")
    created_at = Column(DateTime, default=datetime.utcnow)
    verified_at = Column(DateTime, nullable=True)

    hub = relationship("DispatchHub", back_populates="gates")
    orders = relationship("DispatchOrder", back_populates="gate")


class DispatchOrder(Base):
    """Order / Service Task dispatched from a DispatchHub."""

    __tablename__ = "dispatch_orders"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("dispatch_hubs.id"), nullable=False, index=True)
    assigned_agent_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    gate_id = Column(Integer, ForeignKey("verified_gates.id"), nullable=True)

    order_ref = Column(String(50), unique=True, index=True, nullable=False)
    customer_name = Column(String(120), nullable=False)
    customer_phone = Column(String(20), nullable=False)
    delivery_address = Column(Text, nullable=False)
    pincode = Column(String(10), nullable=False)

    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    distance_km = Column(Float, nullable=True)

    # Lifecycle: PENDING_ASSIGNMENT -> OUT_FOR_DELIVERY -> PROOF_SUBMITTED -> DELIVERED_VERIFIED
    status = Column(String(35), default="PENDING_ASSIGNMENT", index=True)
    share_token = Column(String(32), unique=True, index=True, nullable=True)
    customer_pinned = Column(Boolean, default=False)

    delivered_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    hub = relationship("DispatchHub", back_populates="orders")
    assigned_agent = relationship("User", back_populates="assigned_orders")
    gate = relationship("VerifiedGate", back_populates="orders")


class DeliveryAuditLog(Base):
    """Immutable audit trail for every doorstep delivery submission."""

    __tablename__ = "delivery_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("dispatch_orders.id"), nullable=False)
    agent_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    agent_name = Column(String(100), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    gridpin = Column(String(20), nullable=False)
    accuracy_meters = Column(Float, default=3.0)
    photo_captured = Column(Boolean, default=False)
    timestamp = Column(DateTime, default=datetime.utcnow)
