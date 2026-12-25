"""
Stockage objet via Vercel Blob (API REST).
Configurez BLOB_READ_WRITE_TOKEN dans .env (depuis le dashboard Vercel > Storage > Blob).
"""
import os
from typing import Optional
from urllib.parse import quote

import httpx

BLOB_READ_WRITE_TOKEN = os.getenv("BLOB_READ_WRITE_TOKEN", "")
BLOB_API_BASE = "https://blob.vercel-storage.com"
BLOB_API_VERSION = "12"
DEFAULT_TIMEOUT = 120.0


def is_blob_configured() -> bool:
    return bool(BLOB_READ_WRITE_TOKEN)


def _put_blob(client: httpx.Client, url: str, headers: dict, data: bytes, access_mode: str) -> httpx.Response:
    req_headers = {
        **headers,
        "x-vercel-blob-access": access_mode,
        "x-access": access_mode,
    }
    return client.put(url, headers=req_headers, content=data)


def upload_bytes_to_blob(
    data: bytes,
    pathname: str,
    content_type: Optional[str] = None,
) -> str:
    """Upload vers Vercel Blob (privé ou public). Retourne une URL exploitable par le navigateur."""
    if not is_blob_configured():
        raise RuntimeError("BLOB_READ_WRITE_TOKEN non configuré")

    headers = {
        "Authorization": f"Bearer {BLOB_READ_WRITE_TOKEN}",
        "x-api-version": BLOB_API_VERSION,
        "x-add-random-suffix": "1",
    }
    if content_type:
        if "jfif" in content_type.lower():
            headers["x-content-type"] = "image/jpeg"
        else:
            headers["x-content-type"] = content_type

    clean_pathname = pathname.lstrip("/")
    url_query = f"{BLOB_API_BASE}/?pathname={quote(clean_pathname, safe='/')}"
    url_path = f"{BLOB_API_BASE}/{clean_pathname}"
    preferred_access = os.getenv("BLOB_ACCESS", "private").strip().lower() or "private"

    with httpx.Client(timeout=DEFAULT_TIMEOUT) as client:
        response = _put_blob(client, url_query, headers, data, preferred_access)
        if response.status_code == 400 and "invalid pathname" in response.text.lower():
            response = _put_blob(client, url_path, headers, data, preferred_access)
        if response.status_code == 400 and "public store" in response.text.lower() and preferred_access == "private":
            response = _put_blob(client, url_query, headers, data, "public")
            if response.status_code == 400 and "invalid pathname" in response.text.lower():
                response = _put_blob(client, url_path, headers, data, "public")
        elif response.status_code == 400 and "private store" in response.text.lower() and preferred_access == "public":
            response = _put_blob(client, url_query, headers, data, "private")
            if response.status_code == 400 and "invalid pathname" in response.text.lower():
                response = _put_blob(client, url_path, headers, data, "private")

        if response.status_code != 200:
            print(f"!!! VERCEL BLOB ERROR {response.status_code} !!!")
            print(f"URL: {response.request.url}")
            print(f"Response: {response.text}")
            response.raise_for_status()
        result = response.json()

    blob_url = result.get("url")
    if not blob_url:
        raise RuntimeError(f"Réponse Vercel Blob invalide ({response.status_code}): {response.text}")

    if ".private.blob.vercel-storage.com" in blob_url:
        return f"/api/media/blob?url={quote(blob_url, safe='')}"
    return blob_url
