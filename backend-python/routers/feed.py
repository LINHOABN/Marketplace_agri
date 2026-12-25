from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
from typing import Optional
from routers.search import calculate_haversine
from dependencies import get_optional_user

router = APIRouter(prefix="/feed", tags=["feed"])

@router.get("")
async def get_feed(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    current_user: Optional[dict] = Depends(get_optional_user),
    db: Session = Depends(get_db)
):
    """
    Flux principal paginé (20 produits par page). Les stories ne sont chargées qu'à la page 1.
    """
    try:
        offset = (page - 1) * limit
        user_id = current_user["id"] if current_user else None

        products_query = text("""
            WITH rev_stats AS (
                SELECT product_id, COUNT(*)::int AS review_count, AVG(rating)::float AS avg_rating
                FROM product_reviews
                GROUP BY product_id
            ),
            like_stats AS (
                SELECT product_id, COUNT(*)::int AS likes
                FROM product_likes
                GROUP BY product_id
            )
            SELECT
                p.id,
                p.name,
                p.price,
                p.image_url         AS image,
                p.created_at,
                p.shop_id,
                p.quantity_available,
                p.location,
                p.latitude,
                p.longitude,
                s.name              AS shop_name,
                u.full_name         AS sellerName,
                u.id                AS seller_id,
                u.avatar_url        AS vendor_avatar,
                c.name              AS category_name,
                c.id                AS category_id,
                COALESCE(rv.review_count, 0) AS review_count,
                COALESCE(rv.avg_rating, 0)   AS avg_rating,
                'product'           AS item_type,
                COALESCE(lk.likes, 0) AS likes,
                CASE WHEN ul.user_id IS NOT NULL THEN true ELSE false END AS is_liked
            FROM products p
            JOIN shops s ON p.shop_id = s.id
            JOIN users u ON s.seller_id = u.id
            LEFT JOIN categories c ON p.category_id = c.id
            LEFT JOIN rev_stats rv ON rv.product_id = p.id
            LEFT JOIN like_stats lk ON lk.product_id = p.id
            LEFT JOIN product_likes ul ON ul.product_id = p.id AND ul.user_id = CAST(:user_id AS uuid)
            WHERE p.quantity_available > 0
              AND COALESCE(p.is_hidden, FALSE) = FALSE
            ORDER BY COALESCE(p.is_sponsored, FALSE) DESC, p.created_at DESC
            LIMIT :limit OFFSET :offset
        """)
        products_result = db.execute(products_query, {"limit": limit, "offset": offset, "user_id": user_id}).mappings().all()

        posts_result = []
        if page == 1:
            posts_query = text("""
                SELECT
                    p.id,
                    p.content,
                    p.media_url,
                    p.created_at,
                    p.user_id,
                    p.type,
                    COALESCE(p.category, 'Général') AS category,
                    u.full_name  AS author_name,
                    u.avatar_url AS author_avatar,
                    'post'       AS item_type
                FROM posts p
                JOIN users u ON p.user_id = u.id
                WHERE (p.type = 'permanent') OR (p.type = 'story' AND p.expires_at > NOW())
                ORDER BY p.created_at DESC
                LIMIT 20
            """)
            posts_result = db.execute(posts_query).mappings().all()

        final_list = []
        for row in list(products_result) + list(posts_result):
            item = dict(row)
            item["id"] = str(item["id"])
            if item.get("seller_id"):  item["seller_id"] = str(item["seller_id"])
            if item.get("shop_id"):    item["shop_id"]   = str(item["shop_id"])
            if item.get("user_id"):    item["user_id"]   = str(item["user_id"])
            if item.get("category_id"): item["category_id"] = str(item["category_id"])
            
            if item.get("item_type") == "product":
                p_lat = item.get("latitude")
                p_lng = item.get("longitude")
                if lat is not None and lng is not None and p_lat is not None and p_lng is not None:
                    item["distanceKm"] = calculate_haversine(lat, lng, float(p_lat), float(p_lng))
                else:
                    item["distanceKm"] = 0.0
                item["isLiked"] = item.get("is_liked") or False
                item["likes"] = item.get("likes") or 0
                    
            final_list.append(item)

        final_list.sort(key=lambda x: x["created_at"], reverse=True)
        return {
            "items": final_list,
            "page": page,
            "limit": limit,
            "has_more": len(products_result) == limit,
        }

    except Exception as e:
        print(f"Feed error: {e}")
        raise HTTPException(status_code=500, detail="Impossible de charger le flux")


@router.get("/popular")
async def get_popular_products(
    limit: int = Query(20, ge=1, le=100),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    current_user: Optional[dict] = Depends(get_optional_user),
    db: Session = Depends(get_db)
):
    """
    Produits populaires : classés par nombre de reviews desc, puis note moyenne desc.
    Uniquement des données réelles de la base.
    """
    try:
        user_id = current_user["id"] if current_user else None
        query = text("""
            SELECT
                p.id,
                p.name,
                p.price,
                p.image_url         AS image,
                p.created_at,
                p.shop_id,
                p.latitude,
                p.longitude,
                s.name              AS shop_name,
                u.full_name         AS sellerName,
                u.id                AS seller_id,
                (
                    SELECT role FROM user_roles 
                    WHERE user_id = u.id 
                    ORDER BY (CASE WHEN role = 'seller' THEN 1 WHEN role = 'deliverer' THEN 2 ELSE 3 END) 
                    LIMIT 1
                )                   AS seller_role,
                c.name              AS category_name,
                COALESCE((
                    SELECT COUNT(*)::int
                    FROM product_reviews rv WHERE rv.product_id = p.id
                ), 0) AS review_count,
                COALESCE((
                    SELECT AVG(rv.rating)::float
                    FROM product_reviews rv WHERE rv.product_id = p.id
                ), 0) AS avg_rating,
                'product' AS item_type,
                COALESCE((
                    SELECT COUNT(*)::int
                    FROM product_likes
                    WHERE product_id = p.id
                ), 0) AS likes,
                COALESCE((
                    SELECT EXISTS(
                        SELECT 1 FROM product_likes
                        WHERE product_id = p.id AND user_id = CAST(:user_id AS uuid)
                    )
                ), false) AS is_liked
            FROM products p
            JOIN shops s ON p.shop_id = s.id
            JOIN users u ON s.seller_id = u.id
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.quantity_available > 0
            ORDER BY review_count DESC, avg_rating DESC, p.created_at DESC
            LIMIT :limit
        """)
        rows = db.execute(query, {"limit": limit, "user_id": user_id}).mappings().all()
        result = []
        for row in rows:
            item = dict(row)
            item["id"] = str(item["id"])
            if item.get("seller_id"): item["seller_id"] = str(item["seller_id"])
            if item.get("shop_id"):   item["shop_id"]   = str(item["shop_id"])
            
            p_lat = item.get("latitude")
            p_lng = item.get("longitude")
            if lat is not None and lng is not None and p_lat is not None and p_lng is not None:
                item["distanceKm"] = calculate_haversine(lat, lng, float(p_lat), float(p_lng))
            else:
                item["distanceKm"] = 0.0
                
            item["isLiked"] = item.get("is_liked") or False
            item["likes"] = item.get("likes") or 0
            result.append(item)
        return {"items": result}
    except Exception as e:
        print(f"Popular error: {e}")
        raise HTTPException(status_code=500, detail="Erreur lors du chargement des produits populaires")


@router.get("/new")
async def get_new_products(
    limit: int = Query(20, ge=1, le=100),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    current_user: Optional[dict] = Depends(get_optional_user),
    db: Session = Depends(get_db)
):
    """
    Nouveautés : les produits publiés le plus récemment.
    """
    try:
        user_id = current_user["id"] if current_user else None
        query = text("""
            SELECT
                p.id,
                p.name,
                p.price,
                p.image_url         AS image,
                p.created_at,
                p.shop_id,
                p.latitude,
                p.longitude,
                s.name              AS shop_name,
                u.full_name         AS sellerName,
                u.id                AS seller_id,
                (
                    SELECT role FROM user_roles 
                    WHERE user_id = u.id 
                    ORDER BY (CASE WHEN role = 'seller' THEN 1 WHEN role = 'deliverer' THEN 2 ELSE 3 END) 
                    LIMIT 1
                )                   AS seller_role,
                c.name              AS category_name,
                'product' AS item_type,
                COALESCE((
                    SELECT COUNT(*)::int
                    FROM product_likes
                    WHERE product_id = p.id
                ), 0) AS likes,
                COALESCE((
                    SELECT EXISTS(
                        SELECT 1 FROM product_likes
                        WHERE product_id = p.id AND user_id = CAST(:user_id AS uuid)
                    )
                ), false) AS is_liked
            FROM products p
            JOIN shops s ON p.shop_id = s.id
            JOIN users u ON s.seller_id = u.id
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.quantity_available > 0
              AND COALESCE(p.is_hidden, FALSE) = FALSE
            ORDER BY COALESCE(p.is_sponsored, FALSE) DESC, p.created_at DESC
            LIMIT :limit
        """)
        rows = db.execute(query, {"limit": limit, "user_id": user_id}).mappings().all()
        result = []
        for row in rows:
            item = dict(row)
            item["id"] = str(item["id"])
            if item.get("seller_id"): item["seller_id"] = str(item["seller_id"])
            if item.get("shop_id"):   item["shop_id"]   = str(item["shop_id"])
            
            p_lat = item.get("latitude")
            p_lng = item.get("longitude")
            if lat is not None and lng is not None and p_lat is not None and p_lng is not None:
                item["distanceKm"] = calculate_haversine(lat, lng, float(p_lat), float(p_lng))
            else:
                item["distanceKm"] = 0.0
                
            item["isLiked"] = item.get("is_liked") or False
            item["likes"] = item.get("likes") or 0
            result.append(item)
        return {"items": result}
    except Exception as e:
        print(f"New products error: {e}")
        raise HTTPException(status_code=500, detail="Erreur lors du chargement des nouveautés")


@router.get("/stats")
async def get_feed_stats(db: Session = Depends(get_db)):
    """
    Statistiques réelles du marketplace pour les bannières dynamiques.
    """
    try:
        stats = db.execute(text("""
            SELECT
                (SELECT COUNT(*) FROM products WHERE quantity_available > 0) AS total_products,
                (SELECT COUNT(*) FROM shops) AS total_shops,
                (SELECT COUNT(*) FROM users WHERE is_active = true) AS total_users,
                (SELECT COUNT(*) FROM products WHERE created_at >= NOW() - INTERVAL '24 hours') AS new_today,
                (SELECT COUNT(*) FROM products WHERE created_at >= NOW() - INTERVAL '7 days') AS new_this_week
        """)).mappings().first()

        top_cats = db.execute(text("""
            SELECT c.name, COUNT(p.id) AS product_count
            FROM categories c
            JOIN products p ON p.category_id = c.id
            WHERE p.quantity_available > 0
            GROUP BY c.name
            ORDER BY product_count DESC
            LIMIT 5
        """)).mappings().all()

        return {
            "total_products":  stats["total_products"]  if stats else 0,
            "total_shops":     stats["total_shops"]     if stats else 0,
            "total_users":     stats["total_users"]     if stats else 0,
            "new_today":       stats["new_today"]       if stats else 0,
            "new_this_week":   stats["new_this_week"]   if stats else 0,
            "top_categories": [dict(r) for r in top_cats]
        }
    except Exception as e:
        print(f"Stats error: {e}")
        return {"total_products": 0, "total_shops": 0, "total_users": 0, "new_today": 0, "new_this_week": 0, "top_categories": []}
