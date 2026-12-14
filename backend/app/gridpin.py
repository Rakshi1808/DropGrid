"""
DropGrid India GeoPin Engine (DIGIPIN-Compatible 4m x 4m National Spatial Grid).
Subdivides India's bounding box (2.5°N–38.5°N, 63.5°E–99.5°E) hierarchically into 4x4 grids.
At Level 10: ~3.8m x 3.8m doorstep resolution using 16 visual-confusion-free characters.
"""

import math
from typing import Any, Dict

GRID_ALPHABET = "23456789CFGHJKMP"
CHAR_TO_INDEX = {char: idx for idx, char in enumerate(GRID_ALPHABET)}

# India Sovereign Bounding Box (36.0° x 36.0°)
MIN_LAT = 2.5
MAX_LAT = 38.5
MIN_LON = 63.5
MAX_LON = 99.5

DEFAULT_PRECISION = 10


def encode_gridpin(lat: float, lon: float, precision: int = DEFAULT_PRECISION) -> str:
    """Encode India (lat, lon) into a 4m x 4m GeoPin string formatted as XXXX-XXXX-XX."""
    clamped_lat = max(MIN_LAT, min(MAX_LAT, lat))
    clamped_lon = max(MIN_LON, min(MAX_LON, lon))

    lat_min, lat_max = MIN_LAT, MAX_LAT
    lon_min, lon_max = MIN_LON, MAX_LON
    code_chars = []

    for _ in range(precision):
        lat_step = (lat_max - lat_min) / 4.0
        lon_step = (lon_max - lon_min) / 4.0

        row = min(3, max(0, int((clamped_lat - lat_min) / lat_step)))
        col = min(3, max(0, int((clamped_lon - lon_min) / lon_step)))

        code_chars.append(GRID_ALPHABET[row * 4 + col])

        lat_min = lat_min + row * lat_step
        lat_max = lat_min + lat_step
        lon_min = lon_min + col * lon_step
        lon_max = lon_min + lon_step

    raw_code = "".join(code_chars)
    if precision == 10:
        return f"{raw_code[:4]}-{raw_code[4:8]}-{raw_code[8:]}"
    if precision >= 8:
        return f"{raw_code[:4]}-{raw_code[4:]}"
    return raw_code


def decode_gridpin(gridpin_code: str) -> Dict[str, Any]:
    """Decode a GeoPin code back into center coordinates and exact 4m x 4m bounding box."""
    clean_code = gridpin_code.replace("-", "").strip().upper()
    lat_min, lat_max = MIN_LAT, MAX_LAT
    lon_min, lon_max = MIN_LON, MAX_LON

    for char in clean_code:
        if char not in CHAR_TO_INDEX:
            continue
        cell_index = CHAR_TO_INDEX[char]
        row = cell_index // 4
        col = cell_index % 4

        lat_step = (lat_max - lat_min) / 4.0
        lon_step = (lon_max - lon_min) / 4.0

        lat_min = lat_min + row * lat_step
        lat_max = lat_min + lat_step
        lon_min = lon_min + col * lon_step
        lon_max = lon_min + lon_step

    center_lat = (lat_min + lat_max) / 2.0
    center_lon = (lon_min + lon_max) / 2.0
    lat_meters = (lat_max - lat_min) * 111139.0
    lon_meters = (lon_max - lon_min) * 111139.0 * math.cos(math.radians(center_lat))

    return {
        "gridpin": gridpin_code.strip().upper(),
        "latitude": round(center_lat, 6),
        "longitude": round(center_lon, 6),
        "bbox": {
            "min_lat": round(lat_min, 6),
            "max_lat": round(lat_max, 6),
            "min_lon": round(lon_min, 6),
            "max_lon": round(lon_max, 6),
        },
        "cell_width_meters": round(lon_meters, 2),
        "cell_height_meters": round(lat_meters, 2),
    }
