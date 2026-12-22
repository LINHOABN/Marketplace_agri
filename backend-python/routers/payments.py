# =============================================================================
# routers/payments.py — Système de Paiement et Séquestre (Escrow)
# =============================================================================
#
# CE FICHIER FAIT QUOI ?
#   C'est ici qu'est géré l'argent. Le flux est le suivant :
#   1. Initiate : L'acheteur paye, l'argent quitte son solde "balance" 
#      pour aller dans son solde "escrow_balance" (fonds bloqués).
#   2. Confirm Receipt : Quand l'acheteur confirme avoir reçu le colis, 
#      le système calcule les parts (Vendeur, Plateforme, Livreur) 
#      et distribue l'argent aux concernés.
#
# POUR MODIFIER :
#   - Changer la commission plateforme (ex: passer de 3% à 5%) → modifiez 
#     la ligne `commission = total * Decimal('0.03')` dans `confirm_receipt`.
#   - Modifier la part du livreur → modifiez `total * Decimal('0.10')`.
#   - Ajouter un nouveau mode de paiement (ex: Crypto) → modifiez `initiate_payment` 
#     pour traiter ce nouveau type dans le bloc `if req.payment_method == ...`.
# =============================================================================

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from sqlalchemy import text
from database import get_db
from dependencies import get_current_user, get_db_authorized_roles
from pydantic import BaseModel
from decimal import Decimal
from services.escrow import release_order_escrow

router = APIRouter(prefix="/payments", tags=["payments"])

# ─── MODÈLE DE REQUÊTE ────────────────────────────────────────────────────────
class PaymentInit(BaseModel):
    order_id: str
    amount: float
    payment_method: str # 'wallet', 'orange_money', 'mtn_money'

# ─── ÉTAPE 1 : SÉCURISATION DES FONDS (INITIATE) ─────────────────────────────
@router.post("/initiate")
async def initiate_payment(req: PaymentInit, request: Request, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    buyer_id = current_user["id"]
    try:
        # a. Verrouiller la commande en base pour éviter les modifications pendant le paiement
        # FOR UPDATE empêche d'autres transactions de toucher à cette ligne
        order_query = text("""
            SELECT o.*, p.quantity_available as stock, p.name as product_name, s.seller_id, u.full_name as buyer_name
            FROM orders o 
            JOIN products p ON o.product_id = p.id 
            JOIN shops s ON o.shop_id = s.id
            JOIN users u ON o.buyer_id = u.id
            WHERE o.id = :id FOR UPDATE
        """)
        order = db.execute(order_query, {"id": req.order_id}).mappings().first()
        
        if not order:
            raise HTTPException(status_code=404, detail="Commande introuvable")
        if str(order["buyer_id"]) != str(buyer_id):
            raise HTTPException(status_code=403, detail="Accès refusé à cette commande")
        if order["status"] not in ("pending", "created"):
            raise HTTPException(status_code=400, detail="Cette commande ne peut plus être payée")

        already_locked = db.execute(
            text("SELECT 1 FROM transactions WHERE order_id = CAST(:o_id AS uuid) AND type = 'escrow_lock' LIMIT 1"),
            {"o_id": req.order_id}
        ).scalar()
        if already_locked:
            raise HTTPException(status_code=400, detail="Cette commande a déjà été payée")

        # b. Vérification du stock au dernier moment
        if order["stock"] < order["quantity"]:
            raise HTTPException(status_code=400, detail="Stock insuffisant pour finaliser l'achat")

        # Toujours utiliser le montant calculé côté serveur
        requested_amount = Decimal(str(order["total_amount"]))
        if requested_amount <= 0:
            raise HTTPException(status_code=400, detail="Montant de commande invalide")

        if req.payment_method != 'wallet':
            raise HTTPException(
                status_code=400,
                detail="Mode de paiement non vérifié automatiquement. Utilisez le portefeuille ou le paiement à la livraison."
            )

        # c. Logique pour le paiement par Portefeuille (Wallet)
        wallet = db.execute(text("SELECT id, balance FROM wallets WHERE user_id = :u_id FOR UPDATE"), {"u_id": buyer_id}).mappings().first()
        
        if not wallet or wallet["balance"] < requested_amount:
            raise HTTPException(status_code=400, detail="Solde insuffisant dans votre portefeuille")
        
        # TRANSFERT INTERNE : balance -> escrow_balance
        db.execute(text("UPDATE wallets SET balance = balance - :amount, escrow_balance = escrow_balance + :amount WHERE id = :id"), 
                  {"amount": requested_amount, "id": wallet["id"]})
        
        # Création d'une ligne de transaction pour l'historique
        db.execute(text("""
            INSERT INTO transactions (wallet_id, order_id, amount, type, status)
            VALUES (:w_id, :o_id, :amount, 'escrow_lock', 'pending')
        """), {"w_id": wallet["id"], "o_id": req.order_id, "amount": requested_amount})

        # d. Mise à jour de la commande et diminution réelle du stock
        db.execute(text("UPDATE orders SET status = 'pending' WHERE id = :id"), {"id": req.order_id})
        db.execute(text("UPDATE products SET quantity_available = quantity_available - :q WHERE id = :p_id"), 
                  {"q": order["quantity"], "p_id": order["product_id"]})

        # e. NOTIFICATION AU VENDEUR (Temps réel via Socket.IO)
        # On insère en base d'abord
        notif_res = db.execute(text("""
            INSERT INTO notifications (user_id, title, content, type, target_id)
            VALUES (:s_id, 'Paiement Reçu !', :content, 'payment', :o_id)
            RETURNING *
        """), {
            "s_id": order["seller_id"],
            "content": f"{order['buyer_name']} a payé {req.amount} FCFA pour {order['product_name']}.",
            "o_id": req.order_id
        }).mappings().first()
        
        db.commit() # On valide tout en base de données

        # Puis on envoie l'alerte sonore/visuelle si le vendeur est connecté via sa Room
        sio = request.app.state.sio
        if sio:
            # Sécurisation pour JSON (Socket.IO n'aime pas les UUID/Datetime bruts)
            notif_data = dict(notif_res)
            # Conversion de toutes les valeurs non-standard en strings
            for k, v in notif_data.items():
                if hasattr(v, '__str__') and not isinstance(v, (str, int, float, bool, type(None))):
                    notif_data[k] = str(v)
            
            await sio.emit('incoming-payment', {"amount": float(requested_amount), "product": order["product_name"]}, room=str(order["seller_id"]))
            await sio.emit('new-notification', notif_data, room=str(order["seller_id"]))

        return {"success": True, "message": "Fonds sécurisés en séquestre"}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        print(f"PAYMENT INITIATE ERROR: {e}")
        raise HTTPException(status_code=500, detail="Erreur technique lors du paiement.")

class ConfirmReceipt(BaseModel):
    order_id: str

# ─── ÉTAPE 2 : LIBÉRATION DES FONDS AU VENDEUR (CONFIRM) ────────────────────
@router.post("/confirm-receipt")
async def confirm_receipt(req: ConfirmReceipt, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    """Confirme la réception et libère l'escrow vers vendeur et livreur."""
    try:
        order = db.execute(
            text("SELECT buyer_id FROM orders WHERE id = CAST(:id AS uuid)"),
            {"id": req.order_id},
        ).mappings().first()
        if not order:
            raise HTTPException(status_code=404, detail="Commande introuvable")
        roles = await get_db_authorized_roles(current_user["id"], db)
        if str(order["buyer_id"]) != str(current_user["id"]) and "admin" not in roles:
            raise HTTPException(status_code=403, detail="Seul l'acheteur peut confirmer la réception.")
        result = release_order_escrow(db, req.order_id)
        db.commit()
        return result
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise e
