from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
import os
from dependencies import get_current_user, get_db_authorized_roles

router = APIRouter(prefix="/invoices", tags=["invoices"])

from utils.invoice_generator import generate_invoice_pdf

@router.get("/{order_id}/download")
async def download_invoice(order_id: str, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        # Vérifier les droits d'accès à la commande avant tout
        order_data = db.execute(text("""
            SELECT o.*, p.name as product_name, p.price, s.name as shop_name, s.seller_id, u.full_name as buyer_name
            FROM orders o
            JOIN products p ON o.product_id = p.id
            JOIN shops s ON o.shop_id = s.id
            JOIN users u ON o.buyer_id = u.id
            WHERE o.id = CAST(:id AS uuid)
        """), {"id": order_id}).mappings().first()
        if not order_data:
            raise HTTPException(status_code=404, detail="Commande introuvable")

        uid = str(current_user["id"])
        roles = await get_db_authorized_roles(uid, db)
        if str(order_data["buyer_id"]) != uid and str(order_data["seller_id"]) != uid and "admin" not in roles:
            raise HTTPException(status_code=403, detail="Accès refusé à cette facture")

        # 1. Chercher si la facture existe déjà
        query = text("SELECT pdf_url FROM invoices WHERE order_id = CAST(:id AS uuid)")
        result = db.execute(query, {"id": order_id}).mappings().first()
        
        pdf_url = result["pdf_url"] if result else None
        
        # 2. Si non, on la génère à la volée
        if not pdf_url or not os.path.exists(pdf_url):
            
            # Calculs
            subtotal = float(order_data["price"]) * float(order_data["quantity"])
            commission = subtotal * 0.03
            # On simule le delivery fee s'il n'est pas en BDD (normalement il devrait y être)
            delivery_fee = 2000 if order_data["delivery_address"] != "Retrait vendeur" else 0
            
            data = dict(order_data)
            data["subtotal"] = subtotal
            data["commission"] = commission
            data["delivery_fee"] = delivery_fee
            
            file_name = f"invoice_{order_id[:8]}.pdf"
            pdf_url = os.path.join("uploads", "invoices", file_name)
            
            # Générer le PDF
            generate_invoice_pdf(data, pdf_url)
            
            # Générer un numéro de facture (ex: FAC-2024-HASH)
            import datetime
            year = datetime.datetime.now().year
            invoice_num = f"FAC-{year}-{order_id[:8].upper()}"
            total_amount = data.get("total_amount", data.get("subtotal", 0) + data.get("delivery_fee", 0))
            
            # Enregistrer en BDD si nouvelle
            if not result:
                db.execute(text("""
                    INSERT INTO invoices (id, order_id, pdf_url, status, created_at, invoice_number, amount)
                    VALUES (gen_random_uuid(), CAST(:order_id AS uuid), :path, 'generated', NOW(), :inv_num, :amount)
                """), {"order_id": order_id, "path": pdf_url, "inv_num": invoice_num, "amount": total_amount})
                db.commit()
            else:
                db.execute(text("""
                    UPDATE invoices 
                    SET pdf_url = :path, invoice_number = :inv_num, amount = :amount 
                    WHERE order_id = CAST(:id AS uuid)
                """), {"path": pdf_url, "inv_num": invoice_num, "amount": total_amount, "id": order_id})
                db.commit()

        return FileResponse(path=pdf_url, filename=f"Facture-AgriMarche-{order_id[:8]}.pdf", media_type="application/pdf")
    except Exception as e:
        db.rollback()
        print(f"INVOICE ERROR: {e}")
        if isinstance(e, HTTPException): raise e
        raise HTTPException(status_code=500, detail=f"Erreur téléchargement: {str(e)}")

@router.get("/{order_id}/verify")
async def verify_invoice(order_id: str, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        query = text("""
            SELECT o.id, o.status, o.total_amount, o.created_at, o.buyer_id, o.deliverer_id, s.seller_id
            FROM orders o
            JOIN shops s ON o.shop_id = s.id
            WHERE o.id = CAST(:id AS uuid)
        """)
        result = db.execute(query, {"id": order_id}).mappings().first()
        if not result:
            raise HTTPException(status_code=404, detail="Facture invalide")

        uid = str(current_user["id"])
        roles = await get_db_authorized_roles(uid, db)
        if (
            str(result["buyer_id"]) != uid
            and str(result["seller_id"]) != uid
            and (result["deliverer_id"] is None or str(result["deliverer_id"]) != uid)
            and "admin" not in roles
        ):
            raise HTTPException(status_code=403, detail="Accès refusé à cette facture")

        return {
            "authentic": True,
            "order": {
                "id": str(result["id"]),
                "status": result["status"],
                "total_amount": float(result["total_amount"]),
                "created_at": result["created_at"].isoformat() if result["created_at"] else None,
            },
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=500, detail="Erreur vérification")
