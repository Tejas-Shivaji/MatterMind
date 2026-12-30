import shutil
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Project, ProjectImage
from app.schemas import (
    ProjectCreate,
    ProjectDetail,
    ProjectImageRead,
    ProjectImagesResponse,
    ProjectListResponse,
    ProjectReadinessReport,
    ProjectSummary,
)
from app.security import resolve_storage_path, sanitize_filename, validate_and_decode_image
from app.services.image_quality import (
    analyze_single_image,
    compute_project_readiness,
    create_thumbnail_bytes,
)
from app.services.sample_assets import ensure_demo_data

router = APIRouter(prefix="/api/projects", tags=["projects"])


def _serialize_image(img: ProjectImage) -> ProjectImageRead:
    return ProjectImageRead(
        id=img.id,
        project_id=img.project_id,
        original_filename=img.original_filename,
        mime_type=img.mime_type,
        file_size_bytes=img.file_size_bytes,
        width=img.width,
        height=img.height,
        quality_metrics=img.quality_metrics or {},
        uploaded_at=img.uploaded_at,
        file_url=f"/api/projects/{img.project_id}/images/{img.id}/file",
        thumbnail_url=f"/api/projects/{img.project_id}/images/{img.id}/thumbnail",
    )


def _serialize_project_summary(project: Project) -> ProjectSummary:
    has_model = bool(project.model_path)
    return ProjectSummary(
        id=project.id,
        name=project.name,
        description=project.description,
        category=project.category,
        status=project.status,
        is_demo=project.is_demo,
        source_type=project.source_type,
        model_format=project.model_format,
        has_model=has_model,
        thumbnail_url=f"/api/projects/{project.id}/thumbnail" if project.thumbnail_path else None,
        model_url=f"/api/projects/{project.id}/model" if has_model else None,
        image_count=len(project.images),
        annotation_count=len(project.annotations),
        metadata_json=project.metadata_json or {},
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


@router.post("", response_model=ProjectSummary, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    project = Project(
        name=payload.name.strip(),
        description=payload.description.strip(),
        category=payload.category.strip() or "General Engineering",
        status="draft",
        is_demo=False,
        source_type="photogrammetry_scan",
        metadata_json={"source": "user_scan_project"},
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _serialize_project_summary(project)


@router.post("/restore-demos", response_model=List[ProjectSummary], status_code=status.HTTP_201_CREATED)
def restore_demo_projects(db: Session = Depends(get_db)):
    settings = get_settings()
    created = ensure_demo_data(db, settings.storage_root, force_restore=True)
    return [_serialize_project_summary(p) for p in created]


@router.get("", response_model=ProjectListResponse)
def list_projects(
    search: Optional[str] = Query(default=None, max_length=120),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    sort: str = Query(default="updated_desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(Project)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            (Project.name.ilike(term))
            | (Project.description.ilike(term))
            | (Project.category.ilike(term))
        )
    if status_filter and status_filter != "all":
        if status_filter == "demo":
            query = query.filter(Project.is_demo.is_(True))
        else:
            query = query.filter(Project.status == status_filter)

    if sort == "name_asc":
        query = query.order_by(Project.name.asc())
    elif sort == "created_asc":
        query = query.order_by(Project.created_at.asc())
    elif sort == "created_desc":
        query = query.order_by(Project.created_at.desc())
    else:
        query = query.order_by(Project.updated_at.desc())

    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()

    all_total = db.query(func.count(Project.id)).scalar() or 0
    completed_count = db.query(func.count(Project.id)).filter(Project.status == "completed").scalar() or 0
    processing_count = (
        db.query(func.count(Project.id)).filter(Project.status.in_(["queued", "validating", "processing"])).scalar() or 0
    )
    demo_count = db.query(func.count(Project.id)).filter(Project.is_demo.is_(True)).scalar() or 0

    return ProjectListResponse(
        items=[_serialize_project_summary(p) for p in items],
        total=total,
        page=page,
        page_size=page_size,
        stats={
            "total_projects": int(all_total),
            "completed_models": int(completed_count),
            "active_processing": int(processing_count),
            "demo_samples": int(demo_count),
        },
    )


@router.get("/{project_id}", response_model=ProjectDetail)
def get_project(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    summary = _serialize_project_summary(project)
    return ProjectDetail(
        **summary.model_dump(),
        images=[_serialize_image(i) for i in project.images],
        jobs=project.jobs,
        annotations=project.annotations,
        ai_analyses=project.ai_analyses,
    )


@router.delete("/{project_id}", status_code=status.HTTP_200_OK)
def delete_project(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    settings = get_settings()
    proj_dir = resolve_storage_path(settings.storage_root, f"projects/{project.id}")
    work_dir = resolve_storage_path(settings.storage_root, f"workspaces/{project.id}")

    db.delete(project)
    db.commit()

    for directory in (proj_dir, work_dir):
        if directory.exists() and directory.is_dir():
            shutil.rmtree(directory, ignore_errors=True)

    return {"deleted": True, "project_id": project_id}


@router.get("/{project_id}/thumbnail")
def get_project_thumbnail(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or not project.thumbnail_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project thumbnail not found.")
    settings = get_settings()
    path = resolve_storage_path(settings.storage_root, project.thumbnail_path)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thumbnail file missing.")
    return FileResponse(path=path)


@router.post("/{project_id}/images", response_model=ProjectImagesResponse, status_code=status.HTTP_201_CREATED)
async def upload_project_images(
    project_id: str,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No files provided.")

    settings = get_settings()
    existing_count = len(project.images)
    if existing_count + len(files) > settings.max_images_per_project:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Upload exceeds limit of {settings.max_images_per_project} images per project.",
        )

    storage_root = settings.storage_root
    images_dir = storage_root / "projects" / project.id / "images"
    thumbs_dir = storage_root / "projects" / project.id / "thumbnails"
    images_dir.mkdir(parents=True, exist_ok=True)
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    for upload in files:
        raw = await upload.read()
        safe_orig = sanitize_filename(upload.filename or "photo.jpg")
        rgb_img, mime_type, canonical_ext = validate_and_decode_image(
            raw, safe_orig, settings.max_upload_size_bytes
        )

        metrics = analyze_single_image(rgb_img)
        file_uuid = str(uuid.uuid4())
        img_rel = f"projects/{project.id}/images/{file_uuid}{canonical_ext}"
        thumb_rel = f"projects/{project.id}/thumbnails/{file_uuid}.jpg"

        resolve_storage_path(storage_root, img_rel).write_bytes(raw)
        thumb_bytes = create_thumbnail_bytes(rgb_img)
        resolve_storage_path(storage_root, thumb_rel).write_bytes(thumb_bytes)

        if not project.thumbnail_path:
            project.thumbnail_path = thumb_rel

        db.add(
            ProjectImage(
                id=file_uuid,
                project_id=project.id,
                file_path=img_rel,
                thumbnail_path=thumb_rel,
                original_filename=safe_orig,
                mime_type=mime_type,
                file_size_bytes=len(raw),
                width=rgb_img.width,
                height=rgb_img.height,
                quality_metrics=metrics,
            )
        )

    if project.status == "draft":
        project.status = "ready"

    db.commit()
    db.refresh(project)

    readiness_dict = compute_project_readiness(list(project.images), storage_root)
    return ProjectImagesResponse(
        project_id=project.id,
        images=[_serialize_image(img) for img in project.images],
        readiness=ProjectReadinessReport(**readiness_dict),
    )


@router.get("/{project_id}/images", response_model=ProjectImagesResponse)
def list_project_images(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    settings = get_settings()
    readiness_dict = compute_project_readiness(list(project.images), settings.storage_root)
    return ProjectImagesResponse(
        project_id=project.id,
        images=[_serialize_image(img) for img in project.images],
        readiness=ProjectReadinessReport(**readiness_dict),
    )


@router.get("/{project_id}/images/{image_id}/file")
def get_project_image_file(project_id: str, image_id: str, db: Session = Depends(get_db)):
    img = (
        db.query(ProjectImage)
        .filter(ProjectImage.id == image_id, ProjectImage.project_id == project_id)
        .first()
    )
    if not img:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")
    path = resolve_storage_path(get_settings().storage_root, img.file_path)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image file missing on disk.")
    return FileResponse(path=path, media_type=img.mime_type)


@router.get("/{project_id}/images/{image_id}/thumbnail")
def get_project_image_thumbnail(project_id: str, image_id: str, db: Session = Depends(get_db)):
    img = (
        db.query(ProjectImage)
        .filter(ProjectImage.id == image_id, ProjectImage.project_id == project_id)
        .first()
    )
    if not img:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")
    path = resolve_storage_path(get_settings().storage_root, img.thumbnail_path)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thumbnail missing on disk.")
    return FileResponse(path=path, media_type="image/jpeg")


@router.delete("/{project_id}/images/{image_id}", response_model=ProjectImagesResponse)
def delete_project_image(project_id: str, image_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    img = (
        db.query(ProjectImage)
        .filter(ProjectImage.id == image_id, ProjectImage.project_id == project_id)
        .first()
    )
    if not img:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")

    settings = get_settings()
    storage_root = settings.storage_root
    for rel in (img.file_path, img.thumbnail_path):
        target = resolve_storage_path(storage_root, rel)
        if target.is_file():
            target.unlink(missing_ok=True)

    was_thumb = project.thumbnail_path == img.thumbnail_path
    db.delete(img)
    db.commit()
    db.refresh(project)

    if was_thumb:
        project.thumbnail_path = project.images[0].thumbnail_path if project.images else None
        db.commit()
        db.refresh(project)

    readiness_dict = compute_project_readiness(list(project.images), storage_root)
    return ProjectImagesResponse(
        project_id=project.id,
        images=[_serialize_image(i) for i in project.images],
        readiness=ProjectReadinessReport(**readiness_dict),
    )


@router.get("/{project_id}/model")
def get_project_model(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or not project.model_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="3D model not available for this project.")

    path = resolve_storage_path(get_settings().storage_root, project.model_path)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="3D model file not found on disk.")

    return FileResponse(
        path=path,
        media_type="model/gltf-binary",
        filename=f"{sanitize_filename(project.name)}.glb",
    )


@router.get("/{project_id}/export")
def export_project_model(
    project_id: str,
    format: str = Query(default="glb", pattern="^(glb|obj|ply)$"),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or not project.model_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No 3D model available to export.")

    rel_path = f"projects/{project.id}/models/model.{format}"
    path = resolve_storage_path(get_settings().storage_root, rel_path)
    if not path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Export format '{format.upper()}' is not available for this project.",
        )

    media_types = {
        "glb": "model/gltf-binary",
        "obj": "text/plain; charset=utf-8",
        "ply": "application/octet-stream",
    }
    safe_base = sanitize_filename(project.name).rsplit(".", 1)[0] or "mattermind_model"
    return FileResponse(
        path=path,
        media_type=media_types[format],
        filename=f"{safe_base}.{format}",
    )
