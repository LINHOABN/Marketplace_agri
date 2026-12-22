"""
Migration 003 (réversible) — Index de performance pour recherche, filtres, pagination et messagerie.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

INDEXES = [
    ("idx_products_created_at", "CREATE INDEX IF NOT EXISTS idx_products_created_at ON products(created_at DESC);"),
    ("idx_products_category_id", "CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);"),
    ("idx_products_price", "CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);"),
    ("idx_products_shop_id", "CREATE INDEX IF NOT EXISTS idx_products_shop_id ON products(shop_id);"),
    ("idx_products_qty", "CREATE INDEX IF NOT EXISTS idx_products_qty ON products(quantity_available);"),
    ("idx_orders_buyer_id", "CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON orders(buyer_id, created_at DESC);"),
    ("idx_orders_shop_id", "CREATE INDEX IF NOT EXISTS idx_orders_shop_id ON orders(shop_id, created_at DESC);"),
    ("idx_orders_deliverer_id", "CREATE INDEX IF NOT EXISTS idx_orders_deliverer_id ON orders(deliverer_id, status);"),
    ("idx_messages_conv_created", "CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at DESC);"),
    ("idx_messages_unread", "CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(conversation_id, sender_id, is_read);"),
    ("idx_conversations_users", "CREATE INDEX IF NOT EXISTS idx_conversations_users ON conversations(user1_id, user2_id);"),
    ("idx_product_reviews_product_id", "CREATE INDEX IF NOT EXISTS idx_product_reviews_product_id ON product_reviews(product_id);"),
    ("idx_product_likes_product_id", "CREATE INDEX IF NOT EXISTS idx_product_likes_product_id ON product_likes(product_id, user_id);"),
]


def upgrade():
    with engine.connect() as conn:
        for name, stmt in INDEXES:
            conn.execute(text(stmt))
            conn.commit()
            print(f"OK index: {name}")
    print("Migration 003 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for name, _ in INDEXES:
            conn.execute(text(f"DROP INDEX IF EXISTS {name};"))
            conn.commit()
            print(f"DROPPED index: {name}")
    print("Migration 003 (downgrade) terminée.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "downgrade":
        downgrade()
    else:
        upgrade()
