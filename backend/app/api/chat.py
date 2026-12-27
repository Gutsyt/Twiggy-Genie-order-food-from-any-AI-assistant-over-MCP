from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.app.agent.genie import run_genie_stream
from backend.app.api.deps import get_current_user
from backend.app.core.database import SessionLocal, get_db
from backend.app.models.models import ChatMessage, ChatSession, User
from backend.app.schemas.schemas import ChatMessageOut, ChatRequest, ChatSessionOut


router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.get("/sessions", response_model=list[ChatSessionOut])
def list_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .all()
    )
    return [
        ChatSessionOut(
            id=s.id,
            title=s.title,
            created_at=s.created_at.isoformat(),
            updated_at=s.updated_at.isoformat(),
            message_count=len(s.messages),
        )
        for s in sessions
    ]


@router.post("/sessions", response_model=ChatSessionOut)
def create_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = ChatSession(
        id=f"chat_{uuid.uuid4().hex[:14]}",
        user_id=current_user.id,
        title="New chat",
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return ChatSessionOut(
        id=sess.id,
        title=sess.title,
        created_at=sess.created_at.isoformat(),
        updated_at=sess.updated_at.isoformat(),
        message_count=0,
    )


@router.get("/sessions/{session_id}/messages", response_model=list[ChatMessageOut])
def get_session_messages(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return [
        ChatMessageOut(
            id=m.id,
            role=m.role,
            content=m.content,
            tool_trace=list(m.tool_trace or []),
            metadata=dict(m.metadata_json or {}),
            created_at=m.created_at.isoformat(),
        )
        for m in sess.messages
    ]


@router.delete("/sessions/{session_id}")
def delete_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    db.delete(sess)
    db.commit()
    return {"ok": True}


@router.post("/stream")
async def chat_stream(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    SSE endpoint streaming Genie AI assistant tokens, live MCP tool execution traces,
    cart updates, and order previews.
    """
    if payload.session_id:
        sess = (
            db.query(ChatSession)
            .filter(ChatSession.id == payload.session_id, ChatSession.user_id == current_user.id)
            .first()
        )
        if not sess:
            raise HTTPException(status_code=404, detail="Chat session not found.")
    else:
        title = payload.message.strip()[:48] or "New chat"
        sess = ChatSession(
            id=f"chat_{uuid.uuid4().hex[:14]}",
            user_id=current_user.id,
            title=title,
        )
        db.add(sess)
        db.commit()
        db.refresh(sess)

    if sess.title == "New chat":
        sess.title = payload.message.strip()[:48]

    history_rows = [
        {
            "role": m.role,
            "content": m.content,
            "metadata": dict(m.metadata_json or {}),
        }
        for m in sess.messages
    ]

    db.add(ChatMessage(session_id=sess.id, role="user", content=payload.message.strip()))
    db.commit()
    session_id = sess.id
    user_id = current_user.id

    async def event_generator():
        yield f"event: session\ndata: {json.dumps({'session_id': session_id})}\n\n"
        final_content = ""
        final_trace: list[dict[str, Any]] = []
        final_meta: dict[str, Any] = {}

        # Load fresh user snapshot for streaming
        sdb = SessionLocal()
        try:
            user = sdb.query(User).filter(User.id == user_id).first()
            async for ev in run_genie_stream(
                user=user,
                message=payload.message.strip(),
                history=history_rows,
                high_value_confirmed=payload.high_value_confirmed,
            ):
                ev_name = ev["event"]
                ev_data = ev["data"]
                if ev_name == "done":
                    final_content = ev_data.get("content", "")
                    final_trace = ev_data.get("tool_trace", [])
                    final_meta = ev_data.get("metadata", {})
                    if ev_data.get("mode"):
                        final_meta["mode"] = ev_data["mode"]
                    if ev_data.get("notice"):
                        final_meta["notice"] = ev_data["notice"]
                yield f"event: {ev_name}\ndata: {json.dumps(ev_data, default=str)}\n\n"

            if final_content:
                sdb.add(
                    ChatMessage(
                        session_id=session_id,
                        role="assistant",
                        content=final_content,
                        tool_trace=final_trace,
                        metadata_json=final_meta,
                    )
                )
                sdb.commit()
        finally:
            sdb.close()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
