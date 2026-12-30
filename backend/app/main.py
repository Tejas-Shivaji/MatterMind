import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import SessionLocal, init_db
from app.routers import ai, annotations, projects, reconstruction, system
from app.services.sample_assets import ensure_demo_data

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("mattermind")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    init_db()
    db = SessionLocal()
    try:
        ensure_demo_data(db, settings.storage_root, force_restore=False)
        logger.info("MatterMind initialized (Gemini configured=%s)", settings.gemini_configured)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="MatterMind API",
        description="AI-Powered 3D Object Reconstruction and Digital Twin Studio API",
        version=settings.app_version,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @app.exception_handler(Exception)
    async def _unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal server error occurred. Please retry."},
        )

    app.include_router(system.router)
    app.include_router(projects.router)
    app.include_router(reconstruction.router)
    app.include_router(annotations.router)
    app.include_router(ai.router)

    return app


app = create_app()
