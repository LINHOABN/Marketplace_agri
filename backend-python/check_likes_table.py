from database import engine
from sqlalchemy import text

with engine.connect() as conn:
    result = conn.execute(text(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name='product_likes')"
    )).scalar()
    print("product_likes table exists:", result)
    
    if result:
        cols = conn.execute(text(
            "SELECT column_name, data_type FROM information_schema.columns WHERE table_name='product_likes'"
        )).all()
        print("Columns:", cols)
