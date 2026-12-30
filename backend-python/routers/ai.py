# =============================================================================
# routers/ai.py — LINHO (Assistant IA vocal, conversationnel et intégré)
# =============================================================================

import json
import os
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import text

from database import get_db
from dependencies import get_optional_user, get_current_user, is_admin
from services.agribot import build_user_context, generate_reply, get_suggestions

router = APIRouter(prefix="/ai", tags=["ai"])

KB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "services", "linho_kb.json")


def _load_kb() -> Dict[str, Any]:
    try:
        with open(KB_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"routes": [], "faq": []}


def _detect_navigation_command(message: str, role: Optional[str]) -> Optional[Dict[str, Any]]:
    msg = message.lower().strip()
    nav_triggers = ("ouvre", "ouvrir", "va sur", "va au", "va à", "aller à", "aller au", "emmène", "affiche", "montre")
    is_nav_intent = any(t in msg for t in nav_triggers)
    if not is_nav_intent:
        return None

    kb = _load_kb()
    user_role = role or "public"
    for route in kb.get("routes", []):
        if any(kw in msg for kw in route.get("keywords", [])):
            allowed_roles = route.get("roles", ["public"])
            if "public" in allowed_roles or user_role in allowed_roles or user_role == "admin":
                return {"path": route["path"], "label": route["label"], "allowed": True}
            return {
                "path": route["path"],
                "label": route["label"],
                "allowed": False,
                "required_roles": allowed_roles,
            }
    return None


def _find_kb_faq(message: str) -> Optional[str]:
    msg = message.lower()
    kb = _load_kb()
    for item in kb.get("faq", []):
        if any(kw in msg for kw in item.get("keywords", [])):
            return item.get("answer")
    return None


class ChatMessage(BaseModel):
    role: str = "user"
    content: str = ""


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    history: Optional[List[ChatMessage]] = None
    conversation_id: Optional[str] = None


@router.get("/status")
async def ai_status():
    """Indique quel fournisseur IA est configuré côté serveur (sans jamais exposer les clés)."""
    return {
        "openrouter_configured": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
        "openai_configured": bool(os.getenv("OPENAI_API_KEY", "").strip()),
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        "openrouter_model": os.getenv("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free"),
    }


@router.get("/suggestions")
async def list_suggestions(
    current_user: Optional[dict] = Depends(get_optional_user),
):
    """Questions rapides selon le rôle de l'utilisateur."""
    role = current_user.get("role") if current_user else None
    base = get_suggestions(role) or []
    extra = ["Ouvre mon panier", "Ouvre mon profil", "Comment payer par Mobile Money ?"]
    merged = list(dict.fromkeys([*base, *extra]))[:6]
    return {"suggestions": merged}


@router.post("/chat")
async def chat_with_ai(
    req: AIChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[dict] = Depends(get_optional_user),
):
    """
    Envoie un message à LINHO.
    Supporte la navigation autorisée, la base de connaissances LinhoStyle,
    et la persistance PostgreSQL pour les utilisateurs connectés.
    """
    role = current_user.get("role", "buyer") if current_user else None
    user_id = str(current_user["id"]) if current_user else None

    nav = _detect_navigation_command(req.message, role)
    auto_navigate = None
    quick_actions: List[Dict[str, Any]] = []
    intent = "general"
    source = "local"
    response_text = ""

    if nav:
        intent = "navigation"
        source = "linho_tools"
        if nav["allowed"]:
            auto_navigate = nav["path"]
            response_text = f"C'est fait ! J'ouvre la page « {nav['label']} » pour toi."
            quick_actions = [{"label": nav["label"], "type": "route", "value": nav["path"]}]
        else:
            response_text = (
                f"La page « {nav['label']} » est réservée à un autre rôle "
                f"({', '.join(nav.get('required_roles', []))}). "
                "Si tu as ce rôle, change de mode depuis ton profil."
            )
            if current_user:
                quick_actions = [{"label": "Mon Profil", "type": "route", "value": "/profile"}]
    else:
        faq_hit = _find_kb_faq(req.message)
        if faq_hit:
            response_text = faq_hit
            intent = "knowledge_base"
            source = "linho_kb"
        else:
            user_context = ""
            if current_user:
                user_context = build_user_context(db, user_id, role or "buyer")
            history = [h.model_dump() for h in req.history] if req.history else None
            result = await generate_reply(req.message, history, user_context, role)
            response_text = result["response"]
            source = result.get("source", "local")
            quick_actions = result.get("quick_actions", [])
            intent = result.get("intent", "general")

    # Persistance PostgreSQL si utilisateur connecté (non bloquante en cas d'erreur)
    conv_id = req.conversation_id
    if user_id:
        try:
            if not conv_id:
                row = db.execute(
                    text("""
                        INSERT INTO linho_conversations (user_id, title)
                        VALUES (CAST(:uid AS uuid), :title)
                        RETURNING id::text
                    """),
                    {"uid": user_id, "title": req.message[:80]},
                ).fetchone()
                conv_id = row[0] if row else None
            if conv_id:
                db.execute(
                    text("""
                        INSERT INTO linho_messages (conversation_id, role, content, intent)
                        VALUES (CAST(:cid AS uuid), 'user', :msg, :intent),
                               (CAST(:cid AS uuid), 'assistant', :rep, :intent)
                    """),
                    {"cid": conv_id, "msg": req.message, "rep": response_text, "intent": intent},
                )
                db.execute(
                    text("UPDATE linho_conversations SET updated_at = NOW() WHERE id = CAST(:cid AS uuid)"),
                    {"cid": conv_id},
                )
                db.commit()
        except Exception:
            db.rollback()

    return {
        "response": response_text,
        "reply": response_text,
        "source": source,
        "quick_actions": quick_actions,
        "suggestions": get_suggestions(role)[:4],
        "intent": intent,
        "auto_navigate": auto_navigate,
        "conversation_id": conv_id,
    }


@router.get("/history")
async def get_my_linho_history(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retourne les conversations LINHO appartenant uniquement à l'utilisateur connecté."""
    rows = db.execute(
        text("""
            SELECT id::text, title, created_at, updated_at
            FROM linho_conversations
            WHERE user_id = CAST(:uid AS uuid)
            ORDER BY updated_at DESC
            LIMIT 20
        """),
        {"uid": str(current_user["id"])},
    ).mappings().all()
    return {"conversations": [dict(r) for r in rows]}


@router.get("/admin/stats")
async def get_linho_admin_stats(
    admin: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    """Statistiques d'utilisation de LINHO réservées à l'administrateur."""
    total_convs = db.execute(text("SELECT COUNT(*) FROM linho_conversations")).scalar() or 0
    total_users = db.execute(text("SELECT COUNT(DISTINCT user_id) FROM linho_conversations")).scalar() or 0
    total_msgs = db.execute(text("SELECT COUNT(*) FROM linho_messages WHERE role = 'user'")).scalar() or 0
    return {
        "total_conversations": int(total_convs),
        "total_users": int(total_users),
        "total_user_messages": int(total_msgs),
    }
