import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from database import get_db
from dependencies import is_seller, is_admin
from services.payment_provider import get_subscription_payment_provider
from services.subscriptions import (
    check_and_sync_seller_subscription,
    activate_plan,
    get_plan,
)

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])


class PaymentInstructionsReq(BaseModel):
    plan_code: str
    operator: str  # 'mtn_momo' or 'orange_money'


class ManualPaymentSubmit(BaseModel):
    plan_code: str
    operator: str  # 'mtn_momo' or 'orange_money'
    transaction_ref: str
    sender_phone: str
    reference_code: str
    screenshot_url: Optional[str] = None


class AdminDecisionReq(BaseModel):
    approve: bool
    reason: Optional[str] = None


class AdminPlanUpdate(BaseModel):
    price_fcfa: int
    max_products: int
    max_photos: int


class AdminMomoSettingsUpdate(BaseModel):
    mtn_momo_number: str
    mtn_momo_name: str
    orange_money_number: str
    orange_money_name: str
    launch_offer_enabled: bool
    launch_offer_slots: int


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
            SELECT id, plan_code, amount_fcfa, operator, transaction_ref, sender_phone,
                   reference_code, status, rejection_reason, created_at, reviewed_at
            FROM subscription_payment_requests
            WHERE seller_id = CAST(:sid AS uuid)
            ORDER BY created_at DESC
            LIMIT 20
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


@router.post("/payment-instructions")
async def get_payment_instructions(
    req: PaymentInstructionsReq,
    current_user: dict = Depends(is_seller),
    db: Session = Depends(get_db),
):
    if req.plan_code not in ("essentiel", "pro"):
        raise HTTPException(status_code=400, detail="Formule payante invalide.")
    if req.operator not in ("mtn_momo", "orange_money"):
        raise HTTPException(status_code=400, detail="Opérateur invalide (mtn_momo ou orange_money).")

    plan = get_plan(db, req.plan_code)
    ref_code = f"LS-{req.plan_code[:3].upper()}-{uuid.uuid4().hex[:6].upper()}"
    provider = get_subscription_payment_provider()
    instructions = provider.get_payment_instructions(db, req.operator, int(plan["price_fcfa"]), ref_code)
    return {"plan": plan, "instructions": instructions}


@router.post("/manual-payment", status_code=201)
async def submit_manual_payment(
    req: ManualPaymentSubmit,
    current_user: dict = Depends(is_seller),
    db: Session = Depends(get_db),
):
    seller_id = str(current_user["id"])
    if req.plan_code not in ("essentiel", "pro"):
        raise HTTPException(status_code=400, detail="Formule invalide.")
    if req.operator not in ("mtn_momo", "orange_money"):
        raise HTTPException(status_code=400, detail="Opérateur invalide.")

    tx_ref = req.transaction_ref.strip()
    phone = req.sender_phone.strip()
    if len(tx_ref) < 4:
        raise HTTPException(status_code=400, detail="Identifiant de transaction invalide.")
    if len(phone) < 8:
        raise HTTPException(status_code=400, detail="Numéro de téléphone invalide.")

    plan = get_plan(db, req.plan_code)
    amount = int(plan["price_fcfa"])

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
                    (seller_id, plan_code, amount_fcfa, operator, transaction_ref, sender_phone, reference_code, screenshot_url, status)
                VALUES
                    (CAST(:sid AS uuid), :code, :amt, :op, :tx, :phone, :ref, :shot, 'pending')
                RETURNING id, status, created_at
            """),
            {
                "sid": seller_id,
                "code": req.plan_code,
                "amt": amount,
                "op": req.operator,
                "tx": tx_ref,
                "phone": phone,
                "ref": req.reference_code.strip(),
                "shot": req.screenshot_url,
            },
        ).mappings().first()

        db.execute(
            text("""
                INSERT INTO subscription_audit_logs (seller_id, request_id, action, plan_code, amount_fcfa, note)
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), 'payment_submitted', :code, :amt, :note)
            """),
            {"sid": seller_id, "rid": str(row["id"]), "code": req.plan_code, "amt": amount, "note": f"TX {tx_ref} ({req.operator})"},
        )
        db.commit()
        return {
            "id": str(row["id"]),
            "status": row["status"],
            "message": "Demande envoyée. En attente de vérification par l'administrateur.",
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Cet identifiant de transaction a déjà été utilisé.")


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

    settings_rows = db.execute(
        text("""
            SELECT key, value FROM platform_settings
            WHERE key IN ('mtn_momo_number','mtn_momo_name','orange_money_number','orange_money_name','launch_offer_enabled','launch_offer_slots')
        """)
    ).mappings().all()

    return {
        "requests": [{**dict(r), "id": str(r["id"]), "seller_id": str(r["seller_id"])} for r in reqs],
        "audit_logs": [{**dict(l), "id": str(l["id"]), "seller_id": str(l["seller_id"])} for l in logs],
        "settings": {r["key"]: r["value"] for r in settings_rows},
    }


@router.post("/admin/requests/{request_id}/decide")
async def admin_decide_request(
    request_id: str,
    body: AdminDecisionReq,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    admin_id = str(current_user["id"])
    req_row = db.execute(
        text("SELECT * FROM subscription_payment_requests WHERE id = CAST(:id AS uuid)"),
        {"id": request_id},
    ).mappings().first()

    if not req_row:
        raise HTTPException(status_code=404, detail="Demande introuvable.")
    if req_row["status"] != "pending":
        raise HTTPException(status_code=400, detail="Cette demande a déjà été traitée.")

    if body.approve:
        db.execute(
            text("""
                UPDATE subscription_payment_requests
                SET status = 'approved', reviewed_by = CAST(:aid AS uuid), reviewed_at = NOW()
                WHERE id = CAST(:id AS uuid)
            """),
            {"aid": admin_id, "id": request_id},
        )
        activate_plan(db, str(req_row["seller_id"]), req_row["plan_code"], days=30, is_launch_offer=False)
        db.execute(
            text("""
                INSERT INTO subscription_audit_logs (seller_id, request_id, admin_id, action, plan_code, amount_fcfa, note)
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), CAST(:aid AS uuid), 'payment_approved', :code, :amt, :note)
            """),
            {
                "sid": str(req_row["seller_id"]),
                "rid": request_id,
                "aid": admin_id,
                "code": req_row["plan_code"],
                "amt": req_row["amount_fcfa"],
                "note": f"Validé après vérification TX {req_row['transaction_ref']}",
            },
        )
        db.commit()
        return {"success": True, "status": "approved"}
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
                VALUES (CAST(:sid AS uuid), CAST(:rid AS uuid), CAST(:aid AS uuid), 'payment_rejected', :code, :amt, :note)
            """),
            {
                "sid": str(req_row["seller_id"]),
                "rid": request_id,
                "aid": admin_id,
                "code": req_row["plan_code"],
                "amt": req_row["amount_fcfa"],
                "note": reason,
            },
        )
        db.commit()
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
    pairs = {
        "mtn_momo_number": body.mtn_momo_number.strip(),
        "mtn_momo_name": body.mtn_momo_name.strip(),
        "orange_money_number": body.orange_money_number.strip(),
        "orange_money_name": body.orange_money_name.strip(),
        "launch_offer_enabled": "true" if body.launch_offer_enabled else "false",
        "launch_offer_slots": str(max(0, body.launch_offer_slots)),
    }
    for k, v in pairs.items():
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
