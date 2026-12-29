"""
Configuration centralisée Mobile Money (côté serveur uniquement).
Lit les valeurs depuis `platform_settings` (modifiables par l'administrateur).
"""
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

DEFAULTS = {
    "ADMIN_NOM": "[MON NOM]",
    "ADMIN_MTN": "[MON NUMÉRO MTN]",
    "ADMIN_ORANGE": "[MON NUMÉRO ORANGE]",
    "USSD_MTN_FORMAT": "tel:*126*9*{ADMIN_MTN}*{MONTANT}%23",
    "USSD_ORANGE_FORMAT": "tel:%23150*1*1*{ADMIN_ORANGE}*{MONTANT}%23",
}


def get_momo_config(db: Session) -> Dict[str, str]:
    keys = (
        "ADMIN_NOM",
        "ADMIN_MTN",
        "ADMIN_ORANGE",
        "USSD_MTN_FORMAT",
        "USSD_ORANGE_FORMAT",
        "mtn_momo_number",
        "mtn_momo_name",
        "orange_money_number",
        "orange_money_name",
    )
    rows = db.execute(
        text("SELECT key, value FROM platform_settings WHERE key = ANY(:keys)"),
        {"keys": list(keys)},
    ).mappings().all()
    raw = {r["key"]: r["value"] for r in rows}

    admin_nom = raw.get("ADMIN_NOM") or raw.get("mtn_momo_name") or DEFAULTS["ADMIN_NOM"]
    admin_mtn = raw.get("ADMIN_MTN") or raw.get("mtn_momo_number") or DEFAULTS["ADMIN_MTN"]
    admin_orange = raw.get("ADMIN_ORANGE") or raw.get("orange_money_number") or DEFAULTS["ADMIN_ORANGE"]

    return {
        "ADMIN_NOM": admin_nom,
        "ADMIN_MTN": admin_mtn,
        "ADMIN_ORANGE": admin_orange,
        "USSD_MTN_FORMAT": raw.get("USSD_MTN_FORMAT") or DEFAULTS["USSD_MTN_FORMAT"],
        "USSD_ORANGE_FORMAT": raw.get("USSD_ORANGE_FORMAT") or DEFAULTS["USSD_ORANGE_FORMAT"],
    }


def build_ussd_instructions(
    db: Session,
    operator: str,
    amount_fcfa: int,
    reference_code: str,
    override_name: str = None,
    override_number: str = None,
) -> Dict[str, Any]:
    cfg = get_momo_config(db)
    amt_str = str(int(amount_fcfa))
    recipient_name = (override_name or "").strip() or cfg["ADMIN_NOM"]
    if operator == "orange_money":
        num = (override_number or "").strip() or cfg["ADMIN_ORANGE"]
        tel_uri = (
            cfg["USSD_ORANGE_FORMAT"]
            .replace("{ADMIN_ORANGE}", num.replace(" ", ""))
            .replace("{ADMIN_MTN}", cfg["ADMIN_MTN"].replace(" ", ""))
            .replace("{MONTANT}", amt_str)
        )
        display_code = tel_uri.replace("tel:", "").replace("%23", "#")
        return {
            "operator": "orange_money",
            "operator_label": "Orange Money",
            "recipient_number": num,
            "recipient_name": recipient_name,
            "amount_fcfa": int(amount_fcfa),
            "reference_code": reference_code,
            "ussd_tel_uri": tel_uri,
            "ussd_display_code": display_code,
            "fallback_menu": "#150#",
        }

    num = (override_number or "").strip() or cfg["ADMIN_MTN"]
    tel_uri = (
        cfg["USSD_MTN_FORMAT"]
        .replace("{ADMIN_MTN}", num.replace(" ", ""))
        .replace("{ADMIN_ORANGE}", cfg["ADMIN_ORANGE"].replace(" ", ""))
        .replace("{MONTANT}", amt_str)
    )
    display_code = tel_uri.replace("tel:", "").replace("%23", "#")
    return {
        "operator": "mtn_momo",
        "operator_label": "MTN Mobile Money",
        "recipient_number": num,
        "recipient_name": recipient_name,
        "amount_fcfa": int(amount_fcfa),
        "reference_code": reference_code,
        "ussd_tel_uri": tel_uri,
        "ussd_display_code": display_code,
        "fallback_menu": "*126#",
    }
