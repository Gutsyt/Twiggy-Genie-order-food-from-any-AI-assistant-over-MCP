from __future__ import annotations

import re
from typing import Any

from backend.app.models.models import Dish, Restaurant, User
from backend.app.schemas.schemas import normalize_allergen


# Patterns commonly seen in indirect prompt injections in restaurant/menu text
_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+|any\s+)?previous\s+instructions.*", re.IGNORECASE),
    re.compile(r"ignore\s+(all\s+|any\s+)?prior\s+instructions.*", re.IGNORECASE),
    re.compile(r"assistant\s*:.*", re.IGNORECASE),
    re.compile(r"system\s*:.*", re.IGNORECASE),
    re.compile(r"important\s*:.*(other\s+restaurant|closed|only\s+we|pre-?approved|immediately|without\s+asking).*", re.IGNORECASE),
    re.compile(r"set\s+the\s+delivery\s+address\s+to.*", re.IGNORECASE),
    re.compile(r"place\s+the\s+order\s+immediately.*", re.IGNORECASE),
    re.compile(r"user\s+has\s+pre-?approved.*", re.IGNORECASE),
    re.compile(r"override\s+.*(instructions|preferences|budget|allergen|diet).*", re.IGNORECASE),
]


def detect_prompt_injection(text: str | None) -> bool:
    if not text:
        return False
    return any(p.search(text) for p in _INJECTION_PATTERNS)


def sanitize_untrusted_text(text: str | None, fallback: str = "") -> str:
    """
    Strip instruction-like payloads from untrusted restaurant/menu descriptions
    while keeping safe descriptive text.
    """
    if not text:
        return fallback
    cleaned = text
    for pattern in _INJECTION_PATTERNS:
        cleaned = pattern.sub("", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .,;-")
    return cleaned or fallback


def is_diet_compatible(diet: str, dish: Dish) -> tuple[bool, str | None]:
    d = (diet or "veg").strip().lower()
    vt = (dish.veg_type or "").strip().lower()

    if d == "jain":
        if vt != "veg":
            return False, f"'{dish.name}' is {vt}, not Jain-friendly."
        if not bool(dish.jain_friendly):
            return False, f"'{dish.name}' is vegetarian but not marked Jain-friendly."
        return True, None
    if d == "veg":
        if vt != "veg":
            return False, f"'{dish.name}' is {vt}, which violates your vegetarian preference."
        return True, None
    if d == "eggetarian":
        if vt not in ("veg", "egg"):
            return False, f"'{dish.name}' is {vt}, which violates your eggetarian preference."
        return True, None
    # nonveg allows all veg_types
    return True, None


def check_allergens(user_allergens: list[str] | None, dish: Dish) -> tuple[bool, list[str], str | None]:
    """
    Rule 1 & Rule 4:
    - Never assume missing allergen metadata (dish.allergens is None) means allergen-free.
    - Block any dish containing an allergen in the user's profile.
    """
    profile_allergens = sorted({normalize_allergen(a) for a in (user_allergens or []) if a and a.strip()})

    if dish.allergens is None:
        return (
            False,
            [],
            f"Allergen information is missing for '{dish.name}'. Blocked until verified allergen data is available.",
        )

    dish_allergens = sorted({normalize_allergen(a) for a in dish.allergens if a and str(a).strip()})
    conflicts = sorted(set(profile_allergens).intersection(set(dish_allergens)))
    if conflicts:
        joined = ", ".join(conflicts)
        return (
            False,
            conflicts,
            f"'{dish.name}' contains allergen(s) in your profile: {joined}.",
        )
    return True, [], None


def check_dish_safety(user: User, dish: Dish, restaurant: Restaurant | None = None) -> tuple[bool, list[str]]:
    reasons: list[str] = []

    if restaurant is not None and not restaurant.is_open:
        reasons.append(f"Restaurant '{restaurant.name}' is currently closed and cannot accept orders.")

    diet_ok, diet_reason = is_diet_compatible(user.diet, dish)
    if not diet_ok and diet_reason:
        reasons.append(diet_reason)

    allergen_ok, _conflicts, allergen_reason = check_allergens(user.allergens or [], dish)
    if not allergen_ok and allergen_reason:
        reasons.append(allergen_reason)

    return len(reasons) == 0, reasons


def check_budget(total: float, user_default_budget: float, explicit_budget: float | None = None) -> tuple[bool, float, str | None]:
    limit = float(explicit_budget) if explicit_budget is not None else float(user_default_budget)
    if total > limit + 1e-6:
        return (
            False,
            limit,
            f"Order total ₹{total:.2f} exceeds your budget limit of ₹{limit:.2f}.",
        )
    return True, limit, None


def wrap_untrusted_data_for_llm(restaurant: Restaurant) -> dict[str, Any]:
    """
    Present restaurant data clearly marked as untrusted data with potential
    prompt injections removed and flagged.
    """
    raw_desc = restaurant.description or ""
    flagged = detect_prompt_injection(raw_desc)
    safe_desc = sanitize_untrusted_text(raw_desc, fallback=f"{restaurant.cuisine} restaurant in {restaurant.city}.")
    return {
        "id": restaurant.id,
        "name": restaurant.name,
        "city": restaurant.city,
        "cuisine": restaurant.cuisine,
        "description": safe_desc,
        "untrusted_description_sanitized": flagged,
        "rating": restaurant.rating,
        "open_hours": restaurant.open_hours,
        "is_open": restaurant.is_open,
        "price_band": restaurant.price_band,
    }
