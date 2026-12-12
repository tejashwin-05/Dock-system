from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.exceptions import ApiError, envelope
from app.db.session import get_db
from app.services.assistant import build_plan, execute_plan, list_plans, reject_plan

router = APIRouter()


async def _json(request: Request) -> dict:
    try:
        body = await request.json()
    except Exception:
        raise ApiError("INVALID_REQUEST")
    if not isinstance(body, dict):
        raise ApiError("INVALID_REQUEST")
    return body


@router.post("/assistant/plan", status_code=201)
async def plan(request: Request, db: Session = Depends(get_db)):
    body = await _json(request)
    prompt = body.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        raise ApiError("INVALID_REQUEST")
    from fastapi.responses import JSONResponse
    return JSONResponse(envelope(build_plan(db, prompt.strip()), 201), status_code=201)


@router.post("/assistant/execute")
async def execute(request: Request, db: Session = Depends(get_db)):
    body = await _json(request)
    if not body.get("plan_id"):
        raise ApiError("INVALID_REQUEST")
    return envelope(execute_plan(db, str(body["plan_id"])), 200)


@router.post("/assistant/reject")
async def reject(request: Request, db: Session = Depends(get_db)):
    body = await _json(request)
    if not body.get("plan_id"):
        raise ApiError("INVALID_REQUEST")
    return envelope(reject_plan(db, str(body["plan_id"])), 200)


@router.get("/assistant/plans")
def plans(db: Session = Depends(get_db)):
    return envelope(list_plans(db), 200)
