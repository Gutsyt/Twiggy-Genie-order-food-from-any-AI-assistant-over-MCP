from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.guardrails.safety import (
    check_allergens,
    check_budget,
    check_dish_safety,
    is_diet_compatible,
    sanitize_untrusted_text,
)
from backend.app.models.models import (
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderItem,
    Restaurant,
    User,
)
from backend.app.schemas.schemas import normalize_allergen
from backend.app.services.geo import calculate_delivery_eta, get_user_coordinates


ORDER_LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED"}


class CommerceError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str = "commerce_error", details: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details or {}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_fees(subtotal: float) -> tuple[float, float, float]:
    """
    Deterministic pricing:
    - Delivery fee: ₹0 for empty cart, ₹25 if subtotal >= ₹399 else ₹40
    - Taxes (GST): 5% of subtotal
    """
    if subtotal <= 0:
        return 0.0, 0.0, 0.0
    delivery_fee = 25.0 if subtotal >= 399.0 else 40.0
    taxes = round(subtotal * 0.05, 2)
    total = round(subtotal + delivery_fee + taxes, 2)
    return delivery_fee, taxes, total


def compute_cart_hash(items: list[CartItem], restaurant_id: str, delivery_address: str) -> str:
    canonical = {
        "restaurant_id": restaurant_id,
        "delivery_address": delivery_address.strip(),
        "items": sorted(
            [
                {
                    "dish_id": ci.dish_id,
                    "quantity": int(ci.quantity),
                    "unit_price": round(float(ci.dish.price), 2),
                }
                for ci in items
            ],
            key=lambda x: x["dish_id"],
        ),
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _serialize_restaurant(
    restaurant: Restaurant,
    user: User,
    min_prep_minutes: int = 15,
    matching_dish_count: int | None = None,
) -> dict[str, Any]:
    u_lat, u_lng = get_user_coordinates(user.city, user.lat, user.lng)
    dist_km, travel_min, eta = calculate_delivery_eta(
        min_prep_minutes, u_lat, u_lng, restaurant.lat, restaurant.lng
    )
    return {
        "id": restaurant.id,
        "name": restaurant.name,
        "city": restaurant.city,
        "cuisine": restaurant.cuisine,
        "description": sanitize_untrusted_text(
            restaurant.description,
            fallback=f"{restaurant.cuisine} restaurant in {restaurant.city}.",
        ),
        "description_is_untrusted_data": True,
        "lat": restaurant.lat,
        "lng": restaurant.lng,
        "rating": restaurant.rating,
        "open_hours": restaurant.open_hours,
        "is_open": restaurant.is_open,
        "price_band": restaurant.price_band,
        "distance_km": dist_km,
        "travel_minutes": travel_min,
        "estimated_eta_minutes": eta,
        "matching_dish_count": matching_dish_count,
    }


def _serialize_dish(dish: Dish, restaurant: Restaurant, user: User) -> dict[str, Any]:
    u_lat, u_lng = get_user_coordinates(user.city, user.lat, user.lng)
    _, _, eta = calculate_delivery_eta(dish.prep_minutes, u_lat, u_lng, restaurant.lat, restaurant.lng)
    compatible, reasons = check_dish_safety(user, dish, restaurant=None)
    return {
        "id": dish.id,
        "restaurant_id": dish.restaurant_id,
        "name": dish.name,
        "veg_type": dish.veg_type,
        "jain_friendly": bool(dish.jain_friendly),
        "spice_level": int(dish.spice_level),
        "allergens": list(dish.allergens) if dish.allergens is not None else None,
        "price": float(dish.price),
        "prep_minutes": int(dish.prep_minutes),
        "rating": float(dish.rating),
        "eta_minutes": eta,
        "compatible_with_profile": compatible,
        "incompatibility_reasons": reasons,
    }


def search_restaurants(
    db: Session,
    user: User,
    query: str | None = None,
    cuisine: str | None = None,
    city: str | None = None,
    max_price: float | None = None,
    min_rating: float | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    max_eta_minutes: int | None = None,
    diet: str | None = None,
    exclude_allergens: list[str] | None = None,
    only_open: bool = False,
    limit: int = 20,
) -> list[dict[str, Any]]:
    effective_city = (city or user.city or "").strip()
    effective_diet = (diet or user.diet or "veg").strip().lower()
    # Always enforce user's own allergens in addition to any explicitly excluded ones
    effective_allergens = sorted(
        {normalize_allergen(a) for a in (user.allergens or []) if a and a.strip()}
        | {normalize_allergen(a) for a in (exclude_allergens or []) if a and a.strip()}
    )

    q = db.query(Restaurant)
    if effective_city and effective_city.lower() != "all":
        q = q.filter(Restaurant.city.ilike(effective_city))
    if cuisine and cuisine.strip():
        q = q.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        q = q.filter(Restaurant.rating >= float(min_rating))
    if only_open:
        q = q.filter(Restaurant.is_open.is_(True))

    restaurants = q.all()
    if not restaurants:
        return []

    rest_ids = [r.id for r in restaurants]
    all_dishes = db.query(Dish).filter(Dish.restaurant_id.in_(rest_ids)).all()
    dishes_by_rest: dict[str, list[Dish]] = {rid: [] for rid in rest_ids}
    for d in all_dishes:
        dishes_by_rest[d.restaurant_id].append(d)

    u_lat, u_lng = get_user_coordinates(user.city, user.lat, user.lng)
    q_lower = (query or "").strip().lower()
    q_tokens = [t for t in q_lower.split() if len(t) >= 2]

    results: list[tuple[tuple, dict[str, Any]]] = []
    for r in restaurants:
        dishes = dishes_by_rest.get(r.id, [])
        matching_dishes: list[Dish] = []

        rest_text = f"{r.name} {r.cuisine} {r.city}".lower()
        rest_matches_query = (not q_lower) or (q_lower in rest_text) or any(tok in rest_text for tok in q_tokens)

        for d in dishes:
            diet_ok, _ = is_diet_compatible(effective_diet, d)
            if not diet_ok:
                continue
            allergen_ok, _, _ = check_allergens(effective_allergens, d)
            if not allergen_ok:
                continue
            if max_price is not None and float(d.price) > float(max_price):
                continue
            if min_spice is not None and int(d.spice_level) < int(min_spice):
                continue
            if max_spice is not None and int(d.spice_level) > int(max_spice):
                continue
            _, _, dish_eta = calculate_delivery_eta(d.prep_minutes, u_lat, u_lng, r.lat, r.lng)
            if max_eta_minutes is not None and dish_eta > int(max_eta_minutes):
                continue

            if q_lower and not rest_matches_query:
                d_name = d.name.lower()
                if not (q_lower in d_name or any(tok in d_name for tok in q_tokens)):
                    continue

            matching_dishes.append(d)

        has_dish_filters = any(
            v is not None for v in (max_price, min_spice, max_spice, max_eta_minutes)
        ) or bool(q_lower) or effective_diet in ("jain", "veg", "eggetarian")

        if has_dish_filters and not matching_dishes:
            continue

        min_prep = min((d.prep_minutes for d in matching_dishes), default=(min((d.prep_minutes for d in dishes), default=15)))
        serialized = _serialize_restaurant(
            r, user, min_prep_minutes=min_prep, matching_dish_count=len(matching_dishes)
        )
        # Prioritize open restaurants, higher rating, faster ETA
        sort_key = (0 if r.is_open else 1, -r.rating, serialized["estimated_eta_minutes"])
        results.append((sort_key, serialized))

    results.sort(key=lambda x: x[0])
    return [item for _, item in results[: max(1, min(limit, 100))]]


def get_menu(
    db: Session,
    user: User,
    restaurant_id: str,
    only_compatible: bool = False,
    max_price: float | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    query: str | None = None,
) -> dict[str, Any]:
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id.strip()).first()
    if not restaurant:
        raise CommerceError(f"Restaurant '{restaurant_id}' not found.", status_code=404, code="restaurant_not_found")

    dishes = db.query(Dish).filter(Dish.restaurant_id == restaurant.id).order_by(Dish.rating.desc(), Dish.price.asc()).all()
    q_lower = (query or "").strip().lower()

    out_dishes: list[dict[str, Any]] = []
    for d in dishes:
        sd = _serialize_dish(d, restaurant, user)
        if only_compatible and not sd["compatible_with_profile"]:
            continue
        if max_price is not None and d.price > float(max_price):
            continue
        if min_spice is not None and d.spice_level < int(min_spice):
            continue
        if max_spice is not None and d.spice_level > int(max_spice):
            continue
        if q_lower and q_lower not in d.name.lower():
            continue
        out_dishes.append(sd)

    min_prep = min((d.prep_minutes for d in dishes), default=15)
    return {
        "restaurant": _serialize_restaurant(restaurant, user, min_prep_minutes=min_prep, matching_dish_count=len(out_dishes)),
        "dishes": out_dishes,
    }


def add_to_cart(db: Session, user: User, dish_id: str, quantity: int = 1) -> dict[str, Any]:
    if quantity < 1 or quantity > 50:
        raise CommerceError("Quantity must be between 1 and 50.", status_code=400, code="invalid_quantity")

    dish = db.query(Dish).filter(Dish.id == dish_id.strip()).first()
    if not dish:
        raise CommerceError(f"Dish '{dish_id}' not found.", status_code=404, code="dish_not_found")

    restaurant = db.query(Restaurant).filter(Restaurant.id == dish.restaurant_id).first()
    if not restaurant:
        raise CommerceError("Restaurant not found for this dish.", status_code=404, code="restaurant_not_found")

    # Enforce ALL backend safety guardrails (restaurant open, diet, Jain, allergen, missing allergen metadata)
    safe, reasons = check_dish_safety(user, dish, restaurant=restaurant)
    if not safe:
        raise CommerceError(
            "Cannot add item to cart due to safety guardrails: " + " ".join(reasons),
            status_code=400,
            code="safety_violation",
            details={"reasons": reasons, "dish_id": dish.id, "dish_name": dish.name},
        )

    existing_items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if existing_items and existing_items[0].restaurant_id != restaurant.id:
        other_rest = existing_items[0].restaurant.name if existing_items[0].restaurant else existing_items[0].restaurant_id
        raise CommerceError(
            f"Your cart currently has items from '{other_rest}'. Please clear your cart before ordering from '{restaurant.name}'.",
            status_code=409,
            code="multi_restaurant_cart",
            details={"current_restaurant_id": existing_items[0].restaurant_id, "new_restaurant_id": restaurant.id},
        )

    existing = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish.id)
        .first()
    )
    if existing:
        existing.quantity = min(50, existing.quantity + int(quantity))
    else:
        db.add(
            CartItem(
                user_id=user.id,
                restaurant_id=restaurant.id,
                dish_id=dish.id,
                quantity=int(quantity),
            )
        )
    db.commit()
    return view_cart(db, user)


def update_cart_item(db: Session, user: User, dish_id: str, quantity: int) -> dict[str, Any]:
    item = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id, CartItem.dish_id == dish_id.strip())
        .first()
    )
    if not item:
        raise CommerceError(f"Dish '{dish_id}' is not in your cart.", status_code=404, code="cart_item_not_found")

    if quantity <= 0:
        db.delete(item)
    else:
        if quantity > 50:
            raise CommerceError("Quantity cannot exceed 50.", status_code=400, code="invalid_quantity")
        item.quantity = int(quantity)
    db.commit()
    return view_cart(db, user)


def remove_from_cart(db: Session, user: User, dish_id: str) -> dict[str, Any]:
    return update_cart_item(db, user, dish_id, 0)


def clear_cart(db: Session, user: User) -> dict[str, Any]:
    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    return view_cart(db, user)


def view_cart(db: Session, user: User) -> dict[str, Any]:
    settings = get_settings()
    items = (
        db.query(CartItem)
        .filter(CartItem.user_id == user.id)
        .order_by(CartItem.created_at.asc())
        .all()
    )
    if not items:
        return {
            "items": [],
            "restaurant_id": None,
            "restaurant_name": None,
            "item_count": 0,
            "subtotal": 0.0,
            "delivery_fee": 0.0,
            "taxes": 0.0,
            "total": 0.0,
            "eta_minutes": None,
            "within_budget": True,
            "budget_limit": float(user.default_budget),
            "requires_high_value_confirm": False,
        }

    rest = items[0].restaurant
    u_lat, u_lng = get_user_coordinates(user.city, user.lat, user.lng)
    max_prep = max(ci.dish.prep_minutes for ci in items)
    _, _, eta = calculate_delivery_eta(max_prep, u_lat, u_lng, rest.lat, rest.lng)

    cart_items_out: list[dict[str, Any]] = []
    subtotal = 0.0
    item_count = 0
    for ci in items:
        d = ci.dish
        line_total = round(float(d.price) * int(ci.quantity), 2)
        subtotal += line_total
        item_count += int(ci.quantity)
        cart_items_out.append(
            {
                "dish_id": d.id,
                "dish_name": d.name,
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "unit_price": float(d.price),
                "quantity": int(ci.quantity),
                "line_total": line_total,
                "veg_type": d.veg_type,
                "jain_friendly": bool(d.jain_friendly),
                "spice_level": int(d.spice_level),
                "allergens": list(d.allergens) if d.allergens is not None else None,
                "prep_minutes": int(d.prep_minutes),
            }
        )

    subtotal = round(subtotal, 2)
    delivery_fee, taxes, total = compute_fees(subtotal)
    budget_ok, budget_limit, _ = check_budget(total, user.default_budget)

    return {
        "items": cart_items_out,
        "restaurant_id": rest.id,
        "restaurant_name": rest.name,
        "item_count": item_count,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "taxes": taxes,
        "total": total,
        "eta_minutes": eta,
        "within_budget": budget_ok,
        "budget_limit": budget_limit,
        "requires_high_value_confirm": total > settings.high_value_threshold,
    }


def preview_order(db: Session, user: User, max_budget: float | None = None) -> dict[str, Any]:
    settings = get_settings()
    items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if not items:
        raise CommerceError("Your cart is empty. Add items before previewing an order.", status_code=400, code="empty_cart")

    rest_ids = {ci.restaurant_id for ci in items}
    if len(rest_ids) > 1:
        raise CommerceError("Cart contains items from multiple restaurants.", status_code=400, code="multi_restaurant_cart")

    restaurant = items[0].restaurant
    if not restaurant or not restaurant.is_open:
        raise CommerceError(
            f"Restaurant '{restaurant.name if restaurant else 'Unknown'}' is currently closed.",
            status_code=400,
            code="restaurant_closed",
        )

    # Revalidate every item against safety rules
    violations: list[str] = []
    for ci in items:
        safe, reasons = check_dish_safety(user, ci.dish, restaurant=restaurant)
        if not safe:
            violations.extend(reasons)

    if violations:
        raise CommerceError(
            "Order preview blocked by safety guardrails: " + " ".join(violations),
            status_code=400,
            code="safety_violation",
            details={"reasons": violations},
        )

    cart_data = view_cart(db, user)
    total = float(cart_data["total"])
    budget_ok, budget_limit, budget_msg = check_budget(total, user.default_budget, explicit_budget=max_budget)

    requires_hv = total > settings.high_value_threshold
    hv_warning = (
        f"This order totals ₹{total:.2f}, which exceeds ₹{settings.high_value_threshold:.0f}. Additional explicit confirmation is required."
        if requires_hv
        else None
    )

    cart_hash = compute_cart_hash(items, restaurant.id, user.address)
    confirmation_id = f"cfm_{uuid.uuid4().hex[:20]}"
    expires_at = _utcnow() + timedelta(minutes=settings.confirmation_ttl_minutes)

    confirmation = OrderConfirmation(
        id=confirmation_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        cart_hash=cart_hash,
        cart_snapshot=cart_data["items"],
        subtotal=cart_data["subtotal"],
        delivery_fee=cart_data["delivery_fee"],
        taxes=cart_data["taxes"],
        total=total,
        eta_minutes=int(cart_data["eta_minutes"]),
        delivery_address=user.address,
        requires_high_value_confirm=requires_hv,
        max_budget_checked=budget_limit,
        used=False,
        expires_at=expires_at,
    )
    db.add(confirmation)
    db.commit()

    return {
        "confirmation_id": confirmation_id,
        "expires_at": expires_at.isoformat(),
        "restaurant_id": restaurant.id,
        "restaurant_name": restaurant.name,
        "delivery_address": user.address,
        "items": cart_data["items"],
        "subtotal": cart_data["subtotal"],
        "delivery_fee": cart_data["delivery_fee"],
        "taxes": cart_data["taxes"],
        "total": total,
        "eta_minutes": int(cart_data["eta_minutes"]),
        "within_budget": budget_ok,
        "budget_limit": budget_limit,
        "requires_high_value_confirm": requires_hv,
        "high_value_warning": hv_warning,
        "safety_checks": {
            "restaurant_open": True,
            "diet_ok": True,
            "allergens_ok": True,
            "allergen_metadata_complete": True,
            "budget_ok": budget_ok,
            "budget_warning": budget_msg,
        },
    }


def place_order(
    db: Session,
    user: User,
    confirmation_id: str,
    high_value_confirmed: bool = False,
) -> dict[str, Any]:
    settings = get_settings()
    cid = (confirmation_id or "").strip()
    if not cid:
        raise CommerceError(
            "A valid confirmation_id from preview_order is required to place an order.",
            status_code=400,
            code="missing_confirmation",
        )

    confirmation = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.id == cid)
        .first()
    )
    if not confirmation:
        raise CommerceError("Invalid confirmation_id.", status_code=400, code="invalid_confirmation")

    if confirmation.user_id != user.id:
        raise CommerceError("Confirmation does not belong to the authenticated user.", status_code=403, code="confirmation_ownership_error")

    if confirmation.used:
        raise CommerceError("This confirmation_id has already been used.", status_code=409, code="confirmation_reused")

    if _ensure_utc(confirmation.expires_at) < _utcnow():
        raise CommerceError("This confirmation_id has expired. Please call preview_order again.", status_code=400, code="confirmation_expired")

    items = db.query(CartItem).filter(CartItem.user_id == user.id).all()
    if not items:
        raise CommerceError("Your cart is empty. Cannot place order.", status_code=400, code="empty_cart")

    rest_ids = {ci.restaurant_id for ci in items}
    if len(rest_ids) > 1 or confirmation.restaurant_id not in rest_ids:
        raise CommerceError("Cart was modified since preview_order. Please preview again.", status_code=409, code="cart_modified")

    # Verify cart snapshot hash matches EXACT current cart state
    current_hash = compute_cart_hash(items, confirmation.restaurant_id, user.address)
    if current_hash != confirmation.cart_hash:
        raise CommerceError(
            "Cart or delivery address was modified after preview_order. Please run preview_order again to get a fresh confirmation_id.",
            status_code=409,
            code="cart_modified",
        )

    restaurant = db.query(Restaurant).filter(Restaurant.id == confirmation.restaurant_id).first()
    if not restaurant or not restaurant.is_open:
        raise CommerceError("Restaurant is closed and cannot accept orders.", status_code=400, code="restaurant_closed")

    # Revalidate ALL safety rules right before committing
    for ci in items:
        safe, reasons = check_dish_safety(user, ci.dish, restaurant=restaurant)
        if not safe:
            raise CommerceError(
                "Order rejected by safety guardrails: " + " ".join(reasons),
                status_code=400,
                code="safety_violation",
                details={"reasons": reasons},
            )

    if confirmation.requires_high_value_confirm and not high_value_confirmed:
        raise CommerceError(
            f"Orders above ₹{settings.high_value_threshold:.0f} (this order is ₹{confirmation.total:.2f}) require additional explicit confirmation (high_value_confirmed=true).",
            status_code=400,
            code="high_value_confirmation_required",
        )

    now = _utcnow()
    # Atomic conditional update to prevent double-spend / replay races
    updated_rows = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.id == cid, OrderConfirmation.used.is_(False))
        .update({"used": True, "used_at": now}, synchronize_session=False)
    )
    if updated_rows != 1:
        db.rollback()
        raise CommerceError("This confirmation_id has already been consumed.", status_code=409, code="confirmation_reused")

    order_id = f"ORD-{uuid.uuid4().hex[:10].upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        confirmation_id=cid,
        status="PLACED",
        subtotal=confirmation.subtotal,
        delivery_fee=confirmation.delivery_fee,
        taxes=confirmation.taxes,
        total=confirmation.total,
        eta_minutes=confirmation.eta_minutes,
        delivery_address=user.address,
        status_history=[{"status": "PLACED", "timestamp": now.isoformat()}],
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    db.flush()

    for ci in items:
        d = ci.dish
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=d.id,
                dish_name=d.name,
                unit_price=float(d.price),
                quantity=int(ci.quantity),
                line_total=round(float(d.price) * int(ci.quantity), 2),
                veg_type=d.veg_type,
                jain_friendly=bool(d.jain_friendly),
                allergens=list(d.allergens) if d.allergens is not None else None,
            )
        )

    db.query(CartItem).filter(CartItem.user_id == user.id).delete()
    db.commit()
    db.refresh(order)
    return _serialize_order(order)


def advance_order_status_if_due(db: Session, order: Order) -> bool:
    """
    Deterministic order-status simulator:
    Advances PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    based on elapsed time since creation.
    """
    settings = get_settings()
    if not settings.order_simulator_enabled:
        return False
    if order.status in ("DELIVERED", "CANCELLED"):
        return False

    elapsed_sec = (_utcnow() - _ensure_utc(order.created_at)).total_seconds()
    step_sec = max(2, int(settings.order_status_step_seconds))
    target_idx = min(len(ORDER_LIFECYCLE) - 1, int(elapsed_sec // step_sec))
    current_idx = ORDER_LIFECYCLE.index(order.status) if order.status in ORDER_LIFECYCLE else 0

    if target_idx <= current_idx:
        return False

    history = list(order.status_history or [])
    for idx in range(current_idx + 1, target_idx + 1):
        st = ORDER_LIFECYCLE[idx]
        ts = (_ensure_utc(order.created_at) + timedelta(seconds=idx * step_sec)).isoformat()
        history.append({"status": st, "timestamp": ts})

    order.status = ORDER_LIFECYCLE[target_idx]
    order.status_history = history
    order.updated_at = _utcnow()
    db.commit()
    db.refresh(order)
    return True


def _serialize_order(order: Order) -> dict[str, Any]:
    return {
        "id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant_name,
        "confirmation_id": order.confirmation_id,
        "status": order.status,
        "subtotal": float(order.subtotal),
        "delivery_fee": float(order.delivery_fee),
        "taxes": float(order.taxes),
        "total": float(order.total),
        "eta_minutes": int(order.eta_minutes),
        "delivery_address": order.delivery_address,
        "status_history": list(order.status_history or []),
        "items": [
            {
                "dish_id": it.dish_id,
                "dish_name": it.dish_name,
                "unit_price": float(it.unit_price),
                "quantity": int(it.quantity),
                "line_total": float(it.line_total),
                "veg_type": it.veg_type,
                "jain_friendly": bool(it.jain_friendly),
                "allergens": list(it.allergens) if it.allergens is not None else None,
            }
            for it in order.items
        ],
        "can_cancel": order.status in CANCELLABLE_STATUSES,
        "created_at": _ensure_utc(order.created_at).isoformat(),
        "updated_at": _ensure_utc(order.updated_at).isoformat(),
    }


def list_orders(db: Session, user: User) -> list[dict[str, Any]]:
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    out = []
    for o in orders:
        advance_order_status_if_due(db, o)
        out.append(_serialize_order(o))
    return out


def track_order(db: Session, user: User, order_id: str | None = None) -> dict[str, Any]:
    if order_id and order_id.strip():
        order = db.query(Order).filter(Order.id == order_id.strip(), Order.user_id == user.id).first()
    else:
        order = (
            db.query(Order)
            .filter(Order.user_id == user.id)
            .order_by(Order.created_at.desc())
            .first()
        )
    if not order:
        raise CommerceError("Order not found.", status_code=404, code="order_not_found")
    advance_order_status_if_due(db, order)
    return _serialize_order(order)


def cancel_order(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = db.query(Order).filter(Order.id == order_id.strip(), Order.user_id == user.id).first()
    if not order:
        raise CommerceError(f"Order '{order_id}' not found.", status_code=404, code="order_not_found")

    advance_order_status_if_due(db, order)
    if order.status == "CANCELLED":
        return _serialize_order(order)
    if order.status not in CANCELLABLE_STATUSES:
        raise CommerceError(
            f"Order '{order.id}' cannot be cancelled because it is already {order.status}.",
            status_code=400,
            code="cannot_cancel_order",
        )

    now = _utcnow()
    history = list(order.status_history or [])
    history.append({"status": "CANCELLED", "timestamp": now.isoformat()})
    order.status = "CANCELLED"
    order.status_history = history
    order.updated_at = now
    db.commit()
    db.refresh(order)
    return _serialize_order(order)
