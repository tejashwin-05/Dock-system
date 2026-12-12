from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import appointments, assistant, schedule, test_support
from app.core.exceptions import ApiError
from app.db.database import engine
from app.models.appointment import Base

app = FastAPI(title="Dock booking service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _create_tables() -> None:
    Base.metadata.create_all(bind=engine)


@app.exception_handler(ApiError)
def _api_error_handler(_request: Request, exc: ApiError):
    return JSONResponse(
        {"statusCode": exc.status, "message": exc.code}, status_code=exc.status
    )


@app.exception_handler(404)
def _not_found_handler(_request: Request, _exc):
    return JSONResponse({"statusCode": 404, "message": "NOT_FOUND"}, status_code=404)


@app.exception_handler(405)
def _method_handler(_request: Request, _exc):
    return JSONResponse({"statusCode": 400, "message": "INVALID_REQUEST"}, status_code=400)


@app.exception_handler(Exception)
def _unhandled_handler(_request: Request, exc: Exception):
    return JSONResponse({"statusCode": 400, "message": "INVALID_REQUEST"}, status_code=400)


@app.get("/healthz")
@app.get("/api/v1/healthz")
def healthz():
    return {"data": {"status": "ok"}, "statusCode": 200, "message": "SUCCESS"}


for r in (appointments.router, schedule.router, test_support.router, assistant.router):
    app.include_router(r, prefix="/api/v1")

# Convenience mounts so the service also answers at the server root.
for r in (appointments.router, schedule.router, test_support.router, assistant.router):
    app.include_router(r)
