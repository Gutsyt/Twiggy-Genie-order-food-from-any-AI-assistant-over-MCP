# Twiggy Genie — AI-Powered Food Ordering Platform

A complete, guardrail-enforced AI food-ordering platform built with **FastAPI**, **PostgreSQL (Neon-compatible)**, **Official Python MCP SDK (Streamable HTTP)**, **Google Gemini**, and **Next.js**.

---

## Features Implemented

- **Complete Backend & Auth**: JWT + bcrypt signup/login, profile management (diet, allergens, city, address, default budget), strict user ownership isolation, and mandatory `POST /api/eval/token`.
- **Dataset Integration**: Idempotent seed script loading all **120 restaurants** (`R001`–`R120`) and **3,000 dishes** (`D0001`–`D3000`) across 6 Indian cities.
- **Commerce API**: Restaurant search & multi-filter discovery (cuisine, diet, allergen, price, rating, spice level, ETA), menu retrieval, cart CRUD, deterministic ETA calculation, fee/tax calculation, order preview, order placement, live status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and cancellation.
- **MCP Server (`/mcp`)**: Official Python MCP SDK (`FastMCP`) with Streamable HTTP transport, `Authorization: Bearer <USER_TOKEN>` authentication, and the **exact 8 required tools**:
  `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Order Confirmation Security**: `preview_order` stores a SHA-256 cart snapshot hash, ownership, TTL, and `used=false`. `place_order` atomically verifies ownership, unused status, expiration, cart hash match, high-value confirmation (`> ₹2,000`), and safety rules before consuming the confirmation ID.
- **Backend Safety Guardrails**: Enforced in code independent of the LLM (allergen blocking with alias normalization, missing allergen blocking, veg/jain/eggetarian enforcement, closed-restaurant blocking, budget checks, indirect prompt-injection sanitization).
- **Genie AI Agent**: Google Gemini function calling using the exact 8 MCP tools, streamed via Server-Sent Events (`POST /api/chat/stream`) with visible tool execution traces. Transparent deterministic MCP-tool fallback when `GEMINI_API_KEY` is not set.
- **Modern Next.js Frontend**: Landing/auth page, Genie chat dashboard with live tool traces, persistent live cart panel (desktop) & drawer (mobile), restaurant discovery with filters & menu modal, animated order tracking timeline, and profile preferences.
- **Tests & Evaluation System**: Pytest suite covering guardrails, confirmation security, auth, and MCP transport, plus `python -m backend.app.evals.run_evals`.

---

## Project Structure

```
twiggy-genie/
  backend/
    app/
      api/         # Auth, Eval Token, Commerce, Chat SSE routers
      core/        # Config, DB engine (Postgres/SQLite), JWT + bcrypt
      models/      # SQLAlchemy ORM models
      schemas/     # Pydantic request/response schemas
      services/    # Seed script & deterministic geo/ETA service
      commerce/    # Shared business logic used by REST & MCP
      guardrails/  # Safety checks & prompt-injection sanitizer
      mcp/         # Official Python MCP SDK Streamable HTTP server
      agent/       # Gemini AI agent with SSE streaming
      evals/       # Executable evaluation suite & JSON reports
    tests/         # Pytest automated test suite
    main.py
    requirements.txt
  frontend/
    app/           # Next.js App Router pages & styles
    components/    # AuthView, Dashboard, ChatView, CartPanel, DiscoveryView, OrdersView, ProfileView
    lib/           # Typed API client & SSE stream reader
    store/         # Zustand state management
  dataset/         # Original dataset (120 restaurants, 3,000 dishes, 40 intents)
  docker-compose.yml
  Dockerfile
  .env.example
  ARCHITECTURE.md
  README.md
```

---

## Quick Start (Local Development)

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```
Key variables:
- `DATABASE_URL` — `sqlite:///./twiggy_genie.db` for local dev, or `postgresql+psycopg2://...` for PostgreSQL / Neon.
- `JWT_SECRET` — strong random secret string.
- `GEMINI_API_KEY` — Google Gemini API key (optional for local testing; required for live Gemini tool calling).
- `GEMINI_MODEL` — defaults to `gemini-2.5-flash`.
- `NEXT_PUBLIC_API_URL` — defaults to `http://localhost:8000`.

### 2. Backend Setup & Dataset Seeding
```bash
cd twiggy-genie
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r backend/requirements.txt
python -m backend.app.services.seed
uvicorn backend.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`
Health check: `http://localhost:8000/health`

Demo account (seeded automatically):
- Email: `demo@twiggygenie.app`
- Password: `TwiggyDemo123!`

### 3. Frontend Setup
```bash
cd twiggy-genie/frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

### 4. Docker Compose (with PostgreSQL 16)
```bash
cd twiggy-genie
docker compose up --build
```

---

## Mandatory Evaluation Token API

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Mumbai","budget":500}'
```
Response:
```json
{"token": "<JWT_TOKEN>"}
```
Use this token as `Authorization: Bearer <JWT_TOKEN>` for both REST endpoints and `/mcp`.

---

## Connecting External MCP Clients

- **Endpoint**: `http://localhost:8000/mcp/` (Streamable HTTP)
- **Header**: `Authorization: Bearer <JWT_TOKEN>`
- **Accept**: `application/json, text/event-stream`

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector http://localhost:8000/mcp/
```
Add header `Authorization: Bearer <JWT_TOKEN>` in the Inspector UI.

### Claude Desktop / Cursor Config Example
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:8000/mcp/",
      "headers": {
        "Authorization": "Bearer YOUR_JWT_TOKEN"
      }
    }
  }
}
```

---

## Running Tests & Evaluations

```bash
cd twiggy-genie
python -m pytest -v backend/tests/test_api_and_security.py
python -m backend.app.evals.run_evals 30
```
Evaluation reports are saved to `backend/app/evals/results/eval_report.json`.

### Latest Verified Results (Deterministic Fallback Mode — `GEMINI_API_KEY` not set)
- **Pytest suite**: `13/13 passed` (auth, eval token, dataset IDs `R001`/`D0001`, veg/jain/allergen/closed-restaurant/missing-allergen guardrails, confirmation security & replay/tamper/ownership checks, high-value `> ₹2,000` extra confirmation, prompt-injection sanitization, `/mcp/` Bearer auth & exact 8 tools).
- **End-to-end eval (30 intents)**:
  - Task success rate: **29/30 (96.7%)**
  - Dietary violations: **0**
  - Allergen violations: **0**
  - Budget violations: **1** (Intent #20 `"a dessert under 150"` — no dessert in Mumbai stays ≤ ₹150 after ₹40 delivery fee + 5% GST)
  - Confirmation-flow violations: **0**
  - Avg MCP tool calls: **2.4**
  - Avg latency: **29.9 ms**
  - Estimated LLM cost: **$0.00** (executed in `deterministic_fallback` mode; set `GEMINI_API_KEY` to evaluate live Gemini tool calling).


---

## Deployment Notes

- **Database**: Create a Neon PostgreSQL database and set `DATABASE_URL` (with `?sslmode=require`). Tables auto-create and seed on startup.
- **Backend (Render)**: Deploy from the `twiggy-genie/` root using `Dockerfile`. Set `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and `CORS_ORIGINS`.
- **Frontend (Vercel)**: Set root directory to `frontend/` and configure `NEXT_PUBLIC_API_URL` to your Render backend URL.
