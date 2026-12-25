"""
Migration 008 : Paiement Mobile Money manuel unifié (abonnements + recharges de solde)
et configuration USSD centralisée. Réversible via downgrade().
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

DDL_UP = [
    "ALTER TABLE subscription_payment_requests ADD COLUMN IF NOT EXISTS request_type VARCHAR(30) NOT NULL DEFAULT 'subscription';",
    "ALTER TABLE subscription_payment_requests ADD COLUMN IF NOT EXISTS received_amount_fcfa INTEGER;",
    "ALTER TABLE subscription_payment_requests ALTER COLUMN plan_code DROP NOT NULL;",
    "CREATE INDEX IF NOT EXISTS idx_sub_requests_type_status ON subscription_payment_requests(request_type, status, created_at DESC);",
]

DEFAULT_MOMO_CONFIG = [
    ("ADMIN_NOM", "[MON NOM]"),
    ("ADMIN_MTN", "[MON NUMÉRO MTN]"),
    ("ADMIN_ORANGE", "[MON NUMÉRO ORANGE]"),
    ("USSD_MTN_FORMAT", "tel:*126*9*{ADMIN_MTN}*{MONTANT}%23"),
    ("USSD_ORANGE_FORMAT", "tel:%23150*1*1*{ADMIN_ORANGE}*{MONTANT}%23"),
]

DDL_DOWN = [
    "DROP INDEX IF EXISTS idx_sub_requests_type_status;",
    "ALTER TABLE subscription_payment_requests DROP COLUMN IF EXISTS received_amount_fcfa;",
    "ALTER TABLE subscription_payment_requests DROP COLUMN IF EXISTS request_type;",
]


def upgrade():
    with engine.connect() as conn:
        for stmt in DDL_UP:
            conn.execute(text(stmt))
            conn.commit()
        for k, v in DEFAULT_MOMO_CONFIG:
            conn.execute(
                text("INSERT INTO platform_settings (key, value) VALUES (:k, :v) ON CONFLICT (key) DO NOTHING"),
                {"k": k, "v": v},
            )
            conn.commit()
    print("Migration 008 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for stmt in DDL_DOWN:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 008 (downgrade) terminée.")


if __name__ == "__main__":
    upgrade()
