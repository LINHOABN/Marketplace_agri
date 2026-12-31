import json
import os
from typing import Optional
from sqlalchemy.orm import Session
from sqlalchemy import text

_firebase_app = None
_init_attempted = False


def _get_firebase_app():
    global _firebase_app, _init_attempted
    if _firebase_app is not None:
        return _firebase_app
    if _init_attempted:
        return None
    _init_attempted = True

    raw = os.getenv("FIREBASE_SERVICE_ACCOUNT", "").strip()
    if not raw:
        print("[FCM] FIREBASE_SERVICE_ACCOUNT non configuré.", flush=True)
        return None

    try:
        import firebase_admin
        from firebase_admin import credentials

        cred_dict = json.loads(raw)
        cred = credentials.Certificate(cred_dict)
        _firebase_app = firebase_admin.initialize_app(cred)
        print("[FCM] Firebase Admin initialisé avec succès.", flush=True)
        return _firebase_app
    except Exception as exc:
        print(f"[FCM] Erreur init Firebase Admin: {exc}", flush=True)
        return None


def send_fcm_to_user(
    db: Session,
    user_id: str,
    title: str,
    body: str,
    url: str = "/conversations",
) -> bool:
    app = _get_firebase_app()
    if app is None:
        return False

    try:
        token = db.execute(
            text("SELECT fcm_token FROM users WHERE id = CAST(:uid AS uuid)"),
            {"uid": str(user_id)},
        ).scalar()
        if not token:
            return False

        from firebase_admin import messaging

        base_url = os.getenv("FRONTEND_URL", "https://marketplace-agri.vercel.app").rstrip("/")
        full_url = url if url.startswith("https://") else f"{base_url}/{url.lstrip('/')}"

        msg = messaging.Message(
            token=token,
            notification=messaging.Notification(
                title=title,
                body=body[:180],
            ),
            data={
                "title": title,
                "body": body[:180],
                "url": full_url,
            },
            webpush=messaging.WebpushConfig(
                headers={
                    "Urgency": "high",
                    "TTL": "86400",
                },
                notification=messaging.WebpushNotification(
                    title=title,
                    body=body[:180],
                    icon=f"{base_url}/icon-192.png",
                    badge=f"{base_url}/icon-192.png",
                    require_interaction=True,
                ),
                fcm_options=messaging.WebpushFCMOptions(link=full_url),
            ),
        )
        msg_id = messaging.send(msg, app=app)
        print(f"[FCM] Push envoyé à {user_id} | token={token[:12]}... | msg_id={msg_id}", flush=True)
        return True
    except Exception as exc:
        print(f"[FCM] Échec envoi push à {user_id}: {exc}", flush=True)
        return False
