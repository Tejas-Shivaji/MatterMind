from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models import Project, ReconstructionJob
from app.schemas import ReconstructRequest, ReconstructionJobRead
from app.services.reconstruction.pipeline import run_reconstruction_pipeline

router = APIRouter(prefix="/api", tags=["reconstruction"])


def _execute_job_in_background(
    job_id: str, mode: str, sample_asset_key: str, quality_preset: str
) -> None:
    db = SessionLocal()
    try:
        run_reconstruction_pipeline(
            db=db,
            job_id=job_id,
            mode=mode,
            sample_asset_key=sample_asset_key,
            quality_preset=quality_preset,
        )
    finally:
        db.close()


@router.post(
    "/projects/{project_id}/reconstruct",
    response_model=ReconstructionJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
def start_reconstruction(
    project_id: str,
    payload: ReconstructRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    engine_name = "demo_sample_library" if payload.mode == "sample_demo" else "colmap"
    job = ReconstructionJob(
        project_id=project.id,
        engine_name=engine_name,
        mode=payload.mode,
        status="queued",
        stage="queued",
        progress=5.0,
        logs_json=[
            {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "stage": "queued",
                "level": "info",
                "message": f"Job queued ({payload.mode} mode, preset={payload.quality_preset}).",
            }
        ],
    )
    db.add(job)
    project.status = "queued"
    db.commit()
    db.refresh(job)

    background_tasks.add_task(
        _execute_job_in_background,
        job.id,
        payload.mode,
        payload.sample_asset_key,
        payload.quality_preset,
    )
    return job


@router.get("/jobs/{job_id}", response_model=ReconstructionJobRead)
def get_job_status(job_id: str, db: Session = Depends(get_db)):
    job = db.query(ReconstructionJob).filter(ReconstructionJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reconstruction job not found.")
    return job


@router.get("/projects/{project_id}/jobs", response_model=List[ReconstructionJobRead])
def list_project_jobs(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return (
        db.query(ReconstructionJob)
        .filter(ReconstructionJob.project_id == project_id)
        .order_by(ReconstructionJob.created_at.desc())
        .all()
    )
