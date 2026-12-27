from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user
from backend.app.commerce import service as commerce
from backend.app.commerce.service import CommerceError
from backend.app.core.database import get_db
from backend.app.models.models import Restaurant, User
from backend.app.schemas.schemas import (
    AddToCartRequest,
    CartResponse,
    OrderOut,
    PlaceOrderRequest,
    PreviewOrderRequest,
    PreviewOrderResponse,
    RestaurantMenuResponse,
    RestaurantOut,
    UpdateCartItemRequest,
)


router = APIRouter(prefix="/api", tags=["commerce"])


def _handle_error(exc: CommerceError):
    raise HTTPException(
        status_code=exc.status_code,
        detail={"message": exc.message, "code": exc.code, **exc.details},
    ) from exc


@router.get("/meta/filters")
def get_filter_metadata(db: Session = Depends(get_db)):
    cities = sorted({r[0] for r in db.query(Restaurant.city).distinct().all()})
    cuisines = sorted({r[0] for r in db.query(Restaurant.cuisine).distinct().all()})
    allergens = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"]
    return {"cities": cities, "cuisines": cuisines, "allergens": allergens}


@router.get("/restaurants", response_model=list[RestaurantOut])
def list_restaurants(
    query: Optional[str] = Query(default=None),
    cuisine: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_eta_minutes: Optional[int] = Query(default=None, gt=0),
    diet: Optional[str] = Query(default=None),
    exclude_allergens: Optional[str] = Query(default=None, description="Comma-separated allergen names"),
    only_open: bool = Query(default=False),
    limit: int = Query(default=30, ge=1, le=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allergen_list = [a.strip() for a in exclude_allergens.split(",") if a.strip()] if exclude_allergens else None
    return commerce.search_restaurants(
        db=db,
        user=current_user,
        query=query,
        cuisine=cuisine,
        city=city,
        max_price=max_price,
        min_rating=min_rating,
        min_spice=min_spice,
        max_spice=max_spice,
        max_eta_minutes=max_eta_minutes,
        diet=diet,
        exclude_allergens=allergen_list,
        only_open=only_open,
        limit=limit,
    )


@router.get("/restaurants/{restaurant_id}/menu", response_model=RestaurantMenuResponse)
def get_restaurant_menu(
    restaurant_id: str,
    only_compatible: bool = Query(default=False),
    max_price: Optional[float] = Query(default=None, gt=0),
    min_spice: Optional[int] = Query(default=None, ge=0, le=5),
    max_spice: Optional[int] = Query(default=None, ge=0, le=5),
    query: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.get_menu(
            db=db,
            user=current_user,
            restaurant_id=restaurant_id,
            only_compatible=only_compatible,
            max_price=max_price,
            min_spice=min_spice,
            max_spice=max_spice,
            query=query,
        )
    except CommerceError as exc:
        _handle_error(exc)


@router.get("/cart", response_model=CartResponse)
def get_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.view_cart(db, current_user)


@router.post("/cart/items", response_model=CartResponse)
def add_cart_item(
    payload: AddToCartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.add_to_cart(db, current_user, payload.dish_id, payload.quantity)
    except CommerceError as exc:
        _handle_error(exc)


@router.put("/cart/items/{dish_id}", response_model=CartResponse)
def update_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.update_cart_item(db, current_user, dish_id, payload.quantity)
    except CommerceError as exc:
        _handle_error(exc)


@router.delete("/cart/items/{dish_id}", response_model=CartResponse)
def delete_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.remove_from_cart(db, current_user, dish_id)
    except CommerceError as exc:
        _handle_error(exc)


@router.delete("/cart", response_model=CartResponse)
def empty_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.clear_cart(db, current_user)


@router.post("/orders/preview", response_model=PreviewOrderResponse)
def preview_user_order(
    payload: PreviewOrderRequest = PreviewOrderRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.preview_order(db, current_user, max_budget=payload.max_budget)
    except CommerceError as exc:
        _handle_error(exc)


@router.post("/orders", response_model=OrderOut)
def place_user_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.place_order(
            db=db,
            user=current_user,
            confirmation_id=payload.confirmation_id,
            high_value_confirmed=payload.high_value_confirmed,
        )
    except CommerceError as exc:
        _handle_error(exc)


@router.get("/orders", response_model=list[OrderOut])
def get_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.list_orders(db, current_user)


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.track_order(db, current_user, order_id)
    except CommerceError as exc:
        _handle_error(exc)


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel_user_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return commerce.cancel_order(db, current_user, order_id)
    except CommerceError as exc:
        _handle_error(exc)
