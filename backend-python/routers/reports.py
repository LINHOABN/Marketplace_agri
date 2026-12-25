from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
from dependencies import get_current_user, is_admin

router = APIRouter(prefix="/reports", tags=["reports"])


class ReportCreate(BaseModel):
    target_type: str  # 'product' | 'shop' | 'order'
    target_id: str
    reason: str
    details: Optional[str] = None


@router.post("", status_code=201)
@router.post("/", status_code=201)
async def create_report(
    req: ReportCreate,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.target_type not in ("product", "shop", "order"):
        raise HTTPException(status_code=400, detail="Type de signalement invalide.")
    if not req.reason.strip():
        raise HTTPException(status_code=400, detail="Veuillez indiquer un motif.")

    try:
        row = db.execute(
            text("""
                INSERT INTO reports (reporter_id, target_type, target_id, reason, details, status, created_at)
                VALUES (CAST(:uid AS uuid), :ttype, CAST(:tid AS uuid), :reason, :details, 'open', NOW())
                RETURNING *
            """),
            {
                "uid": current_user["id"],
                "ttype": req.target_type,
                "tid": req.target_id,
                "reason": req.reason.strip()[:100],
                "details": (req.details or "").strip() or None,
            },
        ).mappings().first()
        db.commit()
        return dict(row)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Erreur lors du signalement : {exc}")


@router.get("/")
async def list_reports(
    current_user: dict = Depends(is_admin),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text("""
            SELECT r.*, u.full_name as reporter_name, u.phone as reporter_phone
            FROM reports r
            LEFT JOIN users u ON r.reporter_id = u.id
            ORDER BY r.created_at DESC
            LIMIT 100
        """)
    ).mappings().all()
    return [dict(r) for r in rows]
