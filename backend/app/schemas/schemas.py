from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


DietType = Literal["veg", "nonveg", "jain", "eggetarian"]


def normalize_allergen(name: str) -> str:
    n = name.strip().lower().replace("-", "_").replace(" ", "_")
    aliases = {
        "peanuts": "peanut",
        "peanut": "peanut",
        "tree_nuts": "tree_nut",
        "treenut": "tree_nut",
        "treenuts": "tree_nut",
        "nuts": "tree_nut",
        "nut": "tree_nut",
        "eggs": "egg",
        "egg": "egg",
        "milk": "dairy",
        "lactose": "dairy",
        "dairy": "dairy",
        "wheat": "gluten",
        "gluten": "gluten",
        "shellfish": "shellfish",
        "prawns": "shellfish",
        "shrimp": "shellfish",
        "crab": "shellfish",
        "soy": "soy",
        "soya": "soy",
        "soybean": "soy",
    }
    return aliases.get(n, n)


# ---------- Auth & User ----------

class SignupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    city: str = Field(default="Bengaluru", min_length=1, max_length=100)
    address: str = Field(default="MG Road, City Center", min_length=1, max_length=500)
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list)
    default_budget: float = Field(default=500.0, gt=0, le=50000)

    @field_validator("allergens")
    @classmethod
    def norm_allergens(cls, v: list[str]) -> list[str]:
        return sorted({normalize_allergen(a) for a in v if a and a.strip()})


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    address: Optional[str] = Field(default=None, min_length=1, max_length=500)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    diet: Optional[DietType] = None
    allergens: Optional[list[str]] = None
    default_budget: Optional[float] = Field(default=None, gt=0, le=50000)

    @field_validator("allergens")
    @classmethod
    def norm_allergens(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        if v is None:
            return None
        return sorted({normalize_allergen(a) for a in v if a and a.strip()})


class UserProfileResponse(BaseModel):
    id: str
    email: str
    name: str
    address: str
    city: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    diet: str
    allergens: list[str]
    default_budget: float
    created_at: datetime


class AuthResponse(BaseModel):
    token: str
    token_type: str = "bearer"
    user: UserProfileResponse


class EvalTokenRequest(BaseModel):
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Mumbai", min_length=1, max_length=100)
    budget: float = Field(default=500.0, gt=0, le=50000)

    @field_validator("allergens")
    @classmethod
    def norm_allergens(cls, v: list[str]) -> list[str]:
        return sorted({normalize_allergen(a) for a in v if a and a.strip()})


class EvalTokenResponse(BaseModel):
    token: str


# ---------- Restaurants & Dishes ----------

class DishOut(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: Optional[list[str]]
    price: float
    prep_minutes: int
    rating: float
    eta_minutes: Optional[int] = None
    compatible_with_profile: bool = True
    incompatibility_reasons: list[str] = Field(default_factory=list)


class RestaurantOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    description_is_untrusted_data: bool = True
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    distance_km: float
    travel_minutes: int
    estimated_eta_minutes: int
    matching_dish_count: Optional[int] = None


class RestaurantMenuResponse(BaseModel):
    restaurant: RestaurantOut
    dishes: list[DishOut]


# ---------- Cart ----------

class AddToCartRequest(BaseModel):
    dish_id: str = Field(..., min_length=1, max_length=32)
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class CartItemOut(BaseModel):
    dish_id: str
    dish_name: str
    restaurant_id: str
    restaurant_name: str
    unit_price: float
    quantity: int
    line_total: float
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: Optional[list[str]]
    prep_minutes: int


class CartResponse(BaseModel):
    items: list[CartItemOut]
    restaurant_id: Optional[str] = None
    restaurant_name: Optional[str] = None
    item_count: int = 0
    subtotal: float = 0.0
    delivery_fee: float = 0.0
    taxes: float = 0.0
    total: float = 0.0
    eta_minutes: Optional[int] = None
    within_budget: bool = True
    budget_limit: float = 500.0
    requires_high_value_confirm: bool = False


# ---------- Orders ----------

class PreviewOrderRequest(BaseModel):
    max_budget: Optional[float] = Field(default=None, gt=0, le=50000)


class PreviewOrderResponse(BaseModel):
    confirmation_id: str
    expires_at: str
    restaurant_id: str
    restaurant_name: str
    delivery_address: str
    items: list[CartItemOut]
    subtotal: float
    delivery_fee: float
    taxes: float
    total: float
    eta_minutes: int
    within_budget: bool
    budget_limit: float
    requires_high_value_confirm: bool
    high_value_warning: Optional[str] = None
    safety_checks: dict[str, Any]


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=1, max_length=64)
    high_value_confirmed: bool = False


class OrderItemOut(BaseModel):
    dish_id: str
    dish_name: str
    unit_price: float
    quantity: int
    line_total: float
    veg_type: str
    jain_friendly: bool
    allergens: Optional[list[str]]


class OrderOut(BaseModel):
    id: str
    restaurant_id: Optional[str]
    restaurant_name: str
    confirmation_id: str
    status: str
    subtotal: float
    delivery_fee: float
    taxes: float
    total: float
    eta_minutes: int
    delivery_address: str
    status_history: list[dict[str, Any]]
    items: list[OrderItemOut]
    can_cancel: bool
    created_at: str
    updated_at: str


# ---------- Chat ----------

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = None
    high_value_confirmed: bool = False


class ChatSessionOut(BaseModel):
    id: str
    title: str
    created_at: str
    updated_at: str
    message_count: int = 0


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    tool_trace: list[dict[str, Any]] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str
