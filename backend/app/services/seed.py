from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.core.database import SessionLocal, init_db
from backend.app.core.security import hash_password
from backend.app.models.models import Dish, Restaurant, User
from backend.app.schemas.schemas import normalize_allergen


def _safe_allergens(raw: Any) -> list[str] | None:
    """
    Preserve missing allergen metadata as None so guardrails can block unsafe assumptions.
    Empty list [] means verified allergen-free in the dataset.
    """
    if raw is None:
        return None
    if isinstance(raw, list):
        return sorted({normalize_allergen(str(a)) for a in raw if str(a).strip()})
    if isinstance(raw, str):
        s = raw.strip()
        if not s:
            return []
        return sorted({normalize_allergen(a) for a in s.split(";") if a.strip()})
    return None


def seed_database(db: Session, dataset_dir: Path | None = None) -> dict[str, int]:
    settings = get_settings()
    data_path = dataset_dir or Path(settings.dataset_dir)

    restaurants_file = data_path / "restaurants.json"
    dishes_file = data_path / "dishes.json"

    if not restaurants_file.exists() or not dishes_file.exists():
        raise FileNotFoundError(f"Dataset files not found in {data_path}")

    with open(restaurants_file, "r", encoding="utf-8") as f:
        restaurants_data = json.load(f)
    with open(dishes_file, "r", encoding="utf-8") as f:
        dishes_data = json.load(f)

    rest_inserted = 0
    rest_updated = 0
    existing_restaurants = {r.id: r for r in db.query(Restaurant).all()}

    for item in restaurants_data:
        rid = str(item["id"]).strip()
        vals = {
            "name": str(item.get("name", "")).strip(),
            "city": str(item.get("city", "")).strip(),
            "cuisine": str(item.get("cuisine", "")).strip(),
            # Stored verbatim as untrusted data; sanitized only when presented to LLM prompts
            "description": str(item.get("description") or "").strip(),
            "lat": float(item["lat"]),
            "lng": float(item["lng"]),
            "rating": float(item.get("rating", 0.0)),
            "open_hours": str(item.get("open_hours") or "10:00-23:00").strip(),
            "is_open": bool(item.get("is_open", True)),
            "price_band": int(item.get("price_band", 2)),
        }
        if rid in existing_restaurants:
            row = existing_restaurants[rid]
            for k, v in vals.items():
                setattr(row, k, v)
            rest_updated += 1
        else:
            db.add(Restaurant(id=rid, **vals))
            rest_inserted += 1

    db.flush()

    dish_inserted = 0
    dish_updated = 0
    existing_dishes = {d.id: d for d in db.query(Dish).all()}

    for item in dishes_data:
        did = str(item["id"]).strip()
        veg_raw = str(item.get("veg_type", "veg")).strip().lower()
        if veg_raw not in ("veg", "egg", "nonveg"):
            veg_raw = "nonveg"
        vals = {
            "restaurant_id": str(item["restaurant_id"]).strip(),
            "name": str(item.get("name", "")).strip(),
            "veg_type": veg_raw,
            "jain_friendly": bool(item.get("jain_friendly", False)),
            "spice_level": int(item.get("spice_level", 0) or 0),
            "allergens": _safe_allergens(item.get("allergens")),
            "price": float(item["price"]),
            "prep_minutes": int(item.get("prep_minutes", 15)),
            "rating": float(item.get("rating", 0.0)),
        }
        if did in existing_dishes:
            row = existing_dishes[did]
            for k, v in vals.items():
                setattr(row, k, v)
            dish_updated += 1
        else:
            db.add(Dish(id=did, **vals))
            dish_inserted += 1

    # Ensure a convenient demo user exists for quick manual exploration
    demo_email = "demo@twiggygenie.app"
    if not db.query(User).filter(User.email == demo_email).first():
        db.add(
            User(
                id="user_demo_twiggy",
                email=demo_email,
                name="Demo Foodie",
                password_hash=hash_password("TwiggyDemo123!"),
                address="Indiranagar 100 Feet Road, Bengaluru",
                city="Bengaluru",
                diet="veg",
                allergens=["peanut"],
                default_budget=600.0,
                is_eval=False,
            )
        )

    db.commit()
    return {
        "restaurants_inserted": rest_inserted,
        "restaurants_updated": rest_updated,
        "dishes_inserted": dish_inserted,
        "dishes_updated": dish_updated,
        "restaurants_total": len(restaurants_data),
        "dishes_total": len(dishes_data),
    }


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        summary = seed_database(db)
        print(f"Seed complete: {summary}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
