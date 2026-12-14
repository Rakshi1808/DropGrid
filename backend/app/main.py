"""
DropGrid - Multi-Tenant Last-Mile Geo-Addressing & Delivery SaaS Server.
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.database import Base, SessionLocal, engine
from app.routes import approvals, auth, cadastre, hubs, orders
from app.seed_data import seed_database

# Create relational tables cleanly on startup
Base.metadata.create_all(bind=engine)

# Seed commercial multi-tenant demo data if database is empty
db_session = SessionLocal()
try:
    seed_database(db_session)
finally:
    db_session.close()

upload_dir = os.path.join(os.path.dirname(__file__), "..", "uploads")
os.makedirs(upload_dir, exist_ok=True)

app = FastAPI(
    title="DropGrid Geo-Addressing & Delivery SaaS",
    description="Commercial Multi-Tenant 4m x 4m India GeoPin Addressing, Verified Gate Cadastre & Last-Mile Dispatch SaaS",
    version="3.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=upload_dir), name="uploads")

app.include_router(auth.router)
app.include_router(hubs.router)
app.include_router(orders.router)
app.include_router(approvals.router)
app.include_router(cadastre.router)


@app.get("/")
def root():
    return {
        "service": "DropGrid Geo-Addressing & Delivery SaaS",
        "version": "3.0.0",
        "status": "online",
        "grid_standard": "India 4m x 4m Base-16 GridPin (2.5N-38.5N, 63.5E-99.5E)",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "healthy"}
