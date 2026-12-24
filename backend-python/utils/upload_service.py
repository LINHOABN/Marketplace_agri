"""
Service centralisé pour l'upload de fichiers (Vercel Blob ou dossier local en secours).
"""
import asyncio
import io
import os
import random
import time
from pathlib import Path
from typing import Optional

from fastapi import UploadFile, HTTPException
from PIL import Image

from utils.blob_storage import is_blob_configured, upload_bytes_to_blob

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"

MAX_IMAGE_BYTES = 5 * 1024 * 1024   # 5 Mo
MAX_MEDIA_BYTES = 15 * 1024 * 1024  # 15 Mo

IMAGE_MIME_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}

MEDIA_MIME_EXTENSIONS = {
    **IMAGE_MIME_EXTENSIONS,
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "audio/webm": ".webm",
    "audio/mpeg": ".mp3",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
}


def _optimize_image(content: bytes) -> tuple[bytes, bytes, str]:
    """Compresse l'image principale (max 1280px) et génère une miniature (max 400px)."""
    with Image.open(io.BytesIO(content)) as img:
        img.verify()

    with Image.open(io.BytesIO(content)) as img:
        if img.mode in ("RGBA", "LA", "P"):
            img = img.convert("RGB")

        main_img = img.copy()
        main_img.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        main_buf = io.BytesIO()
        main_img.save(main_buf, format="WEBP", quality=82, method=4)

        thumb_img = img.copy()
        thumb_img.thumbnail((400, 400), Image.Resampling.LANCZOS)
        thumb_buf = io.BytesIO()
        thumb_img.save(thumb_buf, format="WEBP", quality=75, method=4)

    return main_buf.getvalue(), thumb_buf.getvalue(), ".webp"


def validate_and_get_extension(content: bytes, content_type: Optional[str]) -> str:
    mime = (content_type or "").split(";")[0].strip().lower()
    if mime not in MEDIA_MIME_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Format de fichier non autorisé.")

    if mime in IMAGE_MIME_EXTENSIONS:
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=400, detail="Image trop volumineuse (max 5 Mo).")
        try:
            with Image.open(io.BytesIO(content)) as img:
                img.verify()
        except Exception:
            raise HTTPException(status_code=400, detail="Fichier image corrompu ou invalide.")
    else:
        if len(content) > MAX_MEDIA_BYTES:
            raise HTTPException(status_code=400, detail="Fichier trop volumineux (max 15 Mo).")

    return MEDIA_MIME_EXTENSIONS[mime]


def make_filename(prefix: str, ext: str) -> str:
    return f"{prefix}-{int(time.time())}-{random.randint(1, 10**9)}{ext}"


async def save_uploaded_file(file: UploadFile, prefix: str = "media") -> str:
    """Valide, compresse les images (+ miniature) et sauvegarde le fichier uploadé."""
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Fichier vide.")
    ext = validate_and_get_extension(content, file.content_type)
    mime = (file.content_type or "").split(";")[0].strip().lower()

    if mime in ("image/jpeg", "image/png", "image/webp"):
        main_bytes, thumb_bytes, opt_ext = await asyncio.to_thread(_optimize_image, content)
        filename = make_filename(prefix, opt_ext)
        thumb_filename = f"thumb_{filename}"
        await save_bytes(thumb_bytes, thumb_filename, "image/webp", prefix=prefix)
        return await save_bytes(main_bytes, filename, "image/webp", prefix=prefix)

    filename = make_filename(prefix, ext)
    return await save_bytes(content, filename, file.content_type, prefix=prefix)


async def save_bytes(
    content: bytes,
    filename: str,
    content_type: Optional[str] = None,
    prefix: str = "media",
) -> str:
    if is_blob_configured():
        pathname = f"LinhoStyle/{prefix}/{filename}"
        return await asyncio.to_thread(
            upload_bytes_to_blob,
            content,
            pathname,
            content_type,
        )

    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        filepath = UPLOAD_DIR / filename
        filepath.write_bytes(content)
        print(f"[Store] Fichier sauvegarde LOCALEMENT : {filepath}")
        return f"/uploads/{filename}"
    except Exception as e:
        print(f"[Store] ERREUR Sauvegarde Locale : {str(e)}")
        raise e
