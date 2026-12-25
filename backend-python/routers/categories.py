from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
from dependencies import is_seller, is_admin

router = APIRouter(prefix="/categories", tags=["categories"])


class CategoryProposal(BaseModel):
    name: str
    parent_id: Optional[str] = None


class CategoryMerge(BaseModel):
    target_category_id: str


@router.get("/")
async def get_categories(include_subcategories: bool = True, db: Session = Depends(get_db)):
    rows = db.execute(
        text("""
            SELECT id, name, icon_url, parent_id, slug
            FROM categories
            WHERE COALESCE(status, 'approved') = 'approved'
            ORDER BY name ASC
        """)
    ).mappings().all()

    items = []
    by_id = {}
    for r in rows:
        d = {
            "id": str(r["id"]),
            "name": r["name"],
            "icon_url": r["icon_url"],
            "parent_id": str(r["parent_id"]) if r["parent_id"] else None,
            "slug": r["slug"],
            "subcategories": [],
        }
        items.append(d)
        by_id[d["id"]] = d

    if not include_subcategories:
        return [d for d in items if d["parent_id"] is None]

    roots = []
    for d in items:
        if d["parent_id"] and d["parent_id"] in by_id:
            by_id[d["parent_id"]]["subcategories"].append(d)
        else:
            roots.append(d)
    return roots


@router.post("/propose", status_code=201)
async def propose_category(
    req: CategoryProposal,
    current_user: dict = Depends(is_seller),
    db: Session = Depends(get_db),
):
    """Un vendeur propose une nouvelle catégorie ou sous-catégorie."""
    clean_name = req.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Nom de catégorie trop court.")

    existing = db.execute(
        text("SELECT id, status FROM categories WHERE LOWER(name) = LOWER(:name) LIMIT 1"),
        {"name": clean_name},
    ).mappings().first()
    if existing:
        raise HTTPException(status_code=400, detail="Cette catégorie existe déjà ou est déjà en attente.")

    parent_uuid = req.parent_id.strip() if req.parent_id and req.parent_id.strip() else None
    row = db.execute(
        text("""
            INSERT INTO categories (name, parent_id, status, proposed_by)
            VALUES (:name, CAST(:pid AS uuid), 'pending', CAST(:uid AS uuid))
            RETURNING id, name, parent_id, status
        """),
        {"name": clean_name, "pid": parent_uuid, "uid": current_user["id"]},
    ).mappings().first()
    db.commit()
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "parent_id": str(row["parent_id"]) if row["parent_id"] else None,
        "status": row["status"],
        "message": "Catégorie proposée. En attente de validation par l'administrateur.",
    }


@router.get("/proposals")
async def list_category_proposals(
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text("""
            SELECT c.id, c.name, c.parent_id, p.name AS parent_name, c.status, c.created_at,
                   u.full_name AS proposed_by_name
            FROM categories c
            LEFT JOIN categories p ON c.parent_id = p.id
            LEFT JOIN users u ON c.proposed_by = u.id
            WHERE c.status = 'pending'
            ORDER BY c.created_at DESC
        """)
    ).mappings().all()
    return [
        {
            **dict(r),
            "id": str(r["id"]),
            "parent_id": str(r["parent_id"]) if r["parent_id"] else None,
        }
        for r in rows
    ]


@router.post("/proposals/{category_id}/approve")
async def approve_category_proposal(
    category_id: str,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    res = db.execute(
        text("UPDATE categories SET status = 'approved' WHERE id = CAST(:id AS uuid) RETURNING id, name"),
        {"id": category_id},
    ).mappings().first()
    if not res:
        raise HTTPException(status_code=404, detail="Catégorie introuvable.")
    db.commit()
    return {"success": True, "id": str(res["id"]), "name": res["name"], "status": "approved"}


@router.post("/proposals/{category_id}/merge")
async def merge_category_proposal(
    category_id: str,
    req: CategoryMerge,
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    if category_id == req.target_category_id:
        raise HTTPException(status_code=400, detail="Impossible de fusionner une catégorie avec elle-même.")
    target = db.execute(
        text("SELECT id FROM categories WHERE id = CAST(:id AS uuid) AND COALESCE(status, 'approved') = 'approved'"),
        {"id": req.target_category_id},
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="Catégorie cible introuvable.")

    db.execute(
        text("UPDATE products SET category_id = CAST(:target AS uuid) WHERE category_id = CAST(:old AS uuid)"),
        {"target": req.target_category_id, "old": category_id},
    )
    res = db.execute(
        text("""
            UPDATE categories
            SET status = 'merged', merged_into_id = CAST(:target AS uuid)
            WHERE id = CAST(:old AS uuid)
            RETURNING id
        """),
        {"target": req.target_category_id, "old": category_id},
    ).first()
    if not res:
        db.rollback()
        raise HTTPException(status_code=404, detail="Proposition introuvable.")
    db.commit()
    return {"success": True, "merged_into_id": req.target_category_id}
