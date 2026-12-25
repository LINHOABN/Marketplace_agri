"""
Migration 007 (Phase 8 : Loi 2024/017 consentement, export/suppression & journal des erreurs).
Réversible via downgrade().
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

DDL_UP = [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_terms BOOLEAN DEFAULT FALSE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_accepted_at TIMESTAMP WITH TIME ZONE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN DEFAULT FALSE;",
    """
    CREATE TABLE IF NOT EXISTS error_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        method VARCHAR(16),
        path VARCHAR(512),
        status_code INTEGER DEFAULT 500,
        error_message TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    "CREATE INDEX IF NOT EXISTS idx_error_logs_created_at ON error_logs(created_at DESC);",
]

DDL_DOWN = [
    "DROP INDEX IF EXISTS idx_error_logs_created_at;",
    "DROP TABLE IF EXISTS error_logs;",
    "ALTER TABLE users DROP COLUMN IF EXISTS marketing_opt_in;",
    "ALTER TABLE users DROP COLUMN IF EXISTS consent_accepted_at;",
    "ALTER TABLE users DROP COLUMN IF EXISTS consent_terms;",
]


def upgrade():
    with engine.connect() as conn:
        for stmt in DDL_UP:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 007 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for stmt in DDL_DOWN:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 007 (downgrade) terminée.")


if __name__ == "__main__":
    upgrade()
