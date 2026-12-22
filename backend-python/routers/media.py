from fastapi import APIRouter, Depends, UploadFile, File, HTTPException

from dependencies import get_current_user
from utils.upload_service import save_uploaded_file

router = APIRouter(prefix="/media", tags=["media"])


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
