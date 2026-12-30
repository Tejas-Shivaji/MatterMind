import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Project, ReconstructionJob
from app.security import resolve_storage_path, sanitize_error_message
from app.services.reconstruction.colmap_adapter import ColmapPhotogrammetryAdapter
from app.services.sample_assets import generate_sample_bundle


def _append_log(job: ReconstructionJob, stage: str, message: str, level: str = "info") -> None:
    logs = list(job.logs_json or [])
    logs.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "stage": stage,
            "level": level,
            "message": message,
        }
    )
    job.logs_json = logs


def run_reconstruction_pipeline(
    db: Session,
    job_id: str,
    mode: str = "photogrammetry",
    sample_asset_key: str = "turbine",
    quality_preset: str = "balanced",
) -> ReconstructionJob:
    """
    Execute the reconstruction pipeline for a job.
    Transitions through queued -> uploading -> validating -> processing -> completed | failed.
    Never fabricates a scan result when photogrammetry binaries are missing.
    """
    settings = get_settings()
    storage_root = settings.storage_root

    job = db.query(ReconstructionJob).filter(ReconstructionJob.id == job_id).first()
    if not job:
        raise ValueError(f"Job '{job_id}' not found.")

    project = db.query(Project).filter(Project.id == job.project_id).first()
    if not project:
        job.status = "failed"
        job.stage = "failed"
        job.error = "Parent project no longer exists."
        job.error_code = "PROJECT_NOT_FOUND"
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
        return job

    job.started_at = datetime.now(timezone.utc)
    job.status = "validating"
    job.stage = "validating"
    job.progress = 12.0
    _append_log(job, "validating", f"Validating project '{project.name}' inputs for mode '{mode}'.")
    project.status = "validating"
    db.commit()

    # Branch A: Explicit Demo Sample Mode (transparently badged)
    if mode == "sample_demo":
        job.status = "processing"
        job.stage = "attaching_sample"
        job.progress = 60.0
        _append_log(
            job,
            "attaching_sample",
            f"Attaching pre-built reference CAD sample '{sample_asset_key}' (Demo Mode — NOT reconstructed from uploaded images).",
        )
        project.status = "processing"
        db.commit()

        bundle = generate_sample_bundle(storage_root, sample_asset_key)
        proj_dir = storage_root / "projects" / project.id
        models_dir = proj_dir / "models"
        thumbs_dir = proj_dir / "thumbnails"
        models_dir.mkdir(parents=True, exist_ok=True)
        thumbs_dir.mkdir(parents=True, exist_ok=True)

        shutil.copy2(bundle["glb_path"], models_dir / "model.glb")
        shutil.copy2(bundle["obj_path"], models_dir / "model.obj")
        shutil.copy2(bundle["ply_path"], models_dir / "model.ply")
        shutil.copy2(bundle["preview_path"], thumbs_dir / "project_preview.png")

        project.is_demo = True
        project.source_type = "demo_sample"
        project.status = "completed"
        project.model_path = f"projects/{project.id}/models/model.glb"
        project.model_format = "glb"
        project.thumbnail_path = f"projects/{project.id}/thumbnails/project_preview.png"
        project.metadata_json = bundle["model_metadata"]

        job.status = "completed"
        job.stage = "completed"
        job.progress = 100.0
        job.output_metadata = bundle["model_metadata"]
        job.completed_at = datetime.now(timezone.utc)
        _append_log(
            job,
            "completed",
            "Reference sample 3D asset attached. Studio views and annotations are active in Demo Mode.",
        )
        db.commit()
        db.refresh(job)
        return job

    # Branch B: Genuine Photogrammetry Pipeline
    images = list(project.images)
    if len(images) < 3:
        job.status = "failed"
        job.stage = "validation_failed"
        job.progress = 15.0
        job.error_code = "MINIMUM_IMAGES_NOT_MET"
        job.error = (
            f"Photogrammetry requires at least 3 validated photographs (found {len(images)}). "
            "Upload additional overlapping views and retry."
        )
        job.completed_at = datetime.now(timezone.utc)
        _append_log(job, "validation_failed", job.error, level="error")
        project.status = "failed"
        db.commit()
        db.refresh(job)
        return job

    image_paths: list[Path] = []
    for img in images:
        if img.width < 128 or img.height < 128:
            job.status = "failed"
            job.stage = "validation_failed"
            job.progress = 18.0
            job.error_code = "INVALID_IMAGE_DIMENSIONS"
            job.error = (
                f"Image '{img.original_filename}' ({img.width}x{img.height}) is below the "
                "128x128 minimum required for photogrammetry."
            )
            job.completed_at = datetime.now(timezone.utc)
            _append_log(job, "validation_failed", job.error, level="error")
            project.status = "failed"
            db.commit()
            db.refresh(job)
            return job
        resolved = resolve_storage_path(storage_root, img.file_path)
        if not resolved.is_file():
            job.status = "failed"
            job.stage = "validation_failed"
            job.progress = 18.0
            job.error_code = "MISSING_IMAGE_FILE"
            job.error = f"Source image '{img.original_filename}' could not be located in project storage."
            job.completed_at = datetime.now(timezone.utc)
            _append_log(job, "validation_failed", job.error, level="error")
            project.status = "failed"
            db.commit()
            db.refresh(job)
            return job
        image_paths.append(resolved)

    adapter = ColmapPhotogrammetryAdapter()
    engine_status = adapter.detect_status()

    if not engine_status.available:
        missing_detail = "; ".join(engine_status.missing_dependencies) or "COLMAP binary not found"
        job.status = "failed"
        job.stage = "engine_unavailable"
        job.progress = 20.0
        job.error_code = "RECONSTRUCTION_ENGINE_UNAVAILABLE"
        job.error = (
            f"Real 3D reconstruction cannot run because the photogrammetry engine is unavailable: "
            f"{missing_detail}. Install COLMAP and configure COLMAP_BIN, or attach a clearly labeled "
            f"Demo Sample asset to explore the 3D Studio."
        )
        job.completed_at = datetime.now(timezone.utc)
        _append_log(job, "engine_unavailable", job.error, level="error")
        project.status = "failed"
        db.commit()
        db.refresh(job)
        return job

    # Run real COLMAP reconstruction
    workspace_dir = storage_root / "workspaces" / project.id / job.id
    workspace_dir.mkdir(parents=True, exist_ok=True)
    job.status = "processing"
    job.stage = "processing"
    job.progress = 24.0
    project.status = "processing"
    _append_log(job, "processing", f"Started COLMAP photogrammetry in isolated job workspace.")
    db.commit()

    def _progress_cb(stage_name: str, pct: float, msg: str) -> None:
        job.stage = stage_name
        job.progress = pct
        _append_log(job, stage_name, msg)
        db.commit()

    try:
        output = adapter.reconstruct(
            workspace_dir=workspace_dir,
            image_paths=image_paths,
            quality_preset=quality_preset,
            progress_cb=_progress_cb,
        )
        models_dir = storage_root / "projects" / project.id / "models"
        models_dir.mkdir(parents=True, exist_ok=True)

        shutil.copy2(output.glb_path, models_dir / "model.glb")
        if output.obj_path and output.obj_path.is_file():
            shutil.copy2(output.obj_path, models_dir / "model.obj")
        if output.ply_path and output.ply_path.is_file():
            shutil.copy2(output.ply_path, models_dir / "model.ply")

        project.is_demo = False
        project.source_type = "photogrammetry_scan"
        project.status = "completed"
        project.model_path = f"projects/{project.id}/models/model.glb"
        project.model_format = "glb"
        project.metadata_json = output.metadata

        job.status = "completed"
        job.stage = "completed"
        job.progress = 100.0
        job.output_metadata = output.metadata
        job.completed_at = datetime.now(timezone.utc)
        _append_log(job, "completed", "3D reconstruction completed and saved to project asset library.")
        db.commit()
    except Exception as exc:
        safe_err = sanitize_error_message(str(exc))
        job.status = "failed"
        job.stage = "failed"
        job.error_code = "RECONSTRUCTION_FAILED"
        job.error = safe_err
        job.completed_at = datetime.now(timezone.utc)
        _append_log(job, "failed", safe_err, level="error")
        project.status = "failed"
        db.commit()

    db.refresh(job)
    return job
