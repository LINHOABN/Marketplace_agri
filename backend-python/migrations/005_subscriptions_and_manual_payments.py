"""
Migration 005 (réversible) — Abonnements vendeurs, paiement manuel Mobile Money et journal d'audit.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

DDL_UP = [
    """
    CREATE TABLE IF NOT EXISTS subscription_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code VARCHAR(40) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        price_fcfa INTEGER NOT NULL DEFAULT 0,
        max_products INTEGER NOT NULL DEFAULT 10,
        max_photos INTEGER NOT NULL DEFAULT 3,
        features JSONB DEFAULT '{}'::jsonb,
        is_active BOOLEAN DEFAULT TRUE,
        updated_at TIMESTAMP DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS seller_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_code VARCHAR(40) NOT NULL DEFAULT 'decouverte',
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        started_at TIMESTAMP DEFAULT NOW(),
        expires_at TIMESTAMP,
        grace_ends_at TIMESTAMP,
        is_launch_offer BOOLEAN DEFAULT FALSE,
        reminder_sent_at TIMESTAMP,
        updated_at TIMESTAMP DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS subscription_payment_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_code VARCHAR(40) NOT NULL,
        amount_fcfa INTEGER NOT NULL,
        operator VARCHAR(30) NOT NULL,
        transaction_ref VARCHAR(120) UNIQUE NOT NULL,
        sender_phone VARCHAR(40) NOT NULL,
        reference_code VARCHAR(80) NOT NULL,
        screenshot_url TEXT,
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        rejection_reason TEXT,
        reviewed_by UUID,
        reviewed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS subscription_audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL,
        request_id UUID,
        admin_id UUID,
        action VARCHAR(60) NOT NULL,
        plan_code VARCHAR(40),
        amount_fcfa INTEGER DEFAULT 0,
        note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
    );
    """,
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT FALSE;",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS is_sponsored BOOLEAN DEFAULT FALSE;",
    "CREATE INDEX IF NOT EXISTS idx_products_hidden ON products(is_hidden);",
    "CREATE INDEX IF NOT EXISTS idx_sub_requests_status ON subscription_payment_requests(status, created_at DESC);",
]

DDL_DOWN = [
    "DROP INDEX IF EXISTS idx_sub_requests_status;",
    "DROP INDEX IF EXISTS idx_products_hidden;",
    "ALTER TABLE products DROP COLUMN IF EXISTS is_sponsored;",
    "ALTER TABLE products DROP COLUMN IF EXISTS is_hidden;",
    "DROP TABLE IF EXISTS subscription_audit_logs;",
    "DROP TABLE IF EXISTS subscription_payment_requests;",
    "DROP TABLE IF EXISTS seller_subscriptions;",
    "DROP TABLE IF EXISTS subscription_plans;",
]

DEFAULT_PLANS = [
    ("decouverte", "Découverte", 0, 10, 3, '{"stats": "none", "custom_shop": false, "sponsored": false}'),
    ("essentiel", "Essentiel", 3000, 50, 6, '{"stats": "simple", "custom_shop": true, "sponsored": false}'),
    ("pro", "Pro", 10000, 500, 10, '{"stats": "detailed", "custom_shop": true, "promotions": true, "sponsored": true}'),
]

DEFAULT_SETTINGS = [
    ("mtn_momo_number", "+237 670 00 00 00"),
    ("mtn_momo_name", "LinhoStyle Cameroun"),
    ("orange_money_number", "+237 690 00 00 00"),
    ("orange_money_name", "LinhoStyle Cameroun"),
    ("launch_offer_enabled", "true"),
    ("launch_offer_slots", "50"),
]


def upgrade():
    with engine.connect() as conn:
        for stmt in DDL_UP:
            conn.execute(text(stmt))
            conn.commit()
        for code, name, price, max_p, max_ph, feats in DEFAULT_PLANS:
            conn.execute(
                text("""
                    INSERT INTO subscription_plans (code, name, price_fcfa, max_products, max_photos, features)
                    VALUES (:code, :name, :price, :max_p, :max_ph, CAST(:feats AS jsonb))
                    ON CONFLICT (code) DO NOTHING
                """),
                {"code": code, "name": name, "price": price, "max_p": max_p, "max_ph": max_ph, "feats": feats},
            )
        for key, val in DEFAULT_SETTINGS:
            conn.execute(
                text("""
                    INSERT INTO platform_settings (key, value)
                    VALUES (:k, :v)
                    ON CONFLICT (key) DO NOTHING
                """),
                {"k": key, "v": val},
            )
        conn.commit()
    print("Migration 005 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for stmt in DDL_DOWN:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 005 (downgrade) terminée.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "downgrade":
        downgrade()
    else:
        upgrade()
