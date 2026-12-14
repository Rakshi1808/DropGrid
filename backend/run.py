"""
Entry point to launch the DropGrid FastAPI Backend Server.
"""

import uvicorn

if __name__ == "__main__":
    print("=" * 60)
    print("  DROPGRID - Geo-Addressing & Last-Mile Delivery SaaS")
    print("  Backend Running at: http://0.0.0.0:8000")
    print("  Swagger API Docs:   http://127.0.0.1:8000/docs")
    print("=" * 60)
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
