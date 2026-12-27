# ARCHITECTURE.md — Twiggy Genie

## 1. System Overview

Twiggy Genie follows a layered, single-source-of-truth architecture where **both the REST API and the MCP server delegate to the exact same Commerce Service layer and Backend Safety Guardrails**.

```mermaid
flowchart LR
    UI["Next.js Frontend (React + Zustand + SSE)"] -->|"REST / SSE + JWT"| API["FastAPI Backend"]
    EXT["External MCP Clients (Claude / Cursor / Inspector)"] -->|"Streamable HTTP /mcp + Bearer JWT"| MCP["Official Python MCP SDK"]
    API --> AGENT["Genie AI Agent (Gemini Function Calling)"]
    AGENT -->|"Same 8 MCP Tools"| MCPTOOLS["Shared Tool Registry"]
    MCP --> MCPTOOLS
    MCPTOOLS --> COMMERCE["Commerce Service Layer"]
    API --> COMMERCE
    COMMERCE --> GUARD["Backend Safety Guardrails"]
    COMMERCE --> DB[("PostgreSQL (Neon) / SQLite")]
```

## 2. Authentication & User Isolation

- Users authenticate via **JWT (HS256)** signed with `JWT_SECRET`, passwords hashed with **bcrypt**.
- Supported diets: `veg`, `nonveg`, `jain`, `eggetarian`.
- `POST /api/eval/token` creates a fresh isolated user with `{ diet, allergens, city, budget }` and returns `{ token }`.
- Every REST endpoint uses `get_current_user` (`HTTPBearer`).
- Every `/mcp` request passes through `MCPAuthMiddleware`, which validates `Authorization: Bearer <USER_TOKEN>` and binds the authenticated `user_id` into a request-scoped `contextvars.ContextVar` (`current_mcp_user_id`).
- **None of the 8 MCP tools accept a `user_id` parameter.** All queries scope strictly by the authenticated user ID.

## 3. MCP Request Lifecycle (`/mcp`)

The official Python MCP SDK (`FastMCP`) runs in stateless Streamable HTTP JSON mode mounted at `/mcp`:

1. Client sends HTTP `POST /mcp/` with `Authorization: Bearer <USER_TOKEN>` and `Accept: application/json, text/event-stream`.
2. `MCPAuthMiddleware` verifies the JWT signature, expiration, and user existence in DB. Unauthorized calls receive `401`.
3. `current_mcp_user_id` is set for the lifetime of the request and cleared in a `finally` block.
4. One of the exact 8 typed MCP tools executes:
   - `search_restaurants`
   - `get_menu`
   - `add_to_cart`
   - `view_cart`
   - `preview_order`
   - `place_order`
   - `track_order`
   - `cancel_order`
5. Tool calls return structured JSON `{ ok: true, ... }` or `{ ok: false, error, code }`.

## 4. Deterministic Delivery ETA Formula

Implemented in `backend/app/services/geo.py`:

```
distance_km = haversine_km(user_lat, user_lng, restaurant_lat, restaurant_lng)
travel_minutes = clamp(round(5 + distance_km * 2.5), min=5, max=60)
delivery_eta_minutes = dish_prep_minutes + travel_minutes
```

Pricing formula (`backend/app/commerce/service.py`):
- Delivery fee: ₹25 if subtotal ≥ ₹399 else ₹40 (₹0 for empty cart)
- Taxes (GST): 5% of subtotal
- Total: `subtotal + delivery_fee + taxes`

## 5. Order Confirmation Security

To guarantee an AI agent or malicious client cannot place unauthorized or stale orders:

1. **`preview_order`**:
   - Revalidates every cart item against restaurant open status, diet, Jain status, allergens, and allergen metadata completeness.
   - Computes a canonical **SHA-256 `cart_hash`** over `{ restaurant_id, delivery_address, sorted([{dish_id, quantity, unit_price}]) }`.
   - Persists an `OrderConfirmation` row in DB with `user_id`, `cart_hash`, `cart_snapshot`, `total`, `requires_high_value_confirm` (`total > ₹2,000`), `expires_at` (15 min TTL), and `used = false`.
   - Returns the unique `confirmation_id`.

2. **`place_order`**:
   - Requires `confirmation_id`.
   - Verifies: exists, belongs to authenticated user (`403` otherwise), unused (`409`), unexpired (`400`).
   - Recomputes the current cart's SHA-256 hash and verifies exact equality (`409` if cart or address changed).
   - Revalidates restaurant open status and all safety guardrails.
   - Enforces `high_value_confirmed = true` when `total > ₹2,000`.
   - Atomically marks `used = true` via conditional SQL `UPDATE ... WHERE id = ? AND used = false`, creates `Order` + `OrderItem` rows, and clears the cart.

## 6. Guardrail Enforcement (Independent of LLM)

Implemented in `backend/app/guardrails/safety.py`:
- Allergen normalization (`peanuts` → `peanut`, `nuts` → `tree_nut`, `milk` → `dairy`, etc.).
- Missing allergen metadata (`dish.allergens is None`) **blocks** ordering rather than assuming allergen-free.
- Strict diet rules (`veg`, `jain` requiring `veg_type == 'veg' && jain_friendly == True`, `eggetarian`, `nonveg`).
- Closed restaurants (`is_open == False`) cannot accept cart additions or orders.
- Indirect prompt injection detector & sanitizer strips instruction-like payloads from untrusted restaurant descriptions before returning data to the LLM or UI.

## 7. Order Lifecycle Simulator

Orders progress deterministically based on elapsed seconds since placement (`ORDER_STATUS_STEP_SECONDS`, default 12s):

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

Cancellation is permitted while status is `PLACED` or `ACCEPTED`.

## 8. Genie AI Agent & SSE Streaming

- `POST /api/chat/stream` streams Server-Sent Events: `session`, `tool_start`, `tool_end`, `token`, `cart_update`, `preview`, `done`, `error`.
- When `GEMINI_API_KEY` is configured, Genie runs real **Google Gemini function calling** (`google-genai`) wired exclusively to the 8 MCP tools.
- When `GEMINI_API_KEY` is absent, Genie transparently reports `mode: "deterministic_fallback"` and runs a deterministic MCP-tool router so end-to-end flows and safety checks remain testable without fabricating LLM responses.
