from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from dotenv import load_dotenv
import os
import socketio
from pathlib import Path
from typing import Set, Dict

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

UPLOADS_DIR = BASE_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

# Create Socket.io server - On autorise tout ici pour éviter les erreurs 400 sur OPTIONS
sio = socketio.AsyncServer(async_mode='asgi', cors_allowed_origins='*')

from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from uuid import UUID

# Override JSONResponse to handle UUIDs globally
class CustomJSONResponse(JSONResponse):
    def render(self, content) -> bytes:
        return super().render(jsonable_encoder(content, custom_encoder={UUID: str}))

app = FastAPI(title="LinhoStyle API", version="2.0.0", default_response_class=CustomJSONResponse)

# Store socket users: userId (as string) -> Set of socketId
socket_users: Dict[str, Set[str]] = {}

# Make socket_users and sio available to routers
app.state.sio = sio
app.state.socket_users = socket_users

from services.db_bootstrap import ensure_database_ready

try:
    ensure_database_ready()
except Exception as _bootstrap_err:
    import logging as _logging
    _logging.getLogger("main").error("Database bootstrap error at startup: %s", _bootstrap_err)

from routers import feed, auth, media, products, posts, chat, orders, payments, wallet, ai, search, seller, shops, notifications, disputes, invoices, delivery, admin, system, admin_tips, categories, simulator, subscriptions, reports
from fastapi import APIRouter, Request, HTTPException, Depends

api_router = APIRouter(prefix="/api")

@api_router.get("/version")
async def get_version():
    return {"version": "2.0.3-access-check"}

api_router.include_router(feed.router)
api_router.include_router(auth.router)
api_router.include_router(media.router)
app.include_router(media.router)  # Fallback si une URL contient déjà /api/media/blob avec API_URL=/api
api_router.include_router(products.router)
api_router.include_router(posts.router)
api_router.include_router(chat.router, prefix="/chat")
api_router.include_router(orders.router)
api_router.include_router(payments.router)
api_router.include_router(wallet.router)
api_router.include_router(ai.router)
api_router.include_router(search.router)
api_router.include_router(seller.router)
api_router.include_router(shops.router)
api_router.include_router(notifications.router)
api_router.include_router(disputes.router)
api_router.include_router(invoices.router)
api_router.include_router(delivery.router)
api_router.include_router(admin.router)
api_router.include_router(system.router)
api_router.include_router(admin_tips.router)
api_router.include_router(categories.router)
api_router.include_router(simulator.router)
api_router.include_router(subscriptions.router)
api_router.include_router(reports.router)

@api_router.get("/admin/error-logs")
async def get_error_logs(current_user: dict = Depends(__import__("dependencies").is_admin), db = Depends(__import__("database").get_db)):
    from sqlalchemy import text as _sql_text
    rows = db.execute(
        _sql_text("SELECT id, method, path, status_code, error_message, created_at FROM error_logs ORDER BY created_at DESC LIMIT 100")
    ).mappings().all()
    return [dict(r) for r in rows]

app.include_router(api_router)

# Mount uploads directory for static files
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/api/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="api_uploads")

# Le montage manuel est supprimé car on va envelopper l'app entière
# app.mount("/socket.io", socket_app)

# Socket.io Events
@sio.event
async def connect(sid, environ, auth=None):
    token = None
    if auth and isinstance(auth, dict):
        token = auth.get('token')
    if not token:
        print(f"[Socket] Connexion refusée (sans token) pour {sid}")
        return False

    from jose import jwt
    from utils.security import SECRET_KEY, ALGORITHM
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = str(payload.get("id") or payload.get("sub") or "")
        if not user_id or user_id == 'None':
            print(f"[Socket] Connexion refusée (payload invalide) pour {sid}")
            return False

        await sio.save_session(sid, {"user_id": user_id})
        await sio.enter_room(sid, user_id)
        if user_id not in socket_users:
            socket_users[user_id] = set()
        socket_users[user_id].add(sid)
        print(f"[Socket] Connected & Joined: User {user_id} SID {sid}")
        return True
    except Exception as e:
        print(f"[Socket] Connexion refusée (JWT invalide): {str(e)}")
        return False

@sio.event
async def join(sid, userId):
    try:
        session = await sio.get_session(sid)
        auth_uid = session.get("user_id") if session else None
        if not auth_uid or str(userId) != str(auth_uid):
            print(f"[Socket] Refus join usurpation: SID {sid} auth={auth_uid} req={userId}")
            return
        await sio.enter_room(sid, str(auth_uid))
    except Exception as e:
        print(f"[Socket] Join error: {e}")

@sio.event
async def disconnect(sid):
    print(f"[Socket] Disconnected: {sid}")
    # Remove sid from socket_users
    for user_id in list(socket_users.keys()):
        if sid in socket_users[user_id]:
            socket_users[user_id].remove(sid)
            if not socket_users[user_id]:
                del socket_users[user_id]

# Capture de tous les événements pour diagnostic ultime
@sio.on('*')
async def catch_all(event, sid, data):
    print(f"[DEBUG] Event recu: {event} de SID: {sid}")

@sio.on('call-user')
async def call_user_handler(sid, data):
    session = await sio.get_session(sid)
    auth_uid = session.get("user_id") if session else None
    if not auth_uid:
        return
    target_id = str(data.get("to"))
    from_id = str(auth_uid)
    call_type = data.get("type", "unknown")
    print(f"[Signal] Appel {call_type} de {from_id} vers {target_id} (SID {sid})")
    
    online_sids = socket_users.get(target_id, set())
    if not online_sids:
        print(f"[Signal] Cible {target_id} NON connectee")
    else:
        print(f"[Signal] Cible {target_id} en ligne ({len(online_sids)} sockets)")

    await sio.emit('incoming-call', {
        **data,
        'from': sid,
        'from_id': from_id
    }, room=target_id)

@sio.on('answer-call')
async def answer_call_handler(sid, data):
    session = await sio.get_session(sid)
    if not session or not session.get("user_id"):
        return
    target_sid = data.get("to")
    target_id = data.get("to_id")
    target = str(target_id) if target_id else target_sid
    await sio.emit('call-answered', {
        'answer': data.get('answer'),
        'from': sid
    }, room=target)

@sio.on('ice-candidate')
async def ice_candidate_handler(sid, data):
    session = await sio.get_session(sid)
    if not session or not session.get("user_id"):
        return
    target_id = str(data.get("to"))
    await sio.emit('ice-candidate', {
        'candidate': data.get('candidate'),
        'from': sid
    }, room=target_id)

@sio.on('end-call')
async def end_call_handler(sid, data):
    session = await sio.get_session(sid)
    if not session or not session.get("user_id"):
        return
    target_id = str(data.get("to"))
    await sio.emit('call-ended', {'from': sid}, room=target_id)

@sio.event
async def ping_alive(sid):
    # Just an acknowledgment to keep the connection active
    pass

# CORS Configuration
# En production, on restreint aux domaines HTTPS. 
# En local, on autorise tout pour faciliter le développement.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # On autorise tout temporairement pour débloquer le local
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def error_logging_middleware(request, call_next):
    try:
        response = await call_next(request)
        if response.status_code >= 500:
            try:
                from database import SessionLocal
                from sqlalchemy import text as _sql_text
                db = SessionLocal()
                db.execute(
                    _sql_text("INSERT INTO error_logs (method, path, status_code, error_message) VALUES (:m, :p, :s, :msg)"),
                    {"m": request.method, "p": str(request.url.path)[:500], "s": response.status_code, "msg": "HTTP 5xx response"},
                )
                db.commit()
                db.close()
            except Exception:
                pass
        return response
    except Exception as exc:
        try:
            from database import SessionLocal
            from sqlalchemy import text as _sql_text
            db = SessionLocal()
            db.execute(
                _sql_text("INSERT INTO error_logs (method, path, status_code, error_message) VALUES (:m, :p, 500, :msg)"),
                {"m": request.method, "p": str(request.url.path)[:500], "msg": str(exc)[:1000]},
            )
            db.commit()
            db.close()
        except Exception:
            pass
        raise


@app.get("/")
async def root():
    return {
        "message": "LinhoStyle Python Backend is Running",
        "status": "online",
        "version": "2.0.0"
    }

# Fusionner Socket.io avec l'app FastAPI
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

if __name__ == "__main__":
    # Render utilise souvent le port 10000 par défaut si non spécifié
    port = int(os.getenv("PORT", 10000))
    print(f">>> [READY] Starting on port {port}")
    uvicorn.run(socket_app, host="0.0.0.0", port=port)
