"""
Centralized Security Module for DropGrid SaaS.
Handles Salted SHA-256 passwords, HS256 JWT authentication, and strict role guards.
"""

from datetime import datetime, timedelta, timezone
import hashlib
import os
import secrets
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User

PASSWORD_SALT = os.environ.get("DROPGRID_SALT", "dropgrid_saas_secure_salt_2026")
JWT_SECRET = os.environ.get("DROPGRID_JWT_SECRET", "dropgrid_jwt_signing_secret_2026_dev_key")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 168  # 7 days

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Compute a salted SHA-256 digest for user credentials."""
    return hashlib.sha256((password + PASSWORD_SALT).encode("utf-8")).hexdigest()


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Constant-time check of user password against stored salted SHA-256 hash."""
    return secrets.compare_digest(hash_password(plain_password), password_hash)


def create_access_token(user: User) -> str:
    """Issue a signed HS256 JWT containing multi-tenant role & branch claims."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "username": user.username,
        "role": user.role,
        "org_id": user.org_id,
        "hub_id": user.hub_id,
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Verify signature & expiry on an incoming JWT."""
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate an interactive dashboard or rider user via Bearer JWT."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required (missing Bearer JWT).",
        )
    claims = decode_access_token(credentials.credentials)
    user_id = int(claims["sub"])
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account not found.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is deactivated.")
    return user


def require_roles(*allowed_roles: str):
    """Build a FastAPI dependency enforcing strict role authorization."""
    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied for role '{current_user.role}'.",
            )
        return current_user

    return _checker
