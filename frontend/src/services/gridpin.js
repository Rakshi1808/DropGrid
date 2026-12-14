/**
 * DropGrid Client-Side India 4m x 4m GeoPin Engine (DIGIPIN-Compatible).
 * Pure mathematical 10-level recursive 4x4 grid with 100% Python backend parity.
 */

const GRID_ALPHABET = "23456789CFGHJKMP";
const CHAR_TO_INDEX = {};
for (let i = 0; i < GRID_ALPHABET.length; i++) {
  CHAR_TO_INDEX[GRID_ALPHABET[i]] = i;
}

const MIN_LAT = 2.5;
const MAX_LAT = 38.5;
const MIN_LON = 63.5;
const MAX_LON = 99.5;

export function encodeGridPin(lat, lon, precision = 10) {
  const clampedLat = Math.max(MIN_LAT, Math.min(MAX_LAT, lat));
  const clampedLon = Math.max(MIN_LON, Math.min(MAX_LON, lon));

  let latMin = MIN_LAT;
  let latMax = MAX_LAT;
  let lonMin = MIN_LON;
  let lonMax = MAX_LON;

  const codeChars = [];
  for (let i = 0; i < precision; i++) {
    const latStep = (latMax - latMin) / 4.0;
    const lonStep = (lonMax - lonMin) / 4.0;

    const row = Math.min(3, Math.max(0, Math.floor((clampedLat - latMin) / latStep)));
    const col = Math.min(3, Math.max(0, Math.floor((clampedLon - lonMin) / lonStep)));

    codeChars.push(GRID_ALPHABET[row * 4 + col]);
    latMin = latMin + row * latStep;
    latMax = latMin + latStep;
    lonMin = lonMin + col * lonStep;
    lonMax = lonMin + lonStep;
  }

  const rawCode = codeChars.join("");
  if (precision === 10) {
    return `${rawCode.slice(0, 4)}-${rawCode.slice(4, 8)}-${rawCode.slice(8)}`;
  }
  if (precision >= 8) {
    return `${rawCode.slice(0, 4)}-${rawCode.slice(4)}`;
  }
  return rawCode;
}

export function decodeGridPin(gridpinCode) {
  const cleanCode = (gridpinCode || "").replace(/-/g, "").trim().toUpperCase();
  let latMin = MIN_LAT;
  let latMax = MAX_LAT;
  let lonMin = MIN_LON;
  let lonMax = MAX_LON;

  for (let i = 0; i < cleanCode.length; i++) {
    const char = cleanCode[i];
    if (!(char in CHAR_TO_INDEX)) continue;
    const idx = CHAR_TO_INDEX[char];
    const row = Math.floor(idx / 4);
    const col = idx % 4;

    const latStep = (latMax - latMin) / 4.0;
    const lonStep = (lonMax - lonMin) / 4.0;

    latMin = latMin + row * latStep;
    latMax = latMin + latStep;
    lonMin = lonMin + col * lonStep;
    lonMax = lonMin + lonStep;
  }

  return {
    latitude: Number(((latMin + latMax) / 2.0).toFixed(6)),
    longitude: Number(((lonMin + lonMax) / 2.0).toFixed(6)),
    bbox: {
      min_lat: latMin,
      max_lat: latMax,
      min_lon: lonMin,
      max_lon: lonMax,
    },
  };
}
