"""
DropGrid Generalized Spatial Routing & Dynamic Radius Geofencing Engine.
Works anywhere in India using configurable Hub radius (km) and optional zone tags.
"""

import math
from typing import Any, Dict, List, Optional
import httpx

EARTH_RADIUS_KM = 6371.0088


def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute straight-line great-circle distance between two coordinates in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(EARTH_RADIUS_KM * c, 3)


def check_hub_geofence(
    target_hub,
    delivery_address: str,
    pincode: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
    all_org_hubs: List,
) -> Dict[str, Any]:
    """
    Validate an incoming order against a hub's zone tags and dynamic Haversine service radius.
    If outside radius or explicitly tagged for another hub in the organization, suggest transfer.
    """
    address_lower = (delivery_address or "").lower()
    clean_pin = (pincode or "").strip()

    # 1. Coordinate distance check against Hub service_radius_km
    if latitude is not None and longitude is not None:
        dist_km = haversine_distance_km(
            target_hub.latitude, target_hub.longitude, latitude, longitude
        )
        max_radius = float(target_hub.service_radius_km or 8.0)
        if dist_km > max_radius:
            # Find nearest alternative hub within its radius inside same organization
            best_hub = None
            best_dist = dist_km
            for other in all_org_hubs:
                if other.id == target_hub.id:
                    continue
                d_other = haversine_distance_km(other.latitude, other.longitude, latitude, longitude)
                if d_other <= float(other.service_radius_km or 8.0) and d_other < best_dist:
                    best_dist = d_other
                    best_hub = other

            if best_hub:
                return {
                    "allowed": False,
                    "suggested_hub_id": best_hub.id,
                    "suggested_hub_name": best_hub.name,
                    "message": (
                        f"Out of Hub Radius: Target is {dist_km} km from {target_hub.name} "
                        f"(limit: {max_radius} km). Route to {best_hub.name} ({best_dist} km) instead."
                    ),
                }
            return {
                "allowed": False,
                "message": (
                    f"Out of Service Radius: Selected pin is {dist_km} km from {target_hub.name}, "
                    f"exceeding its {max_radius} km radius."
                ),
            }

    # 2. Optional zone tag check across hubs in the same organization
    target_tags = [t.strip().lower() for t in (target_hub.zone_tags or "").split(",") if t.strip()]
    matched_target = any(tag in address_lower for tag in target_tags)
    if not matched_target:
        for other in all_org_hubs:
            if other.id == target_hub.id:
                continue
            other_tags = [t.strip().lower() for t in (other.zone_tags or "").split(",") if t.strip()]
            if any(tag in address_lower for tag in other_tags):
                return {
                    "allowed": False,
                    "suggested_hub_id": other.id,
                    "suggested_hub_name": other.name,
                    "message": (
                        f"Zone Conflict: '{delivery_address}' matches zone tags for "
                        f"{other.name} ({other.city}). Dispatch from {other.code} instead."
                    ),
                }

    # 3. Optional PIN code prefix check (different city PIN mismatch if explicitly specified & hub has PIN)
    if clean_pin and target_hub.pincode and len(clean_pin) == 6 and len(target_hub.pincode) == 6:
        if clean_pin[:3] != target_hub.pincode[:3]:
            for other in all_org_hubs:
                if other.id != target_hub.id and other.pincode[:3] == clean_pin[:3]:
                    return {
                        "allowed": False,
                        "suggested_hub_id": other.id,
                        "suggested_hub_name": other.name,
                        "message": (
                            f"City PIN Prefix Mismatch: PIN {clean_pin} matches {other.city} "
                            f"({other.name}), not {target_hub.city}."
                        ),
                    }

    return {"allowed": True, "message": "Hub geofence verified."}


def generate_fallback_waypoints(
    start_lat: float, start_lon: float, end_lat: float, end_lon: float, steps: int = 6
) -> List[List[float]]:
    """Build deterministic fallback polyline waypoints when OSRM is unreachable."""
    waypoints = []
    for i in range(steps + 1):
        fraction = i / float(steps)
        lat = start_lat + (end_lat - start_lat) * fraction
        lon = start_lon + (end_lon - start_lon) * fraction
        if 0 < i < steps:
            jitter = math.sin(fraction * math.pi) * 0.0003
            lat += jitter
            lon -= jitter * 0.5
        waypoints.append([round(lat, 6), round(lon, 6)])
    return waypoints


async def get_road_route(
    start_lat: float, start_lon: float, end_lat: float, end_lon: float
) -> Dict[str, Any]:
    """Fetch navigable OSRM driving route with automatic Haversine offline estimate fallback."""
    osrm_url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{start_lon},{start_lat};{end_lon},{end_lat}?overview=full&geometries=geojson"
    )
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.get(osrm_url)
            if response.status_code == 200:
                data = response.json()
                if data.get("routes"):
                    primary = data["routes"][0]
                    coords_lat_lon = [[c[1], c[0]] for c in primary["geometry"]["coordinates"]]
                    return {
                        "source": "osrm",
                        "distance_km": round(primary["distance"] / 1000.0, 3),
                        "duration_minutes": round(primary["duration"] / 60.0, 1),
                        "coordinates": coords_lat_lon,
                    }
    except Exception:
        pass

    straight_dist = haversine_distance_km(start_lat, start_lon, end_lat, end_lon)
    est_distance_km = round(straight_dist * 1.25, 3)
    est_duration_mins = round((est_distance_km / 25.0) * 60, 1)
    return {
        "source": "offline_estimate",
        "distance_km": est_distance_km,
        "duration_minutes": est_duration_mins,
        "coordinates": generate_fallback_waypoints(start_lat, start_lon, end_lat, end_lon),
    }
