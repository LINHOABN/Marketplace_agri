# create_product_likes_table.py
# Migrates database schema to add the product_likes table.

from database import engine
from sqlalchemy import text

def migrate():
    create_table_query = """
    CREATE TABLE IF NOT EXISTS product_likes (
        id SERIAL PRIMARY KEY,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT unique_product_user_like UNIQUE (product_id, user_id)
    );
    """
    
    # We also want to make sure an index exists for faster lookup
    create_index_query = """
    CREATE INDEX IF NOT EXISTS idx_product_likes_product ON product_likes (product_id);
    CREATE INDEX IF NOT EXISTS idx_product_likes_user ON product_likes (user_id);
    """
    
    print("Connecting to database and running migration query...")
    with engine.begin() as conn:
        conn.execute(text(create_table_query))
        conn.execute(text(create_index_query))
    print("Migration completed successfully!")

if __name__ == "__main__":
    migrate()
