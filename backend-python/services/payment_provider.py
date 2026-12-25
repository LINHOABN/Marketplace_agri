"""
Module isolé de fournisseur de paiement pour les abonnements vendeurs.
Actuellement : ManualMobileMoneyProvider.
Conçu pour brancher plus tard NotchPay ou CamPay avec confirmation serveur par webhook.
"""
from abc import ABC, abstractmethod
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text


class PaymentProvider(ABC):
    @abstractmethod
    def get_payment_instructions(self, db: Session, operator: str, amount_fcfa: int, reference_code: str) -> Dict[str, Any]:
        pass

    @abstractmethod
    def verify_webhook(self, payload: dict, signature: str) -> Dict[str, Any]:
        pass


class ManualMobileMoneyProvider(PaymentProvider):
    """Fournisseur manuel : l'admin vérifie dans son historique MTN MoMo / Orange Money."""

    def get_payment_instructions(self, db: Session, operator: str, amount_fcfa: int, reference_code: str) -> Dict[str, Any]:
        rows = db.execute(
            text("SELECT key, value FROM platform_settings WHERE key IN ('mtn_momo_number','mtn_momo_name','orange_money_number','orange_money_name')")
        ).mappings().all()
        cfg = {r["key"]: r["value"] for r in rows}

        if operator == "orange_money":
            return {
                "operator": "orange_money",
                "operator_label": "Orange Money",
                "recipient_number": cfg.get("orange_money_number", "+237 690 00 00 00"),
                "recipient_name": cfg.get("orange_money_name", "LinhoStyle Cameroun"),
                "amount_fcfa": amount_fcfa,
                "reference_code": reference_code,
            }
        return {
            "operator": "mtn_momo",
            "operator_label": "MTN Mobile Money",
            "recipient_number": cfg.get("mtn_momo_number", "+237 670 00 00 00"),
            "recipient_name": cfg.get("mtn_momo_name", "LinhoStyle Cameroun"),
            "amount_fcfa": amount_fcfa,
            "reference_code": reference_code,
        }

    def verify_webhook(self, payload: dict, signature: str) -> Dict[str, Any]:
        raise NotImplementedError("Le mode manuel ne reçoit pas de webhook automatique.")


class AggregatorStubProvider(PaymentProvider):
    """Gabarit prêt pour NotchPay / CamPay avec vérification serveur par webhook."""

    def get_payment_instructions(self, db: Session, operator: str, amount_fcfa: int, reference_code: str) -> Dict[str, Any]:
        raise NotImplementedError("Agrégateur NotchPay/CamPay non configuré.")

    def verify_webhook(self, payload: dict, signature: str) -> Dict[str, Any]:
        raise NotImplementedError("Vérification webhook NotchPay/CamPay à brancher ici.")


def get_subscription_payment_provider() -> PaymentProvider:
    return ManualMobileMoneyProvider()
