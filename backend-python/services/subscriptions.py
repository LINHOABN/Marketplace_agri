"""
Logique métier des abonnements vendeurs :
- Limites (produits actifs, photos par produit) contrôlées côté serveur
- Offre de lancement (Essentiel gratuit 3 mois pour les premiers vendeurs)
- Expiration : rappel 7j avant, 7j de grâce, puis masquage des produits en trop (jamais supprimés)
"""
from datetime import datetime, timedelta
from typing import Dict, Any
from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text


def get_plan(db: Session, plan_code: str) -> dict:
    row = db.execute(
        text("SELECT code, name, price_fcfa, max_products, max_photos, features FROM subscription_plans WHERE code = :code"),
        {"code": plan_code},
    ).mappings().first()
    if not row:
        row = db.execute(
            text("SELECT code, name, price_fcfa, max_products, max_photos, features FROM subscription_plans WHERE code = 'decouverte'")
        ).mappings().first()
    return dict(row) if row else {"code": "decouverte", "name": "Découverte", "price_fcfa": 0, "max_products": 10, "max_photos": 3, "features": {}}


def hide_excess_products(db: Session, seller_id: str, max_products: int):
    """Masque (sans jamais supprimer) les produits les plus anciens au-delà de la limite."""
    db.execute(
        text("""
            WITH ranked AS (
                SELECT p.id,
                       ROW_NUMBER() OVER (ORDER BY p.created_at DESC) AS rn
                FROM products p
                JOIN shops s ON p.shop_id = s.id
                WHERE s.seller_id = CAST(:sid AS uuid)
            )
            UPDATE products p
            SET is_hidden = (r.rn > :max_p)
            FROM ranked r
            WHERE p.id = r.id
        """),
        {"sid": str(seller_id), "max_p": max_products},
    )


def check_and_sync_seller_subscription(db: Session, seller_id: str) -> Dict[str, Any]:
    """Vérifie l'expiration, applique la grâce de 7j, et masque les produits en trop après grâce."""
    sub = db.execute(
        text("SELECT * FROM seller_subscriptions WHERE seller_id = CAST(:sid AS uuid)"),
        {"sid": str(seller_id)},
    ).mappings().first()

    now = datetime.utcnow()
    if not sub:
        plan = get_plan(db, "decouverte")
        return {
            "plan_code": "decouverte",
            "plan_name": plan["name"],
            "status": "active",
            "max_products": plan["max_products"],
            "max_photos": plan["max_photos"],
            "features": plan.get("features") or {},
            "expires_at": None,
            "grace_ends_at": None,
            "reminder_7d": False,
            "is_launch_offer": False,
        }

    sub_d = dict(sub)
    plan_code = sub_d["plan_code"]
    status = sub_d["status"]
    expires_at = sub_d.get("expires_at")
    grace_ends_at = sub_d.get("grace_ends_at")
    reminder_7d = False

    if plan_code != "decouverte" and expires_at:
        if now > expires_at:
            if not grace_ends_at:
                grace_ends_at = expires_at + timedelta(days=7)
            if now <= grace_ends_at:
                if status != "grace":
                    db.execute(
                        text("UPDATE seller_subscriptions SET status = 'grace', grace_ends_at = :g, updated_at = NOW() WHERE seller_id = CAST(:sid AS uuid)"),
                        {"g": grace_ends_at, "sid": str(seller_id)},
                    )
                    db.commit()
                status = "grace"
            else:
                # Grâce expirée -> repasser sur Découverte et masquer produits en trop
                free_plan = get_plan(db, "decouverte")
                db.execute(
                    text("UPDATE seller_subscriptions SET plan_code = 'decouverte', status = 'expired', updated_at = NOW() WHERE seller_id = CAST(:sid AS uuid)"),
                    {"sid": str(seller_id)},
                )
                hide_excess_products(db, str(seller_id), free_plan["max_products"])
                db.commit()
                plan_code = "decouverte"
                status = "expired"
        elif (expires_at - now) <= timedelta(days=7):
            reminder_7d = True
            if not sub_d.get("reminder_sent_at"):
                db.execute(
                    text("UPDATE seller_subscriptions SET reminder_sent_at = NOW() WHERE seller_id = CAST(:sid AS uuid)"),
                    {"sid": str(seller_id)},
                )
                db.commit()

    plan = get_plan(db, plan_code)
    return {
        "plan_code": plan_code,
        "plan_name": plan["name"],
        "status": status,
        "max_products": plan["max_products"],
        "max_photos": plan["max_photos"],
        "features": plan.get("features") or {},
        "expires_at": expires_at.isoformat() if expires_at else None,
        "grace_ends_at": grace_ends_at.isoformat() if grace_ends_at else None,
        "reminder_7d": reminder_7d,
        "is_launch_offer": bool(sub_d.get("is_launch_offer")),
    }


def enforce_product_limits(db: Session, seller_id: str, media_count: int, is_new_product: bool):
    ent = check_and_sync_seller_subscription(db, seller_id)
    if media_count > ent["max_photos"]:
        raise HTTPException(
            status_code=403,
            detail=f"Votre formule {ent['plan_name']} autorise au maximum {ent['max_photos']} photos par produit.",
        )
    if is_new_product:
        active_count = db.execute(
            text("""
                SELECT COUNT(*) FROM products p
                JOIN shops s ON p.shop_id = s.id
                WHERE s.seller_id = CAST(:sid AS uuid) AND COALESCE(p.is_hidden, FALSE) = FALSE
            """),
            {"sid": str(seller_id)},
        ).scalar() or 0
        if active_count >= ent["max_products"]:
            raise HTTPException(
                status_code=403,
                detail=f"Limite de {ent['max_products']} produits actifs atteinte pour la formule {ent['plan_name']}. Passez à une formule supérieure.",
            )


def activate_plan(db: Session, seller_id: str, plan_code: str, days: int = 30, is_launch_offer: bool = False):
    now = datetime.utcnow()
    expires_at = now + timedelta(days=days)
    grace_ends_at = expires_at + timedelta(days=7)
    db.execute(
        text("""
            INSERT INTO seller_subscriptions (seller_id, plan_code, status, started_at, expires_at, grace_ends_at, is_launch_offer, reminder_sent_at, updated_at)
            VALUES (CAST(:sid AS uuid), :code, 'active', :now, :exp, :grace, :launch, NULL, NOW())
            ON CONFLICT (seller_id) DO UPDATE SET
                plan_code = EXCLUDED.plan_code,
                status = 'active',
                started_at = EXCLUDED.started_at,
                expires_at = EXCLUDED.expires_at,
                grace_ends_at = EXCLUDED.grace_ends_at,
                is_launch_offer = EXCLUDED.is_launch_offer,
                reminder_sent_at = NULL,
                updated_at = NOW()
        """),
        {"sid": str(seller_id), "code": plan_code, "now": now, "exp": expires_at, "grace": grace_ends_at, "launch": is_launch_offer},
    )
    plan = get_plan(db, plan_code)
    # Réafficher les produits qui rentrent dans la nouvelle limite
    hide_excess_products(db, str(seller_id), plan["max_products"])


def grant_launch_offer_if_eligible(db: Session, seller_id: str) -> bool:
    """Accorde Essentiel gratuit 3 mois aux premiers vendeurs si l'offre est active."""
    enabled = db.execute(text("SELECT value FROM platform_settings WHERE key = 'launch_offer_enabled'")).scalar()
    if str(enabled).lower() != "true":
        return False
    max_slots = int(db.execute(text("SELECT value FROM platform_settings WHERE key = 'launch_offer_slots'")).scalar() or "50")
    used_slots = db.execute(text("SELECT COUNT(*) FROM seller_subscriptions WHERE is_launch_offer = TRUE")).scalar() or 0
    if used_slots >= max_slots:
        return False
    already = db.execute(text("SELECT 1 FROM seller_subscriptions WHERE seller_id = CAST(:sid AS uuid)"), {"sid": str(seller_id)}).first()
    if already:
        return False

    activate_plan(db, str(seller_id), "essentiel", days=90, is_launch_offer=True)
    db.execute(
        text("""
            INSERT INTO subscription_audit_logs (seller_id, action, plan_code, amount_fcfa, note)
            VALUES (CAST(:sid AS uuid), 'launch_offer_granted', 'essentiel', 0, 'Offre de lancement : Essentiel gratuit 3 mois')
        """),
        {"sid": str(seller_id)},
    )
    return True
