import importlib.util
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.schemas import EngineDependencyStatus, HealthResponse, SystemStatusResponse
from app.services.reconstruction.colmap_adapter import ColmapPhotogrammetryAdapter
from app.services.sample_assets import generate_sample_bundle

router = APIRouter(prefix="/api", tags=["system"])


def _compute_dir_size(path: Path) -> tuple[int, int]:
    if not path.exists():
        return 0, 0
    total_bytes = 0
    file_count = 0
    for item in path.rglob("*"):
        if item.is_file():
            total_bytes += item.stat().st_size
            file_count += 1
    return total_bytes, file_count


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)):
    settings = get_settings()
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    engine_status = ColmapPhotogrammetryAdapter().detect_status()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app_name=settings.app_name,
        version=settings.app_version,
        database_ok=db_ok,
        gemini_configured=settings.gemini_configured,
        reconstruction_engine_available=engine_status.available,
        timestamp=datetime.now(timezone.utc),
    )


def _module_usable(name: str) -> bool:
    if importlib.util.find_spec(name) is None:
        return False
    try:
        __import__(name)
        return True
    except Exception:
        return False


@router.get("/system/status", response_model=SystemStatusResponse)
def system_status():
    settings = get_settings()
    engine = ColmapPhotogrammetryAdapter().detect_status()
    storage_root = settings.storage_root
    total_bytes, file_count = _compute_dir_size(storage_root)

    return SystemStatusResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        gemini_configured=settings.gemini_configured,
        gemini_model=settings.gemini_model,
        reconstruction_engine=EngineDependencyStatus(
            engine_id=engine.engine_id,
            display_name=engine.display_name,
            available=engine.available,
            version=engine.version,
            missing_dependencies=engine.missing_dependencies,
            supported_export_formats=engine.supported_export_formats,
            gpu_detected=engine.gpu_detected,
            notes=engine.notes,
        ),
        cv_dependencies={
            "opencv": _module_usable("cv2"),
            "pillow": _module_usable("PIL"),
            "trimesh": _module_usable("trimesh"),
            "scipy": _module_usable("scipy.spatial"),
            "open3d": _module_usable("open3d"),
        },
        storage_stats={
            "total_bytes": total_bytes,
            "total_mb": round(total_bytes / (1024 * 1024), 2),
            "file_count": file_count,
        },
        limits={
            "max_upload_size_mb": settings.max_upload_size_mb,
            "max_images_per_project": settings.max_images_per_project,
            "min_images_for_reconstruction": 3,
        },
        demo_mode_notice=(
            "Pre-packaged reference 3D sample assets are clearly badged as [DEMO SAMPLE]. "
            "MatterMind never fabricates a photogrammetry scan when COLMAP is unavailable."
        ),
    )


@router.get("/samples/{sample_key}/model.glb")
def get_sample_glb(sample_key: str):
    if sample_key not in {"turbine", "gearbox"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sample model not found.")
    settings = get_settings()
    bundle = generate_sample_bundle(settings.storage_root, sample_key)
    return FileResponse(
        path=bundle["glb_path"],
        media_type="model/gltf-binary",
        filename=f"mattermind_sample_{sample_key}.glb",
    )
