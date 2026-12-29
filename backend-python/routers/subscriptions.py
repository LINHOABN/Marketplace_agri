import io
import uuid
from typing import Optional
from urllib.parse import urlparse
import httpx
from PIL import Image
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from database import get_db
from dependencies import get_current_user, is_seller, is_admin, get_db_authorized_roles
from services.payment_provider import get_subscription_payment_provider
from services.momo_config import get_momo_config, build_ussd_instructions
from services.finance_service import ensure_wallet_exists
from services.subscriptions import (
    check_and_sync_seller_subscription,
    activate_plan,
    get_plan,
)
from utils.blob_storage import is_blob_configured, upload_bytes_to_blob, BLOB_READ_WRITE_TOKEN
from utils.upload_service import UPLOAD_DIR

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])

MAX_PROOF_BYTES = 5 * 1024 * 1024  # 5 Mo


class PaymentInstructionsReq(BaseModel):
    request_type: str = "subscription"  # 'subscription' | 'recharge'
    plan_code: Optional[str] = None
    amount_fcfa: Optional[int] = None
    operator: str  # 'mtn_momo' | 'orange_money'
    order_id: Optional[str] = None


class ManualPaymentSubmit(BaseModel):
    request_type: str = "subscription"  # 'subscription' | 'recharge'
    plan_code: Optional[str] = None
    amount_fcfa: Optional[int] = None
    operator: str  # 'mtn_momo' | 'orange_money'
    transaction_ref: str
    sender_phone: str
    reference_code: str
    screenshot_url: str


class PayWithWalletReq(BaseModel):
    plan_code: str


class AdminDecisionReq(BaseModel):
    approve: bool
    reason: Optional[str] = None
    received_amount_fcfa: Optional[int] = None


class AdminPlanUpdate(BaseModel):
    price_fcfa: int
    max_products: int
    max_photos: int


class AdminMomoSettingsUpdate(BaseModel):
    ADMIN_NOM: Optional[str] = None
    ADMIN_MTN: Optional[str] = None
    ADMIN_ORANGE: Optional[str] = None
    USSD_MTN_FORMAT: Optional[str] = None
    USSD_ORANGE_FORMAT: Optional[str] = None
    mtn_momo_number: Optional[str] = None
    mtn_momo_name: Optional[str] = None
    orange_money_number: Optional[str] = None
    orange_money_name: Optional[str] = None
    launch_offer_enabled: bool = True
    launch_offer_slots: int = 50


@router.get("/plans")
async def list_plans(db: Session = Depends(get_db)):
    rows = db.execute(
        text("""
            SELECT code, name, price_fcfa, max_products, max_photos, features
            FROM subscription_plans
            WHERE is_active = TRUE
            ORDER BY price_fcfa ASC
        """)
    ).mappings().all()
    launch_enabled = db.execute(text("SELECT value FROM platform_settings WHERE key = 'launch_offer_enabled'")).scalar()
    return {
        "plans": [dict(r) for r in rows],
        "launch_offer_enabled": str(launch_enabled).lower() == "true",
    }


@router.get("/me")
async def my_subscription(current_user: dict = Depends(is_seller), db: Session = Depends(get_db)):
    seller_id = str(current_user["id"])
    ent = check_and_sync_seller_subscription(db, seller_id)
    active_products = db.execute(
        text("""
            SELECT COUNT(*) FROM products p
            JOIN shops s ON p.shop_id = s.id
            WHERE s.seller_id = CAST(:sid AS uuid) AND COALESCE(p.is_hidden, FALSE) = FALSE
        """),
        {"sid": seller_id},
    ).scalar() or 0
    hidden_products = db.execute(
        text("""
            SELECT COUNT(*) FROM products p
            JOIN shops s ON p.shop_id = s.id
            WHERE s.seller_id = CAST(:sid AS uuid) AND COALESCE(p.is_hidden, FALSE) = TRUE
        """),
        {"sid": seller_id},
    ).scalar() or 0

    requests_rows = db.execute(
        text("""
            SELECT id, request_type, plan_code, amount_fcfa, received_amount_fcfa,
                   operator, transaction_ref, sender_phone, reference_code,
                   status, rejection_reason, created_at, reviewed_at
            FROM subscription_payment_requests
            WHERE seller_id = CAST(:sid AS uuid)
            ORDER BY created_at DESC
            LIMIT 30
        """),
        {"sid": seller_id},
    ).mappings().all()

    return {
        "subscription": ent,
        "usage": {
            "active_products": active_products,
            "hidden_products": hidden_products,
        },
        "payment_requests": [
            {**dict(r), "id": str(r["id"])}
            for r in requests_rows
        ],
    }


@router.post("/upload-proof")
async def upload_payment_proof(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Upload privé de la capture d'écran (JPG ou PNG uniquement, max 5 Mo)."""
    mime = (file.content_type or "").split(";")[0].strip().lower()
    if mime not in ("image/jpeg", "image/jpg", "image/png"):
        raise HTTPException(status_code=400, detail="Capture invalide : format JPG ou PNG obligatoire.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Fichier capture vide.")
    if len(content) > MAX_PROOF_BYTES:
        raise HTTPException(status_code=400, detail="Capture trop volumineuse (5 Mo maximum).")

    try:
        with Image.open(io.BytesIO(content)) as img:
            fmt = (img.format or "").upper()
            img.verify()
        if fmt not in ("JPEG", "PNG"):
            raise HTTPException(status_code=400, detail="Capture invalide : image JPG ou PNG uniquement.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Image corrompue ou invalide.")

    ext = ".png" if fmt == "PNG" else ".jpg"
    fname = f"proof-{current_user['id']}-{uuid.uuid4().hex[:10]}{ext}"

    if is_blob_configured():
        pathname = f"LinhoStyle/private-proofs/{fname}"
        url = upload_bytes_to_blob(content, pathname, "image/png" if ext == ".png" else "image/jpeg")
        return {"url": url}

    proof_dir = UPLOAD_DIR / "private_proofs"
    proof_dir.mkdir(parents=True, exist_ok=True)
    (proof_dir / fname).write_bytes(content)
    return {"url": f"private://proofs/{fname}"}


@router.get("/requests/{request_id}/screenshot")
async def get_request_screenshot(
    request_id: str,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Accès privé à la capture : uniquement le vendeur propriétaire ou un administrateur."""
    row = db.execute(
        text("SELECT seller_id, screenshot_url FROM subscription_payment_requests WHERE id = CAST(:id AS uuid)"),
        {"id": request_id},
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Demande introuvable.")

    uid = str(current_user["id"])
    roles = await get_db_authorized_roles(uid, db)
    if str(row["seller_id"]) != uid and "admin" not in roles:
        raise HTTPException(status_code=403, detail="Accès refusé à cette capture privée.")

    shot = (row["screenshot_url"] or "").strip()
    if not shot:
        raise HTTPException(status_code=404, detail="Aucune capture jointe.")

    if shot.startswith("private://proofs/"):
        fname = shot.replace("private://proofs/", "", 1).replace("..", "")
        fpath = UPLOAD_DIR / "private_proofs" / fname
        if not fpath.exists():
            raise HTTPException(status_code=404, detail="Capture introuvable.")
        media_type = "image/png" if fname.endswith(".png") else "image/jpeg"
        return Response(content=fpath.read_bytes(), media_type=media_type, headers={"Cache-Control": "private, no-store"})

    if "/media/blob?url=" in shot:
        from urllib.parse import unquote
        blob_url = unquote(shot.split("/media/blob?url=", 1)[1])
    else:
        blob_url = shot

    parsed = urlparse(blob_url)
    if parsed.scheme == "https" and parsed.netloc.endswith(".blob.vercel-storage.com"):
        headers = {"Authorization": f"Bearer {BLOB_READ_WRITE_TOKEN}"} if BLOB_READ_WRITE_TOKEN else {}
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(blob_url, headers=headers, follow_redirects=True)
            if resp.status_code != 200:
                raise HTTPException(status_code=404, detail="Capture introuvable.")
            return Response(
                content=resp.content,
                media_type=resp.headers.get("content-type", "image/jpeg"),
                headers={"Cache-Control": "private, no-store"},
            )

    raise HTTPException(status_code=404, detail="Format de capture non pris en charge.")


@router.post("/payment-instructions")
async def get_payment_instructions(
    req: PaymentInstructionsReq,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.request_type not in ("subscription", "recharge"):
        raise HTTPException(status_code=400, detail="Type de paiement invalide.")
    if req.operator not in ("mtn_momo", "orange_money"):
        raise HTTPException(status_code=400, detail="Opérateur invalide (mtn_momo ou orange_money).")

    plan = None
    if req.request_type == "subscription":
        if req.plan_code not in ("essentiel", "pro"):
            raise HTTPException(status_code=400, detail="Formule payante invalide.")
        plan = get_plan(db, req.plan_code)
        amount_fcfa = int(plan["price_fcfa"])
        ref_code = f"LS-{req.plan_code[:3].upper()}-{uuid.uuid4().hex[:6].upper()}"
    else:
        amount_fcfa = int(req.amount_fcfa or 0)
        if amount_fcfa < 100 or amount_fcfa > 5_000_000:
            raise HTTPException(status_code=400, detail="Le montant de recharge doit être compris entre 100 et 5 000 000 FCFA.")
        ref_code = f"LS-REC-{uuid.uuid4().hex[:6].upper()}"

    provider = get_subscription_payment_provider()
    instructions = provider.get_payment_instructions(db, req.operator, amount_fcfa, ref_code)

    # Si paiement d'une commande, afficher les informations Mobile Money du vendeur s'il les a renseignées
    if req.order_id:
        seller_momo = db.execute(
            text("""
                SELECT s.momo_name, s.momo_mtn, s.momo_orange, s.name as shop_name, u.full_name as seller_name
                FROM orders o
                LEFT JOIN products p ON o.product_id = p.id
                LEFT JOIN shops s ON p.shop_id = s.id OR o.seller_id = s.seller_id
                LEFT JOIN users u ON s.seller_id = u.id
                WHERE o.id::text = :oid
                LIMIT 1
            """),
            {"oid": str(req.order_id)},
        ).mappings().first()
        if seller_momo:
            seller_num = (
                seller_momo["momo_orange"] if req.operator == "orange_money" else seller_momo["momo_mtn"]
            )
            if seller_num and str(seller_num).strip():
                seller_name = (seller_momo["momo_name"] or seller_momo["seller_name"] or seller_momo["shop_name"] or "").strip()
                instructions = build_ussd_instructions(
                    db,
                    req.operator,
                    amount_fcfa,
                    ref_code,
                    override_name=seller_name,
                    override_number=str(seller_num).strip(),
                )
                instructions["recipient_source"] = "seller"
            else:
                instructions["recipient_source"] = "admin"
    return {"plan": plan, "instructions": instructions}


@router.post("/manual-payment", status_code=201)
async def submit_manual_payment(
    req: ManualPaymentSubmit,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    seller_id = str(current_user["id"])
    if req.request_type not in ("subscription", "recharge"):
        raise HTTPException(status_code=400, detail="Type de demande invalide.")
    if req.operator not in ("mtn_momo", "orange_money"):
        raise HTTPException(status_code=400, detail="Opérateur invalide.")

    tx_ref = req.transaction_ref.strip()
    phone = req.sender_phone.strip()
    shot = (req.screenshot_url or "").strip()
    if len(tx_ref) < 4:
        raise HTTPException(status_code=400, detail="Identifiant de transaction invalide.")
    if len(phone) < 8:
        raise HTTPException(status_code=400, detail="Numéro de téléphone du payeur invalide.")
    if not shot:
        raise HTTPException(status_code=400, detail="La capture d'écran (JPG ou PNG) est obligatoire.")

    if req.request_type == "subscription":
        if req.plan_code not in ("essentiel", "pro"):
            raise HTTPException(status_code=400, detail="Formule invalide.")
        plan = get_plan(db, req.plan_code)
        amount = int(plan["price_fcfa"])
        plan_code = req.plan_code
    else:
        amount = int(req.amount_fcfa or 0)
        if amount < 100 or amount > 5_000_000:
            raise HTTPException(status_code=400, detail="Montant de recharge invalide (100 à 5 000 000 FCFA).")
        plan_code = None

    existing_tx = db.execute(
        text("SELECT id FROM subscription_payment_requests WHERE LOWER(transaction_ref) = LOWER(:tx) LIMIT 1"),
        {"tx": tx_ref},
    ).first()
    if existing_tx:
        raise HTTPException(status_code=400, detail="Cet identifiant de transaction a déjà été utilisé.")

    try:
        row = db.execute(
            text("""
                INSERT INTO subscription_payment_requests
                    (seller_id, request_type, plan_code, amount_fcfa, operator, transaction_ref, sender_phone, reference_code, screenshot_url, status)
                VALUES
                    (CAST(:sid AS uuid), :rtype, :code, :amt, :op, :tx, :phone, :ref, :shot, 'pending')
                RETURNING id, status, created_at
            """),
            {
                "sid": seller_id,
                "rtype": req.request_type,
                "code": plan_code,
                "amt": amount,
                "op": req.operator,
                "tx": tx_ref,
                "phone": phone,
                "ref": req.reference_code.strip(),
                "shot": shot,
            },
        ).mappings().first()

        db.execute(
            text("""
                INSERT INTO subscription_audit_logs (seller_id, request_id, action, plan_code, amount_fcfa, note)
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), :action, :code, :amt, :note)
            """),
            {
                "sid": seller_id,
                "rid": str(row["id"]),
                "action": "recharge_submitted" if req.request_type == "recharge" else "payment_submitted",
                "code": plan_code or "recharge",
                "amt": amount,
                "note": f"TX {tx_ref} ({req.operator})",
            },
        )

        # Notifier tous les administrateurs
        admins = db.execute(text("SELECT DISTINCT user_id FROM user_roles WHERE role = 'admin'")).scalars().all()
        notif_title = "Nouvelle recharge Mobile Money" if req.request_type == "recharge" else "Nouveau paiement abonnement"
        notif_content = f"Montant : {amount:,} FCFA ({req.operator}) — TX {tx_ref}".replace(",", " ")
        admin_notifs = []
        for aid in admins:
            n = db.execute(
                text("""
                    INSERT INTO notifications (user_id, title, content, type, target_id)
                    VALUES (CAST(:uid AS uuid), :title, :content, 'admin_payment', :tid)
                    RETURNING id, user_id, title, content, type, target_id, is_read, created_at
                """),
                {"uid": str(aid), "title": notif_title, "content": notif_content, "tid": str(row["id"])},
            ).mappings().first()
            if n:
                admin_notifs.append(n)

        db.commit()

        sio = getattr(request.app.state, "sio", None)
        if sio:
            for n in admin_notifs:
                await sio.emit("new-notification", {k: str(v) if k in ("id", "user_id", "created_at") else v for k, v in dict(n).items()}, room=str(n["user_id"]))

        return {
            "id": str(row["id"]),
            "status": row["status"],
            "message": "Preuve envoyée. Statut : En attente de validation par l'administrateur.",
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Cet identifiant de transaction a déjà été utilisé.")


@router.post("/pay-with-wallet")
async def pay_subscription_with_wallet(
    body: PayWithWalletReq,
    request: Request,
    current_user: dict = Depends(is_seller),
    db: Session = Depends(get_db),
):
    """Permet d'activer un abonnement premium directement avec le solde du compte, sans validation admin."""
    seller_id = str(current_user["id"])
    if body.plan_code not in ("essentiel", "pro"):
        raise HTTPException(status_code=400, detail="Formule payante invalide.")

    plan = get_plan(db, body.plan_code)
    price = int(plan["price_fcfa"])
    if price <= 0:
        raise HTTPException(status_code=400, detail="Cette formule est déjà gratuite.")

    wallet_id = ensure_wallet_exists(db, seller_id)
    wallet = db.execute(
        text("SELECT id, balance FROM wallets WHERE id = CAST(:wid AS uuid) FOR UPDATE"),
        {"wid": str(wallet_id)},
    ).mappings().first()

    if not wallet or float(wallet["balance"]) < price:
        raise HTTPException(status_code=400, detail="Solde insuffisant pour payer cet abonnement.")

    db.execute(
        text("UPDATE wallets SET balance = balance - :amt, updated_at = NOW() WHERE id = CAST(:wid AS uuid)"),
        {"amt": price, "wid": str(wallet["id"])},
    )
    db.execute(
        text("""
            INSERT INTO transactions (id, wallet_id, user_id, type, amount, status, description, reference)
            VALUES (gen_random_uuid(), CAST(:wid AS uuid), CAST(:uid AS uuid), 'commission', :amt, 'completed', :desc, :ref)
        """),
        {
            "wid": str(wallet["id"]),
            "uid": seller_id,
            "amt": -price,
            "desc": f"Abonnement {plan['name']} payé via solde",
            "ref": f"SUB-WAL-{uuid.uuid4().hex[:8].upper()}",
        },
    )
    activate_plan(db, seller_id, body.plan_code, days=30, is_launch_offer=False)
    db.execute(
        text("""
            INSERT INTO subscription_audit_logs (seller_id, action, plan_code, amount_fcfa, note)
            VALUES (CAST(:sid AS uuid), 'wallet_payment', :code, :amt, 'Activé immédiatement par le solde du compte')
        """),
        {"sid": seller_id, "code": body.plan_code, "amt": price},
    )
    new_bal = db.execute(text("SELECT balance FROM wallets WHERE id = CAST(:wid AS uuid)"), {"wid": str(wallet["id"])}).scalar()
    db.commit()

    sio = getattr(request.app.state, "sio", None)
    if sio:
        await sio.emit("wallet-updated", {"balance": float(new_bal or 0)}, room=seller_id)

    return {
        "success": True,
        "message": f"Formule {plan['name']} activée grâce à votre solde !",
        "new_balance": float(new_bal or 0),
    }


@router.get("/my-requests")
async def get_my_requests(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    uid = str(current_user["id"])
    rows = db.execute(
        text("""
            SELECT id, request_type, plan_code, amount_fcfa, received_amount_fcfa,
                   operator, transaction_ref, sender_phone, reference_code,
                   status, rejection_reason, created_at, reviewed_at
            FROM subscription_payment_requests
            WHERE seller_id = CAST(:sid AS uuid)
            ORDER BY created_at DESC
            LIMIT 30
        """),
        {"sid": uid},
    ).mappings().all()
    return [{**dict(r), "id": str(r["id"])} for r in rows]


@router.get("/admin/requests")
async def admin_list_requests(
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    reqs = db.execute(
        text("""
            SELECT r.*, u.full_name AS seller_name, u.phone AS seller_phone, u.email AS seller_email
            FROM subscription_payment_requests r
            JOIN users u ON r.seller_id = u.id
            ORDER BY (CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END), r.created_at DESC
            LIMIT 100
        """)
    ).mappings().all()

    logs = db.execute(
        text("""
            SELECT l.*, u.full_name AS seller_name, a.full_name AS admin_name
            FROM subscription_audit_logs l
            LEFT JOIN users u ON l.seller_id = u.id
            LEFT JOIN users a ON l.admin_id = a.id
            ORDER BY l.created_at DESC
            LIMIT 100
        """)
    ).mappings().all()

    cfg = get_momo_config(db)
    extra = db.execute(
        text("SELECT key, value FROM platform_settings WHERE key IN ('launch_offer_enabled','launch_offer_slots')")
    ).mappings().all()
    settings_dict = {**cfg, **{r["key"]: r["value"] for r in extra}}

    return {
        "requests": [{**dict(r), "id": str(r["id"]), "seller_id": str(r["seller_id"])} for r in reqs],
        "audit_logs": [{**dict(l), "id": str(l["id"]), "seller_id": str(l["seller_id"])} for l in logs],
        "settings": settings_dict,
    }


@router.post("/admin/requests/{request_id}/decide")
async def admin_decide_request(
    request_id: str,
    body: AdminDecisionReq,
    request: Request,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    admin_id = str(current_user["id"])
    req_row = db.execute(
        text("SELECT * FROM subscription_payment_requests WHERE id = CAST(:id AS uuid) FOR UPDATE"),
        {"id": request_id},
    ).mappings().first()

    if not req_row:
        raise HTTPException(status_code=404, detail="Demande introuvable.")
    if req_row["status"] != "pending":
        raise HTTPException(status_code=400, detail="Cette demande a déjà été traitée.")

    req_type = req_row.get("request_type") or "subscription"
    seller_id = str(req_row["seller_id"])
    sio = getattr(request.app.state, "sio", None)

    if body.approve:
        received = int(body.received_amount_fcfa) if body.received_amount_fcfa is not None else int(req_row["amount_fcfa"])
        if received <= 0:
            raise HTTPException(status_code=400, detail="Le montant reçu doit être supérieur à 0 FCFA.")

        if req_type == "subscription":
            plan = get_plan(db, req_row["plan_code"])
            expected_price = int(plan["price_fcfa"])
            if received < expected_price:
                raise HTTPException(
                    status_code=400,
                    detail=f"Montant reçu insuffisant ({received} FCFA < {expected_price} FCFA). Refusez la demande avec un motif.",
                )
            activate_plan(db, seller_id, req_row["plan_code"], days=30, is_launch_offer=False)
            action_name = "payment_approved"
            notif_title = "Abonnement activé !"
            notif_msg = f"Votre formule {plan['name']} est active pour 30 jours ({received:,} FCFA validés).".replace(",", " ")
        else:
            wallet_id = ensure_wallet_exists(db, seller_id)
            db.execute(
                text("UPDATE wallets SET balance = balance + :amt, updated_at = NOW() WHERE id = CAST(:wid AS uuid)"),
                {"amt": received, "wid": str(wallet_id)},
            )
            db.execute(
                text("""
                    INSERT INTO transactions (id, wallet_id, user_id, type, amount, status, description, reference)
                    VALUES (gen_random_uuid(), CAST(:wid AS uuid), CAST(:uid AS uuid), 'deposit', :amt, 'completed', :desc, :ref)
                """),
                {
                    "wid": str(wallet_id),
                    "uid": seller_id,
                    "amt": received,
                    "desc": f"Recharge Mobile Money validée ({req_row['operator']})",
                    "ref": req_row["transaction_ref"],
                },
            )
            action_name = "recharge_approved"
            notif_title = "Recharge validée !"
            notif_msg = f"+{received:,} FCFA ajoutés à votre solde LinhoStyle.".replace(",", " ")

        db.execute(
            text("""
                UPDATE subscription_payment_requests
                SET status = 'approved', received_amount_fcfa = :rec, reviewed_by = CAST(:aid AS uuid), reviewed_at = NOW()
                WHERE id = CAST(:id AS uuid)
            """),
            {"rec": received, "aid": admin_id, "id": request_id},
        )
        db.execute(
            text("""
                INSERT INTO subscription_audit_logs (seller_id, request_id, admin_id, action, plan_code, amount_fcfa, note)
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), CAST(:aid AS uuid), :act, :code, :amt, :note)
            """),
            {
                "sid": seller_id,
                "rid": request_id,
                "aid": admin_id,
                "act": action_name,
                "code": req_row["plan_code"] or "recharge",
                "amt": received,
                "note": f"Validé ({received} FCFA reçus) — TX {req_row['transaction_ref']}",
            },
        )
        notif = db.execute(
            text("""
                INSERT INTO notifications (user_id, title, content, type, target_id)
                VALUES (CAST(:uid AS uuid), :title, :content, 'payment', :tid)
                RETURNING id, user_id, title, content, type, target_id, is_read, created_at
            """),
            {"uid": seller_id, "title": notif_title, "content": notif_msg, "tid": request_id},
        ).mappings().first()
        new_bal = db.execute(text("SELECT balance FROM wallets WHERE user_id = CAST(:uid AS uuid)"), {"uid": seller_id}).scalar()
        db.commit()

        if sio and notif:
            await sio.emit("new-notification", {k: str(v) if k in ("id", "user_id", "created_at") else v for k, v in dict(notif).items()}, room=seller_id)
            if req_type == "recharge":
                await sio.emit("wallet-updated", {"balance": float(new_bal or 0)}, room=seller_id)

        return {"success": True, "status": "approved", "received_amount_fcfa": received}
    else:
        reason = (body.reason or "").strip()
        if not reason:
            raise HTTPException(status_code=400, detail="Un motif de refus est obligatoire.")
        db.execute(
            text("""
                UPDATE subscription_payment_requests
                SET status = 'rejected', rejection_reason = :reason, reviewed_by = CAST(:aid AS uuid), reviewed_at = NOW()
                WHERE id = CAST(:id AS uuid)
            """),
            {"reason": reason, "aid": admin_id, "id": request_id},
        )
        db.execute(
            text("""
                INSERT INTO subscription_audit_logs (seller_id, request_id, admin_id, action, plan_code, amount_fcfa, note)
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), CAST(:aid AS uuid), :act, :code, :amt, :note)
            """),
            {
                "sid": seller_id,
                "rid": request_id,
                "aid": admin_id,
                "act": "recharge_rejected" if req_type == "recharge" else "payment_rejected",
                "code": req_row["plan_code"] or "recharge",
                "amt": req_row["amount_fcfa"],
                "note": reason,
            },
        )
        notif = db.execute(
            text("""
                INSERT INTO notifications (user_id, title, content, type, target_id)
                VALUES (CAST(:uid AS uuid), 'Paiement refusé', :content, 'payment', :tid)
                RETURNING id, user_id, title, content, type, target_id, is_read, created_at
            """),
            {"uid": seller_id, "content": f"Votre preuve Mobile Money a été refusée : {reason}", "tid": request_id},
        ).mappings().first()
        db.commit()

        if sio and notif:
            await sio.emit("new-notification", {k: str(v) if k in ("id", "user_id", "created_at") else v for k, v in dict(notif).items()}, room=seller_id)

        return {"success": True, "status": "rejected"}


@router.put("/admin/plans/{code}")
async def admin_update_plan(
    code: str,
    body: AdminPlanUpdate,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    if body.price_fcfa < 0 or body.max_products < 1 or body.max_photos < 1:
        raise HTTPException(status_code=400, detail="Valeurs invalides.")
    res = db.execute(
        text("""
            UPDATE subscription_plans
            SET price_fcfa = :price, max_products = :mp, max_photos = :mph, updated_at = NOW()
            WHERE code = :code
            RETURNING code
        """),
        {"price": body.price_fcfa, "mp": body.max_products, "mph": body.max_photos, "code": code},
    ).first()
    if not res:
        raise HTTPException(status_code=404, detail="Formule introuvable.")
    db.commit()
    return {"success": True}


@router.put("/admin/momo-settings")
async def admin_update_momo_settings(
    body: AdminMomoSettingsUpdate,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    admin_nom = (body.ADMIN_NOM or body.mtn_momo_name or body.orange_money_name or "").strip()
    admin_mtn = (body.ADMIN_MTN or body.mtn_momo_number or "").strip()
    admin_orange = (body.ADMIN_ORANGE or body.orange_money_number or "").strip()

    pairs = {
        "ADMIN_NOM": admin_nom,
        "ADMIN_MTN": admin_mtn,
        "ADMIN_ORANGE": admin_orange,
        "mtn_momo_name": admin_nom,
        "mtn_momo_number": admin_mtn,
        "orange_money_name": admin_nom,
        "orange_money_number": admin_orange,
        "launch_offer_enabled": "true" if body.launch_offer_enabled else "false",
        "launch_offer_slots": str(max(0, body.launch_offer_slots)),
    }
    if body.USSD_MTN_FORMAT:
        pairs["USSD_MTN_FORMAT"] = body.USSD_MTN_FORMAT.strip()
    if body.USSD_ORANGE_FORMAT:
        pairs["USSD_ORANGE_FORMAT"] = body.USSD_ORANGE_FORMAT.strip()

    for k, v in pairs.items():
        if v:
            db.execute(
                text("""
                    INSERT INTO platform_settings (key, value)
                    VALUES (:k, :v)
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """),
                {"k": k, "v": v},
            )
    db.commit()
    return {"success": True}
