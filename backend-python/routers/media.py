from urllib.parse import urlparse
import httpx
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException, Query
from fastapi.responses import Response

from dependencies import get_current_user
from utils.upload_service import save_uploaded_file
from utils.blob_storage import BLOB_READ_WRITE_TOKEN

router = APIRouter(prefix="/media", tags=["media"])


@router.get("/blob")
async def proxy_private_blob(url: str = Query(...)):
    """Proxy sécurisé pour lire les fichiers stockés sur un store Vercel Blob privé."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc.endswith(".blob.vercel-storage.com"):
        raise HTTPException(status_code=400, detail="URL Blob invalide.")

    headers = {}
    if BLOB_READ_WRITE_TOKEN:
        headers["Authorization"] = f"Bearer {BLOB_READ_WRITE_TOKEN}"

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(url, headers=headers, follow_redirects=True)
        if resp.status_code != 200:
            raise HTTPException(status_code=resp.status_code, detail="Fichier introuvable.")
        content_type = resp.headers.get("content-type", "application/octet-stream")
        return Response(
            content=resp.content,
            media_type=content_type,
            headers={"Cache-Control": "public, max-age=86400"},
        )


@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    try:
        url = await save_uploaded_file(file, prefix="media")
        return {"url": url}
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        import httpx
        
        # Tentative d'extraction du corps de réponse pour tout type d'erreur HTTP
        detail = str(e)
        if hasattr(e, "response"):
            status_code = getattr(e.response, "status_code", "Unknown")
            response_text = getattr(e.response, "text", "No text content")
            detail = f"Status {status_code}: {response_text}"
        
        print(f"!!! UPLOAD ERROR !!!")
        print(f"Detail: {detail}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Erreur lors de l'upload : {detail}")
