from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api import auth, chat, commerce, eval_api
from backend.app.core.config import get_settings
from backend.app.core.database import SessionLocal, init_db
from backend.app.mcp.server import build_mcp_asgi_app, mcp
from backend.app.models.models import Restaurant
from backend.app.services.seed import seed_database


settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        if db.query(Restaurant).count() == 0:
            seed_database(db)
    except FileNotFoundError:
        pass
    finally:
        db.close()

    # Initialize the MCP Streamable HTTP session manager inside FastAPI lifespan
    async with mcp.session_manager.run():
        yield


app = FastAPI(
    title="Twiggy Genie API",
    version=settings.app_version,
    description="AI-powered food ordering platform with FastAPI commerce APIs, Streamable HTTP MCP server, and safety guardrails.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# REST Routers
app.include_router(auth.router)
app.include_router(eval_api.router)
app.include_router(commerce.router)
app.include_router(chat.router)


@app.get("/health", tags=["health"])
def health_check():
    db = SessionLocal()
    try:
        rest_count = db.query(Restaurant).count()
    finally:
        db.close()
    gemini_configured = bool(settings.gemini_api_key and settings.gemini_api_key != "your-gemini-api-key-here")
    return {
        "status": "ok",
        "service": "twiggy-genie-backend",
        "version": settings.app_version,
        "restaurants_seeded": rest_count,
        "gemini_configured": gemini_configured,
        "mcp_endpoint": "/mcp",
        "mcp_tools": 8,
    }


# Mount Official MCP SDK Streamable HTTP server with Bearer JWT Auth Middleware at /mcp
app.mount("/mcp", build_mcp_asgi_app())
