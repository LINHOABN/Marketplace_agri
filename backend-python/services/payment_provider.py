"""
Module isolé de fournisseur de paiement pour les abonnements vendeurs.
Actuellement : ManualMobileMoneyProvider.
Conçu pour brancher plus tard NotchPay ou CamPay avec confirmation serveur par webhook.
"""
from abc import ABC, abstractmethod
from typing import Dict, Any
from sqlalchemy.orm import Session
from services.momo_config import build_ussd_instructions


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
        return build_ussd_instructions(db, operator, amount_fcfa, reference_code)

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
