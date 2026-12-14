# 💠 DropGrid — 4m × 4m GeoPin Addressing & Last-Mile Delivery SaaS

**DropGrid** is a multi-tenant last-mile delivery and spatial addressing platform built for e-commerce fleets, quick-commerce dark stores, logistics hubs, and healthcare couriers across India.

Every verified doorstep entrance is anchored to an offline-computable **4m × 4m GeoPin** (`2.5°N–38.5°N, 63.5°E–99.5°E`, Base-16 alphabet `23456789CFGHJKMP`). Riders navigate directly to any order or saved gate pin with one tap, tag new doorsteps with GPS + photo proof, and automatically reuse verified gates on repeat deliveries.

---

## Core Capabilities

- **Multi-Tenant Organizations & Regional Dispatch Hubs:** Each business manages regional hubs with dynamic Haversine `service_radius_km` geofences, optional zone tags, and PIN prefix routing.
- **4m × 4m GeoPin Cadastre Reuse:** Repeat deliveries to verified addresses reuse the exact front-gate coordinates and `4m × 4m` bounding cell (`VerifiedGate`), enabling 1-tap rider confirmation without duplicate map searches.
- **Interactive Tap-Any-Pin Rider Routing:** Field riders tap any order pin (`📦`) or saved Verified Gate (`✓`) directly on the map to launch turn-by-turn road routing (`OSRM` with automatic Haversine `1.25×` offline fallback).
- **Customer 1-Click Doorstep Pin-Share (`/?share=<token>`):** Shareable zero-login link allowing recipients to drop their exact front-gate pin ahead of delivery.
- **Proof Verification Workflow:** Hub Managers review new rider gate tags (GPS accuracy, landmark clue, gate photo) before promoting them to the reusable Verified Gate Cadastre.
- **Responsive Web Console + Native Android APK (`DropGrid.apk`):** Built for both desktop command centers and field smartphones (`com.dropgrid.app`).

---

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy ORM, SQLite (`dropgrid.db`, `PRAGMA foreign_keys=ON`), PyJWT (HS256), HTTPX (`OSRM`), Uvicorn
- **Frontend & Mobile:** React 18, Vite 5, Leaflet (OpenStreetMap + Esri Satellite tiles), Capacitor Android (`com.dropgrid.app`)

---

## Running Locally

### 1. Backend (FastAPI)
```bash
cd backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (Vite HTTPS Dev Server)
```bash
cd frontend
npm run dev -- --host 0.0.0.0 --port 3000
```
Web App: `https://localhost:3000/`

### 3. Build Android APK (`DropGrid.apk`)
```bash
cd frontend
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

---

## Seeded Demo Accounts

| Tenant | Role | Username | Password | Scope |
| :--- | :--- | :--- | :--- | :--- |
| **QuickBox Express** | Org Admin | `admin_quickbox` | `org123` | All QuickBox Hubs (`GGN-14`, `BLR-IND`) |
| **QuickBox Express** | Hub Manager | `manager_ggn` | `hub123` | Gurugram Sector-14 Hub |
| **QuickBox Express** | Hub Manager | `manager_blr` | `hub123` | Bengaluru Indiranagar Dark Store |
| **QuickBox Express** | Field Rider | `rider_arjun` | `rider123` | Gurugram Sector-14 Beat |
| **QuickBox Express** | Field Rider | `rider_kiran` | `rider123` | Bengaluru Indiranagar Beat |
| **PulseMed Diagnostics** | Hub Manager | `manager_pulsemed` | `hub123` | Noida Sector-62 Clinical Hub |
| **PulseMed Diagnostics** | Field Rider | `rider_neha` | `rider123` | Noida Sector-62 Beat |
