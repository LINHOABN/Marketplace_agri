"""
Migration 006 (Phase 6 : Commandes, livraison à la réception, code 4 chiffres & signalements).
Réversible via downgrade().
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

DDL_UP = [
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS negotiation_id UUID;",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_code VARCHAR(4);",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_on_delivery BOOLEAN DEFAULT TRUE;",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS inspect_before_pay BOOLEAN DEFAULT TRUE;",
    """
    CREATE TABLE IF NOT EXISTS reports (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_type VARCHAR(30) NOT NULL,
        target_id UUID NOT NULL,
        reason VARCHAR(100) NOT NULL,
        details TEXT,
        status VARCHAR(30) DEFAULT 'open',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    "CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);",
    "CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);",
]

DDL_DOWN = [
    "DROP INDEX IF EXISTS idx_reports_status;",
    "DROP INDEX IF EXISTS idx_reports_target;",
    "DROP TABLE IF EXISTS reports;",
    "ALTER TABLE orders DROP COLUMN IF EXISTS inspect_before_pay;",
    "ALTER TABLE orders DROP COLUMN IF EXISTS payment_on_delivery;",
    "ALTER TABLE orders DROP COLUMN IF EXISTS delivery_code;",
]


def upgrade():
    with engine.connect() as conn:
        for stmt in DDL_UP:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 006 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for stmt in DDL_DOWN:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 006 (downgrade) terminée.")


if __name__ == "__main__":
    upgrade()
