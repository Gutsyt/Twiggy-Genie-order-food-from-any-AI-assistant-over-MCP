from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import create_access_token, hash_password
from backend.app.models.models import User
from backend.app.schemas.schemas import EvalTokenRequest, EvalTokenResponse


router = APIRouter(prefix="/api/eval", tags=["evaluation"])


@router.post("/token", response_model=EvalTokenResponse)
def issue_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)):
    """
    MANDATORY EVALUATION API:
    Creates a fresh user with the supplied diet, allergens, city, and budget,
    and returns a JWT token that authenticates both REST and /mcp endpoints.
    """
    uid = f"eval_{uuid.uuid4().hex[:16]}"
    user = User(
        id=uid,
        email=f"{uid}@eval.twiggygenie.local",
        name=f"Eval User ({payload.city})",
        password_hash=hash_password(uuid.uuid4().hex),
        address=f"Central Avenue, {payload.city.strip()}",
        city=payload.city.strip(),
        diet=payload.diet,
        allergens=payload.allergens,
        default_budget=float(payload.budget),
        is_eval=True,
    )
    db.add(user)
    db.commit()

    token = create_access_token(
        user.id,
        extra_claims={
            "diet": user.diet,
            "city": user.city,
            "is_eval": True,
        },
    )
    return EvalTokenResponse(token=token)
