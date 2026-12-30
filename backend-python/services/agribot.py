"""
LinhoBot — logique métier assistant IA LinhoStyle.
OpenAI ou Gemini si clé configurée, sinon réponses locales (mode au Cameroun).
"""
from __future__ import annotations

import os
import re
from typing import Any

import httpx
from sqlalchemy.orm import Session
from sqlalchemy import text

SYSTEM_PROMPT = """Tu es LinhoBot, l'assistant officiel de LinhoStyle (marketplace de mode au Cameroun : vêtements, chaussures, sacs, accessoires, beauté, tissus traditionnels).

Règles :
- Réponds en français, de façon claire et concise (2 à 6 phrases sauf si l'utilisateur demande plus).
- Domaines : mode, tailles, état neuf/friperie, tissus camerounais (Ndop, Toghu, Kaba), commandes LinhoStyle, livraison, paiement, rôles acheteur/vendeur/livreur.
- N'invente pas de prix précis ; oriente vers le catalogue et la négociation sur la plateforme.
- Si la question est hors sujet, redirige poliment vers la mode ou l'utilisation de LinhoStyle.
- Ton chaleureux, professionnel ; tu peux utiliser occasionnellement une expression locale camerounaise légère."""

SUGGESTIONS_DEFAULT = [
    "Comment trouver ma taille sur LinhoStyle ?",
    "Comment filtrer entre articles neufs et friperie ?",
    "Comment devenir vendeur de mode sur la plateforme ?",
    "Comment suivre ma commande ?",
]

SUGGESTIONS_BY_ROLE: dict[str, list[str]] = {
    "buyer": [
        "Où voir mes commandes en cours ?",
        "Comment négocier le prix avec un vendeur ?",
        "Le paiement est-il sécurisé jusqu'à la livraison ?",
    ],
    "seller": [
        "Comment publier un nouveau produit ?",
        "Comment accepter une commande vendeur ?",
        "Quand suis-je payé après une vente ?",
    ],
    "deliverer": [
        "Comment accepter une mission de livraison ?",
        "Quel statut mettre quand j'ai livré ?",
    ],
    "admin": [
        "Comment valider une demande de rôle vendeur ?",
    ],
}


def get_suggestions(role: str | None) -> list[str]:
    role_key = (role or "buyer").lower()
    extra = SUGGESTIONS_BY_ROLE.get(role_key, [])
    merged = SUGGESTIONS_DEFAULT + extra
    seen: set[str] = set()
    out: list[str] = []
    for s in merged:
        if s not in seen:
            seen.add(s)
            out.append(s)
    return out[:6]


def build_user_context(db: Session, user_id: str, role: str) -> str:
    """Résumé court pour personnaliser les réponses IA."""
    parts: list[str] = []
    try:
        user_row = db.execute(
            text(
                "SELECT full_name, location FROM users WHERE id = CAST(:uid AS uuid)"
            ),
            {"uid": user_id},
        ).mappings().first()
        if user_row:
            name = user_row.get("full_name") or "Utilisateur"
            loc = user_row.get("location") or "Cameroun"
            parts.append(f"Utilisateur connecté : {name}, rôle {role}, zone {loc}.")

        if role == "buyer":
            row = db.execute(
                text("""
                    SELECT COUNT(*)::int AS n FROM orders
                    WHERE buyer_id = CAST(:uid AS uuid)
                      AND status NOT IN ('cancelled', 'annule', 'annulé')
                """),
                {"uid": user_id},
            ).mappings().first()
            if row:
                parts.append(f"Commandes actives ou passées : {row['n']}.")
        elif role == "seller":
            row = db.execute(
                text("""
                    SELECT COUNT(*)::int AS n FROM orders o
                    JOIN shops s ON o.shop_id = s.id
                    WHERE s.seller_id = CAST(:uid AS uuid)
                      AND o.status IN ('pending', 'accepted', 'in_progress', 'shipped')
                """),
                {"uid": user_id},
            ).mappings().first()
            if row:
                parts.append(f"Commandes boutique en cours : {row['n']}.")
    except Exception:
        pass
    return " ".join(parts)


def _normalize_history(history: list[dict[str, str]] | None) -> list[dict[str, str]]:
    if not history:
        return []
    out: list[dict[str, str]] = []
    for item in history[-10:]:
        role = item.get("role", "user")
        content = (item.get("content") or item.get("text") or "").strip()
        if not content:
            continue
        if role not in ("user", "assistant", "bot"):
            role = "user"
        if role == "bot":
            role = "assistant"
        out.append({"role": role, "content": content[:2000]})
    return out


def _detect_intent(message: str) -> str:
    msg = (message or "").lower()
    if re.search(r"\b(bonjour|salut|hello|bonsoir)\b", msg):
        return "greeting"
    if re.search(r"\b(commande|suivre|statut|mes achats|achat)\b", msg):
        return "orders"
    if re.search(r"\b(payer|paiement|escrow|sécuris|securis|litige|rembourse|momo|orange)\b", msg):
        return "payment"
    if re.search(r"\b(vendeur|vendre|publier|boutique|produit)\b", msg):
        return "sell"
    if re.search(r"\b(livreur|livraison|mission|en route|livré|livre)\b", msg):
        return "delivery"
    if re.search(r"\b(taille|vetement|vêtement|chaussure|sac|robe|pantalon|friperie|ndop|wax|tissu|mode)\b", msg):
        return "fashion"
    if re.search(r"\b(pas d.?argent|sans argent|gratuit|budget)\b", msg):
        return "budget"
    return "general"


def _intent_actions(intent: str, role: str | None) -> list[dict[str, str]]:
    role_key = (role or "").lower()
    actions_map: dict[str, list[dict[str, str]]] = {
        "orders": [
            {"label": "Voir mes achats", "type": "route", "value": "/history"},
            {"label": "Ouvrir le fil", "type": "route", "value": "/feed"},
        ],
        "payment": [
            {"label": "Voir mes achats", "type": "route", "value": "/history"},
            {"label": "Centre de litiges", "type": "hint", "value": "Ouvre une commande puis clique sur Litige."},
        ],
        "sell": [
            {"label": "Devenir vendeur", "type": "route", "value": "/profile"},
            {"label": "Créer un produit", "type": "route", "value": "/product/create"},
            {"label": "Tableau vendeur", "type": "route", "value": "/seller/dashboard"},
        ],
        "delivery": [
            {"label": "Tableau livreur", "type": "route", "value": "/deliverer/dashboard"},
            {"label": "Voir commandes", "type": "route", "value": "/history"},
        ],
        "fashion": [
            {"label": "Rechercher un article", "type": "route", "value": "/search"},
            {"label": "Voir le catalogue", "type": "route", "value": "/feed"},
        ],
        "budget": [
            {"label": "Explorer les articles", "type": "route", "value": "/feed"},
        ],
    }
    actions = actions_map.get(intent, [{"label": "Aller au fil", "type": "route", "value": "/feed"}])
    if role_key == "deliverer":
        actions = [{"label": "Tableau livreur", "type": "route", "value": "/deliverer/dashboard"}] + actions
    elif role_key == "seller":
        actions = [{"label": "Tableau vendeur", "type": "route", "value": "/seller/dashboard"}] + actions
    return actions[:4]


def _local_reply(message: str, context: str = "") -> str:
    """Réponses utiles sans API externe."""
    msg = message.lower().strip()
    ctx = ""

    if re.search(r"\b(bonjour|salut|hello|bonsoir)\b", msg):
        return (
            "Bonjour ! Je suis Linho, ton assistant sur LinhoStyle. "
            "Je peux t'aider sur la mode, les commandes, les paiements Mobile Money, "
            "les livraisons et l'utilisation de la plateforme. Que souhaites-tu faire ?"
        )

    if re.search(r"\b(commande|suivre|livraison|statut)\b", msg):
        return (
            "Pour suivre une commande : va dans Profil puis Mes achats (acheteur) "
            "ou dans ton Tableau de bord vendeur. Les statuts vont de la confirmation "
            "à la préparation, l'expédition et la livraison. Le paiement reste protégé "
            "jusqu'à la réception."
            + ctx
        )

    if re.search(r"\b(payer|paiement|escrow|sécuris|securis|argent|momo|orange)\b", msg):
        return (
            "Sur LinhoStyle, tu peux payer par Mobile Money (MTN MoMo ou Orange Money) "
            "en utilisant le bouton Payer avec le code USSD pré-rempli, puis en envoyant "
            "la preuve de paiement. En cas de litige, utilise le centre de réclamation depuis ta commande."
            + ctx
        )

    if re.search(r"\b(vendeur|vendre|boutique|publier|produit)\b", msg):
        return (
            "Pour vendre : active le rôle vendeur dans ton profil, configure tes numéros "
            "MTN MoMo et Orange Money dans Paramètres de ma boutique, puis publie tes articles "
            "de mode avec photos, prix en FCFA, tailles, couleurs et état."
            + ctx
        )

    if re.search(r"\b(taille|vetement|vêtement|chaussure|sac|robe|pantalon|friperie|ndop|wax|tissu|mode)\b", msg):
        return (
            "Sur LinhoStyle, utilise la recherche et les filtres pour choisir la catégorie, "
            "la taille, la ville et l'état (neuf ou friperie). Tu peux aussi discuter directement "
            "avec le vendeur via la messagerie pour vérifier les mesures avant de commander."
            + ctx
        )

    if re.search(r"\b(livreur|livraison|mission)\b", msg):
        return (
            "En tant que livreur : consulte tes missions pour accepter une course, "
            "passe le statut à en livraison puis livré avec le code à 4 chiffres remis par l'acheteur."
            + ctx
        )

    return (
        "Je suis en mode local pour le moment : je peux te guider sur le catalogue mode, "
        "le panier, les commandes, les paiements Mobile Money, les boutiques et les livraisons. "
        "Précise ta demande, par exemple : « ouvre mon panier » ou « comment payer par Mobile Money »."
        + ctx
    )


def _local_payload(message: str, context: str = "", role: str | None = None) -> dict[str, Any]:
    intent = _detect_intent(message)
    text = _local_reply(message, context)
    return {
        "response": text,
        "source": "local",
        "intent": intent,
        "quick_actions": _intent_actions(intent, role),
        "suggestions": get_suggestions(role),
    }


async def _call_openrouter(
    messages: list[dict[str, str]], api_key: str, model: str
) -> str:
    candidate_models = list(
        dict.fromkeys([
            model,
            "meta-llama/llama-3.3-70b-instruct:free",
            "google/gemma-3-27b-it:free",
            "deepseek/deepseek-chat:free",
        ])
    )
    last_err = None
    async with httpx.AsyncClient(timeout=45.0) as client:
        for m_name in candidate_models:
            res = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "https://marketplace-agri.vercel.app",
                    "X-Title": "LinhoStyle",
                },
                json={
                    "model": m_name,
                    "messages": messages,
                    "max_tokens": 600,
                    "temperature": 0.7,
                },
            )
            if res.status_code >= 400:
                last_err = f"HTTP {res.status_code} sur {m_name}: {res.text[:250]}"
                print(f"[LINHO] OpenRouter error: {last_err}", flush=True)
                continue
            data = res.json()
            return data["choices"][0]["message"]["content"].strip()
    raise ValueError(last_err or "Aucun modèle OpenRouter disponible")


async def _call_openai(
    messages: list[dict[str, str]], api_key: str, model: str
) -> str:
    async with httpx.AsyncClient(timeout=45.0) as client:
        res = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "messages": messages,
                "max_tokens": 600,
                "temperature": 0.7,
            },
        )
        res.raise_for_status()
        data = res.json()
        return data["choices"][0]["message"]["content"].strip()


async def _call_gemini(
    messages: list[dict[str, str]], api_key: str, model: str
) -> str:
    contents = []
    for m in messages:
        if m["role"] == "system":
            continue
        role = "user" if m["role"] == "user" else "model"
        contents.append({"role": role, "parts": [{"text": m["content"]}]})

    system = next((m["content"] for m in messages if m["role"] == "system"), SYSTEM_PROMPT)
    candidate_models = list(dict.fromkeys([
        model,
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-2.5-flash",
        "gemini-2.0-flash",
    ]))
    last_err = None

    async with httpx.AsyncClient(timeout=45.0) as client:
        for m_name in candidate_models:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{m_name}:generateContent"
            res = await client.post(
                url,
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "systemInstruction": {"parts": [{"text": system}]},
                    "contents": contents,
                    "generationConfig": {"maxOutputTokens": 600, "temperature": 0.7},
                },
            )
            if res.status_code == 404:
                last_err = f"404 sur {m_name}: {res.text[:200]}"
                print(f"[LINHO] Gemini model unavailable: {last_err}")
                continue
            if res.status_code >= 400:
                detail = res.text[:400]
                print(f"[LINHO] Gemini HTTP {res.status_code} on {m_name}: {detail}")
                raise ValueError(f"HTTP {res.status_code}: {detail}")
            data = res.json()
            candidates = data.get("candidates") or []
            if not candidates:
                raise ValueError("Réponse Gemini vide")
            parts = candidates[0].get("content", {}).get("parts") or []
            return "".join(p.get("text", "") for p in parts).strip()

    raise ValueError(last_err or "Aucun modèle Gemini disponible")


async def generate_reply(
    message: str,
    history: list[dict[str, str]] | None = None,
    user_context: str = "",
    user_role: str | None = None,
) -> dict[str, Any]:
    message = (message or "").strip()
    if not message:
        return _local_payload(
            "bonjour",
            user_context,
            user_role,
        )

    hist = _normalize_history(history)
    context_block = f"\n\nContexte utilisateur : {user_context}" if user_context else ""
    system = SYSTEM_PROMPT + context_block

    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    openrouter_model = os.getenv("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free")
    gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    api_messages: list[dict[str, str]] = [{"role": "system", "content": system}]
    api_messages.extend(hist)
    api_messages.append({"role": "user", "content": message})
    intent = _detect_intent(message)
    actions = _intent_actions(intent, user_role)
    suggestions = get_suggestions(user_role)

    if openrouter_key:
        print(f"[LINHO] Calling OpenRouter (model={openrouter_model})", flush=True)
        try:
            text = await _call_openrouter(api_messages, openrouter_key, openrouter_model)
            return {
                "response": text,
                "source": "openrouter",
                "intent": intent,
                "quick_actions": actions,
                "suggestions": suggestions,
            }
        except Exception as e:
            print(f"[LINHO] OpenRouter error: {e}", flush=True)

    if openai_key:
        try:
            text = await _call_openai(api_messages, openai_key, openai_model)
            return {
                "response": text,
                "source": "openai",
                "intent": intent,
                "quick_actions": actions,
                "suggestions": suggestions,
            }
        except Exception as e:
            print(f"LinhoBot OpenAI error: {e}")

    if gemini_key:
        print(f"[LINHO] Calling Gemini (model={gemini_model}, key_len={len(gemini_key)}, prefix={gemini_key[:4]}...)", flush=True)
        try:
            text = await _call_gemini(api_messages, gemini_key, gemini_model)
            return {
                "response": text,
                "source": "gemini",
                "intent": intent,
                "quick_actions": actions,
                "suggestions": suggestions,
            }
        except Exception as e:
            print(f"[LINHO] Gemini error: {e}", flush=True)
    else:
        print("[LINHO] GEMINI_API_KEY absente ou vide — mode local.", flush=True)

    return _local_payload(message, user_context, user_role)
