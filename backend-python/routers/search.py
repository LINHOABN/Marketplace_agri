# =============================================================================
# routers/search.py — Algorithme de Recherche
# =============================================================================

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
from utils.text_normalize import fold_accents
import math
from typing import Optional
from dependencies import get_optional_user
from utils.text_normalize import fold_accents

router = APIRouter(prefix="/search", tags=["search"])


def calculate_haversine(
    lat1: Optional[float],
    lng1: Optional[float],
    lat2: Optional[float],
    lng2: Optional[float],
) -> float:
    if lat1 is None or lng1 is None or lat2 is None or lng2 is None:
        return 0.0
    R = 6371.0  # Earth radius in km
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(R * c, 1)



@router.get("/categories")
async def get_categories(db: Session = Depends(get_db)):
    """Retourne toutes les catégories produits pour le formulaire de création."""
    result = db.execute(
        text("SELECT id, name, description FROM categories ORDER BY name")
    ).mappings().all()
    return [dict(r) for r in result]


@router.get("/suggest")
async def suggest(q: str = "", db: Session = Depends(get_db)):
    """Auto-complétion intelligente depuis le catalogue de recherche."""
    if not q or len(q) < 2:
        return []
    pattern = f"%{q.lower()}%"

    # 1) Tentative depuis le catalogue de recherche dédié (si alimenté)
    result = db.execute(
        text("""
        SELECT DISTINCT common_name as label, category as domain
        FROM search_catalog
        WHERE LOWER(common_name) LIKE :p
           OR EXISTS (
               SELECT 1 FROM unnest(search_keywords) kw WHERE LOWER(kw) LIKE :p
           )
           OR EXISTS (
               SELECT 1 FROM unnest(synonyms) syn WHERE LOWER(syn) LIKE :p
           )
        ORDER BY common_name
        LIMIT 8
    """),
        {"p": pattern},
    ).mappings().all()
    rows = [dict(r) for r in result]
    if rows:
        return rows

    # 2) Fallback : suggestions directement à partir des produits existants
    fallback = db.execute(
        text("""
        SELECT DISTINCT
            p.name AS label,
            COALESCE(c.name, 'Produit') AS domain
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        WHERE LOWER(p.name) LIKE :p
           OR LOWER(COALESCE(p.description, '')) LIKE :p
        ORDER BY p.name
        LIMIT 8
    """),
        {"p": pattern},
    ).mappings().all()
    return [dict(r) for r in fallback]


def _map_product_row(
    row: dict,
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
) -> dict:
    """Format unifié pour ProductCard / SearchResultsPage."""
    item = dict(row)
    item["id"] = str(item["id"])
    item["item_type"] = "product"
    item["image"] = item.get("image_url") or item.get("image") or ""
    item["sellerName"] = (
        item.get("sellerName")
        or item.get("seller_name")
        or item.get("shop_name")
        or "Vendeur"
    )
    if item.get("seller_id"):
        item["seller_id"] = str(item["seller_id"])
    if item.get("shop_id"):
        item["shop_id"] = str(item["shop_id"])

    # Calculate real geolocation distance if coordinates are available
    p_lat = item.get("latitude")
    p_lng = item.get("longitude")
    if (
        user_lat is not None
        and user_lng is not None
        and p_lat is not None
        and p_lng is not None
    ):
        item["distanceKm"] = calculate_haversine(
            user_lat, user_lng, float(p_lat), float(p_lng)
        )
    else:
        item["distanceKm"] = item.get("distanceKm") or 0.0

    item["likes"] = item.get("likes") or 0
    item["isLiked"] = item.get("is_liked") or False
    item["isNew"] = item.get("isNew") or False
    return item



@router.get("/")
async def search_all(
    q: str = "",
    category: str = "",
    region: str = "",
    city: str = "",
    size: str = "",
    condition: str = "",
    min_price: Optional[str] = Query(None),
    max_price: Optional[str] = Query(None),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    sort: str = "recent",
    current_user: Optional[dict] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Recherche mode tolérante aux accents et petites fautes, avec filtres catégorie/taille/prix/ville/état."""

    params: dict = {}
    user_id = current_user["id"] if current_user else None
    params["user_id"] = user_id
    conditions = ["COALESCE(p.is_hidden, FALSE) = FALSE"]

    if q:
        norm_q = fold_accents(q.strip().lower())
        tokens = [t for t in norm_q.split() if len(t) >= 2]
        # Tolérance aux accents via translate() + tolérance aux petites fautes via préfixes/sous-chaînes de 3+ chars
        accent_from = "àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ"
        accent_to = "aaaeeeeiioouuucaaaeeeeiioouuuc"
        params["accent_from"] = accent_from
        params["accent_to"] = accent_to

        token_clauses = []
        for idx, tok in enumerate(tokens[:4]):
            key = f"tok_{idx}"
            params[key] = f"%{tok}%"
            sub_clauses = [
                f"LOWER(translate(COALESCE(p.name,''), :accent_from, :accent_to)) LIKE :{key}",
                f"LOWER(translate(COALESCE(p.description,''), :accent_from, :accent_to)) LIKE :{key}",
                f"LOWER(translate(COALESCE(c.name,''), :accent_from, :accent_to)) LIKE :{key}",
                f"LOWER(translate(COALESCE(s.name,''), :accent_from, :accent_to)) LIKE :{key}",
            ]
            # Tolérance aux petites fautes (ex: 'chemise' vs 'chemis' ou 'baskete' -> préfixe 4 chars)
            if len(tok) >= 5:
                pkey = f"ptok_{idx}"
                params[pkey] = f"%{tok[:4]}%"
                sub_clauses.append(f"LOWER(translate(COALESCE(p.name,''), :accent_from, :accent_to)) LIKE :{pkey}")
            token_clauses.append(f"({' OR '.join(sub_clauses)})")

        if token_clauses:
            conditions.append(f"({' AND '.join(token_clauses)})")
        else:
            conditions.append("LOWER(translate(COALESCE(p.name,''), :accent_from, :accent_to)) LIKE :q_raw")
            params["q_raw"] = f"%{norm_q}%"

    if category:
        conditions.append("(LOWER(COALESCE(c.name, '')) LIKE LOWER(:cat) OR LOWER(COALESCE(cp.name, '')) LIKE LOWER(:cat))")
        params["cat"] = f"%{category}%"

    city_filter = (city or region).strip()
    if city_filter:
        conditions.append(
            "(LOWER(COALESCE(p.city, '')) LIKE :city OR LOWER(COALESCE(u.location, '')) LIKE :city OR LOWER(COALESCE(p.location, '')) LIKE :city)"
        )
        params["city"] = f"%{city_filter.lower()}%"

    if size and size.strip():
        conditions.append("EXISTS (SELECT 1 FROM unnest(COALESCE(p.sizes, '{}')) sz WHERE LOWER(sz) = LOWER(:size))")
        params["size"] = size.strip()

    if condition and condition.strip().lower() in ("neuf", "friperie"):
        conditions.append("LOWER(COALESCE(p.condition, 'neuf')) = :condition")
        params["condition"] = condition.strip().lower()

    # Safe float parsing to handle empty query string values cleanly
    min_val = None
    if min_price and min_price.strip():
        try:
            min_val = float(min_price)
        except ValueError:
            pass

    max_val = None
    if max_price and max_price.strip():
        try:
            max_val = float(max_price)
        except ValueError:
            pass

    if min_val is not None and min_val > 0:
        conditions.append("p.price >= :min_price")
        params["min_price"] = min_val

    if max_val is not None and max_val > 0:
        conditions.append("p.price <= :max_price")
        params["max_price"] = max_val

    if sort == "price_asc":
        order_clause = "ORDER BY p.price ASC"
    elif sort == "price_desc":
        order_clause = "ORDER BY p.price DESC"
    elif sort == "popular":
        order_clause = """ORDER BY (
            SELECT COUNT(*) FROM product_reviews rv WHERE rv.product_id = p.id
        ) DESC, (
            SELECT AVG(rv.rating) FROM product_reviews rv WHERE rv.product_id = p.id
        ) DESC NULLS LAST, p.created_at DESC"""
    else:
        order_clause = "ORDER BY p.created_at DESC"

    query = text(f"""
        SELECT p.id, p.name, p.price, p.unit, p.image_url, p.image_url as image,
               p.quantity_available, p.shop_id, p.latitude, p.longitude,
               COALESCE(p.sizes, '{{}}') AS sizes, COALESCE(p.colors, '{{}}') AS colors,
               COALESCE(p.condition, 'neuf') AS condition, COALESCE(p.city, p.location) AS city, p.neighborhood,
               c.name as category_name, s.name as shop_name,
               u.id as seller_id, u.full_name as sellerName,
               'product' as item_type,
               COALESCE((SELECT COUNT(*)::int FROM product_likes WHERE product_id = p.id), 0) AS likes,
               COALESCE((SELECT EXISTS(SELECT 1 FROM product_likes WHERE product_id = p.id AND user_id = CAST(:user_id AS uuid))), false) AS is_liked
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        LEFT JOIN categories cp ON c.parent_id = cp.id
        LEFT JOIN shops s ON p.shop_id = s.id
        LEFT JOIN users u ON s.seller_id = u.id
        WHERE {" AND ".join(conditions)}
        {order_clause}
        LIMIT 40
    """)

    result = db.execute(query, params).mappings().all()
    products = [_map_product_row(dict(r), lat, lng) for r in result]
    
    # Si aucun produit n'est trouvé et qu'on a une recherche textuelle, on cherche des boutiques
    shops = []
    if not products and q:
        shop_query = text("""
            SELECT s.id, s.name, s.description, s.logo_url, s.specialties,
                   u.full_name as seller_name, u.location as city, 'shop' as item_type
            FROM shops s
            JOIN users u ON s.seller_id = u.id
            WHERE LOWER(s.name) LIKE LOWER(:q)
               OR LOWER(COALESCE(s.description, '')) LIKE LOWER(:q)
               OR LOWER(COALESCE(s.specialties, '')) LIKE LOWER(:q)
            LIMIT 10
        """)
        shop_res = db.execute(shop_query, {"q": f"%{q}%"}).mappings().all()
        shops = [dict(r) for r in shop_res]
        for s in shops:
            s["id"] = str(s["id"])
            
    return {
        "products": products,
        "shops": shops,
        "query": q,
        "category": category
    }

@router.get("/shops")
async def search_shops(q: str = "", db: Session = Depends(get_db)):
    """Endpoint dédié à la recherche de boutiques spécialisées."""
    if not q: return []
    query = text("""
        SELECT s.id, s.name, s.description, s.logo_url, s.specialties,
               u.full_name as seller_name, u.location as city, 'shop' as item_type
        FROM shops s
        JOIN users u ON s.seller_id = u.id
        WHERE LOWER(s.name) LIKE LOWER(:q)
           OR LOWER(COALESCE(s.description, '')) LIKE LOWER(:q)
           OR LOWER(COALESCE(s.specialties, '')) LIKE LOWER(:q)
        LIMIT 20
    """)
    result = db.execute(query, {"q": f"%{q}%"}).mappings().all()
    rows = [dict(r) for r in result]
    for r in rows: r["id"] = str(r["id"])
    return rows
