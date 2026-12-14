"""
Multi-Tenant Commercial Seed Data for DropGrid SaaS Platform.
Seeds 2 independent business organizations, 3 Dispatch Hubs, role users, and realistic test dispatches.
"""

from datetime import datetime, timedelta
import secrets

from sqlalchemy.orm import Session

from app.gridpin import encode_gridpin
from app.models import DispatchHub, DispatchOrder, Organization, User, VerifiedGate
from app.routing import haversine_distance_km
from app.security import hash_password


def seed_database(db: Session):
    """Populate initial commercial SaaS tenants idempotently on empty DB."""
    if db.query(Organization).first():
        return

    # 1. Organizations (Multi-Tenant SaaS Customers)
    org_quickbox = Organization(
        name="QuickBox Express",
        slug="quickbox",
        industry="E-Commerce & 3PL",
        plan="Pro",
    )
    org_pulsemed = Organization(
        name="PulseMed Diagnostics",
        slug="pulsemed",
        industry="Healthcare Cold-Chain",
        plan="Starter",
    )
    db.add_all([org_quickbox, org_pulsemed])
    db.commit()
    db.refresh(org_quickbox)
    db.refresh(org_pulsemed)

    # 2. Commercial Dispatch Hubs across India cities
    hub_ggn = DispatchHub(
        org_id=org_quickbox.id,
        name="Gurugram Sector-14 Fulfillment Hub",
        code="GGN-14",
        city="Gurugram",
        area_name="Sector 14, DLF Phase 2 & MG Road",
        pincode="122001",
        service_radius_km=8.0,
        zone_tags="sector 14, dlf, mg road, cyberhub, iffco chowk, gurugram",
        latitude=28.47240,
        longitude=77.04360,
        phone="+91-124-4001100",
    )
    hub_blr = DispatchHub(
        org_id=org_quickbox.id,
        name="Bengaluru Indiranagar Dark Store",
        code="BLR-IND",
        city="Bengaluru",
        area_name="Indiranagar 100ft Rd, Domlur & HAL",
        pincode="560038",
        service_radius_km=8.0,
        zone_tags="indiranagar, domlur, hal, 100ft road, koramangala",
        latitude=12.97840,
        longitude=77.64080,
        phone="+91-80-4112233",
    )
    hub_noida = DispatchHub(
        org_id=org_pulsemed.id,
        name="Noida Sector-62 Clinical Hub",
        code="NOI-62",
        city="Noida",
        area_name="Sector 62, Indirapuram & Electronic City",
        pincode="201301",
        service_radius_km=10.0,
        zone_tags="sector 62, indirapuram, electronic city, noida",
        latitude=28.62790,
        longitude=77.36490,
        phone="+91-120-2409900",
    )
    db.add_all([hub_ggn, hub_blr, hub_noida])
    db.commit()
    db.refresh(hub_ggn)
    db.refresh(hub_blr)
    db.refresh(hub_noida)

    # 3. Three-Tier SaaS Users
    u_org_qb = User(
        org_id=org_quickbox.id,
        hub_id=None,
        username="admin_quickbox",
        email="ops@quickbox.io",
        full_name="Ananya Kapoor (Ops Director - QuickBox)",
        phone="+91-9810000001",
        password_hash=hash_password("org123"),
        role="ORG_ADMIN",
    )
    u_mgr_ggn = User(
        org_id=org_quickbox.id,
        hub_id=hub_ggn.id,
        username="manager_ggn",
        email="ggn14@quickbox.io",
        full_name="Rohan Verma (Hub Manager - GGN-14)",
        phone="+91-9811110001",
        password_hash=hash_password("hub123"),
        role="HUB_MANAGER",
    )
    u_mgr_blr = User(
        org_id=org_quickbox.id,
        hub_id=hub_blr.id,
        username="manager_blr",
        email="blr@quickbox.io",
        full_name="Divya Nair (Hub Manager - BLR-IND)",
        phone="+91-9880010002",
        password_hash=hash_password("hub123"),
        role="HUB_MANAGER",
    )
    u_rider_arjun = User(
        org_id=org_quickbox.id,
        hub_id=hub_ggn.id,
        username="rider_arjun",
        email="arjun@quickbox.io",
        full_name="Arjun Yadav (Field Rider - GGN-14)",
        phone="+91-9876543001",
        password_hash=hash_password("rider123"),
        role="FIELD_AGENT",
    )
    u_rider_kiran = User(
        org_id=org_quickbox.id,
        hub_id=hub_blr.id,
        username="rider_kiran",
        email="kiran@quickbox.io",
        full_name="Kiran Shetty (Field Rider - BLR-IND)",
        phone="+91-9876543002",
        password_hash=hash_password("rider123"),
        role="FIELD_AGENT",
    )
    u_mgr_pulse = User(
        org_id=org_pulsemed.id,
        hub_id=hub_noida.id,
        username="manager_pulsemed",
        email="ops@pulsemed.in",
        full_name="Dr. Meera Iyer (Dispatch Lead - PulseMed)",
        phone="+91-9910002200",
        password_hash=hash_password("hub123"),
        role="HUB_MANAGER",
    )
    u_rider_neha = User(
        org_id=org_pulsemed.id,
        hub_id=hub_noida.id,
        username="rider_neha",
        email="neha@pulsemed.in",
        full_name="Neha Rawat (Cold-Chain Rider - NOI-62)",
        phone="+91-9910002299",
        password_hash=hash_password("rider123"),
        role="FIELD_AGENT",
    )
    db.add_all(
        [u_org_qb, u_mgr_ggn, u_mgr_blr, u_rider_arjun, u_rider_kiran, u_mgr_pulse, u_rider_neha]
    )
    db.commit()
    for obj in [u_rider_arjun, u_rider_kiran, u_rider_neha]:
        db.refresh(obj)

    # 4. Pre-Verified Saved Gates (Reusable Cadastre Examples)
    gate_ggn_lat, gate_ggn_lon = 28.47850, 77.05020
    gate_ggn = VerifiedGate(
        org_id=org_quickbox.id,
        hub_id=hub_ggn.id,
        gridpin=encode_gridpin(gate_ggn_lat, gate_ggn_lon),
        latitude=gate_ggn_lat,
        longitude=gate_ggn_lon,
        gps_accuracy_meters=2.3,
        address_text="Tower B Gate 2, DLF Oakwood Estate, DLF Phase 2, Gurugram",
        landmark_notes="Security boom barrier left side, red intercom box",
        status="VERIFIED",
        confidence_score=3,
        tagged_by_agent_id=u_rider_arjun.id,
        tagged_by_agent_name=u_rider_arjun.full_name,
        verified_at=datetime.utcnow() - timedelta(days=1),
    )
    gate_ggn2_lat, gate_ggn2_lon = 28.46910, 77.04120
    gate_ggn2 = VerifiedGate(
        org_id=org_quickbox.id,
        hub_id=hub_ggn.id,
        gridpin=encode_gridpin(gate_ggn2_lat, gate_ggn2_lon),
        latitude=gate_ggn2_lat,
        longitude=gate_ggn2_lon,
        gps_accuracy_meters=2.0,
        address_text="Plot 42 Main Gate, Sector 14 Market, Gurugram",
        landmark_notes="Next to Apollo Pharmacy signboard, ground entrance",
        status="VERIFIED",
        confidence_score=2,
        tagged_by_agent_id=u_rider_arjun.id,
        tagged_by_agent_name=u_rider_arjun.full_name,
        verified_at=datetime.utcnow() - timedelta(days=3),
    )
    db.add_all([gate_ggn, gate_ggn2])
    db.commit()
    db.refresh(gate_ggn)
    db.refresh(gate_ggn2)

    # 5. Commercial Orders (Mix of verified doorstep orders, unmapped approximate orders, and unassigned queue)
    sample_orders = [
        {
            "org_id": org_quickbox.id,
            "hub": hub_ggn,
            "order_ref": "ORD-GGN-1001",
            "customer_name": "Siddharth Malhotra",
            "customer_phone": "+91-9811002211",
            "delivery_address": "Tower B Gate 2, DLF Oakwood Estate, DLF Phase 2, Gurugram",
            "pincode": "122001",
            "lat": gate_ggn.latitude,
            "lon": gate_ggn.longitude,
            "gate_id": gate_ggn.id,
            "agent_id": u_rider_arjun.id,
            "status": "OUT_FOR_DELIVERY",
        },
        {
            "org_id": org_quickbox.id,
            "hub": hub_ggn,
            "order_ref": "ORD-GGN-1002",
            "customer_name": "Priya Bansal",
            "customer_phone": "+91-9811003344",
            "delivery_address": "House 18, Behind Community Water Tank, Old DLF Colony, Sector 14, Gurugram",
            "pincode": "122001",
            "lat": 28.47480,
            "lon": 77.04680,
            "gate_id": None,
            "agent_id": u_rider_arjun.id,
            "status": "OUT_FOR_DELIVERY",
        },
        {
            "org_id": org_quickbox.id,
            "hub": hub_ggn.id and org_quickbox.id,
            "hub": hub_ggn,
            "order_ref": "ORD-GGN-1003",
            "customer_name": "Vikramaditya Rao",
            "customer_phone": "+91-9999112233",
            "delivery_address": "Building 8C Entrance, CyberHub Service Lane, Gurugram",
            "pincode": "122001",
            "lat": 28.49450,
            "lon": 77.08820,
            "gate_id": None,
            "agent_id": None,
            "status": "PENDING_ASSIGNMENT",
        },
        {
            "org_id": org_quickbox.id,
            "hub": hub_blr,
            "order_ref": "ORD-BLR-2001",
            "customer_name": "Karthik Subramanian",
            "customer_phone": "+91-9845001122",
            "delivery_address": "12th Main 100ft Rd, Near Metro Pillar 48, Indiranagar, Bengaluru",
            "pincode": "560038",
            "lat": 12.97620,
            "lon": 77.64250,
            "gate_id": None,
            "agent_id": u_rider_kiran.id,
            "status": "OUT_FOR_DELIVERY",
        },
        {
            "org_id": org_pulsemed.id,
            "hub": hub_noida,
            "order_ref": "MED-NOI-3001",
            "customer_name": "Fortis Diagnostic Wing",
            "customer_phone": "+91-9810998877",
            "delivery_address": "Block C Gate 1, Institutional Area, Sector 62, Noida",
            "pincode": "201301",
            "lat": 28.62510,
            "lon": 77.36720,
            "gate_id": None,
            "agent_id": u_rider_neha.id,
            "status": "OUT_FOR_DELIVERY",
        },
    ]

    for item in sample_orders:
        hub = item["hub"]
        dist = haversine_distance_km(hub.latitude, hub.longitude, item["lat"], item["lon"])
        order = DispatchOrder(
            org_id=item["org_id"],
            hub_id=hub.id,
            assigned_agent_id=item["agent_id"],
            gate_id=item["gate_id"],
            order_ref=item["order_ref"],
            customer_name=item["customer_name"],
            customer_phone=item["customer_phone"],
            delivery_address=item["delivery_address"],
            pincode=item["pincode"],
            latitude=item["lat"],
            longitude=item["lon"],
            distance_km=dist,
            status=item["status"],
            share_token=secrets.token_urlsafe(8),
        )
        db.add(order)

    db.commit()
