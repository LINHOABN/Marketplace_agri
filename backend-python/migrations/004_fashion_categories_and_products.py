"""
Migration 004 (réversible) — Catégories Mode (avec sous-catégories & propositions) et attributs produit Mode.
Aucune suppression de données existantes.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text
from database import engine

FASHION_CATEGORIES = {
    "Femme": ["Robes", "Hauts & Chemisiers", "Pantalons & Jupes", "Ensembles", "Lingerie"],
    "Homme": ["Chemises & Polos", "T-shirts", "Pantalons & Jeans", "Costumes & Vestes"],
    "Enfant": ["Fille", "Garçon", "Bébé"],
    "Chaussures": ["Baskets", "Talons", "Sandales", "Mocassins & Derbies"],
    "Sacs": ["Sacs à main", "Sacs à dos", "Pochettes", "Valises"],
    "Accessoires": ["Montres", "Bijoux", "Lunettes", "Ceintures & Chapeaux"],
    "Beauté": ["Parfums", "Maquillage", "Soins peau & cheveux", "Perruques & Mèches"],
    "Tissus et tenues traditionnelles": ["Ndop", "Toghu", "Kaba Ngondo", "Wax & Bazin", "Tenues de cérémonie"],
}

DDL_UP = [
    "ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES categories(id) ON DELETE SET NULL;",
    "ALTER TABLE categories ADD COLUMN IF NOT EXISTS slug VARCHAR(150);",
    "ALTER TABLE categories ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'approved';",
    "ALTER TABLE categories ADD COLUMN IF NOT EXISTS proposed_by UUID;",
    "ALTER TABLE categories ADD COLUMN IF NOT EXISTS merged_into_id UUID;",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS sizes TEXT[] DEFAULT '{}';",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS colors TEXT[] DEFAULT '{}';",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS condition VARCHAR(20) DEFAULT 'neuf';",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS city VARCHAR(120);",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS neighborhood VARCHAR(120);",
    "CREATE INDEX IF NOT EXISTS idx_products_condition ON products(condition);",
    "CREATE INDEX IF NOT EXISTS idx_products_city ON products(city);",
    "CREATE INDEX IF NOT EXISTS idx_categories_parent_status ON categories(parent_id, status);",
]

DDL_DOWN = [
    "DROP INDEX IF EXISTS idx_categories_parent_status;",
    "DROP INDEX IF EXISTS idx_products_city;",
    "DROP INDEX IF EXISTS idx_products_condition;",
    "ALTER TABLE products DROP COLUMN IF EXISTS neighborhood;",
    "ALTER TABLE products DROP COLUMN IF EXISTS city;",
    "ALTER TABLE products DROP COLUMN IF EXISTS condition;",
    "ALTER TABLE products DROP COLUMN IF EXISTS colors;",
    "ALTER TABLE products DROP COLUMN IF EXISTS sizes;",
    "ALTER TABLE categories DROP COLUMN IF EXISTS merged_into_id;",
    "ALTER TABLE categories DROP COLUMN IF EXISTS proposed_by;",
    "ALTER TABLE categories DROP COLUMN IF EXISTS status;",
    "ALTER TABLE categories DROP COLUMN IF EXISTS slug;",
    "ALTER TABLE categories DROP COLUMN IF EXISTS parent_id;",
]


def _slugify(name: str) -> str:
    import unicodedata, re
    s = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def upgrade():
    with engine.connect() as conn:
        for stmt in DDL_UP:
            conn.execute(text(stmt))
            conn.commit()

        # Seed fashion main categories & subcategories without deleting existing data
        for main_name, subs in FASHION_CATEGORIES.items():
            slug = _slugify(main_name)
            row = conn.execute(
                text("""
                    INSERT INTO categories (name, slug, status)
                    VALUES (:name, :slug, 'approved')
                    ON CONFLICT (name) DO UPDATE SET slug = EXCLUDED.slug, status = 'approved'
                    RETURNING id
                """),
                {"name": main_name, "slug": slug},
            ).mappings().first()
            parent_id = row["id"]
            for sub_name in subs:
                sub_slug = _slugify(f"{main_name}-{sub_name}")
                conn.execute(
                    text("""
                        INSERT INTO categories (name, slug, parent_id, status)
                        VALUES (:name, :slug, :pid, 'approved')
                        ON CONFLICT (name) DO UPDATE SET parent_id = EXCLUDED.parent_id, slug = EXCLUDED.slug, status = 'approved'
                    """),
                    {"name": sub_name, "slug": sub_slug, "pid": parent_id},
                )
            conn.commit()
    print("Migration 004 (upgrade) terminée.")


def downgrade():
    with engine.connect() as conn:
        for stmt in DDL_DOWN:
            conn.execute(text(stmt))
            conn.commit()
    print("Migration 004 (downgrade) terminée.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "downgrade":
        downgrade()
    else:
        upgrade()
