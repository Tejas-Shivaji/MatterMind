from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Annotation, Project
from app.schemas import AnnotationCreate, AnnotationRead

router = APIRouter(prefix="/api", tags=["annotations"])


@router.post(
    "/projects/{project_id}/annotations",
    response_model=AnnotationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_annotation(project_id: str, payload: AnnotationCreate, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    ann = Annotation(
        project_id=project.id,
        label=payload.label.strip(),
        description=payload.description.strip(),
        category=payload.category.strip() or "component",
        component_node=payload.component_node.strip() if payload.component_node else None,
        x=payload.x,
        y=payload.y,
        z=payload.z,
        normal_x=payload.normal_x,
        normal_y=payload.normal_y,
        normal_z=payload.normal_z,
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)
    return ann


@router.get("/projects/{project_id}/annotations", response_model=List[AnnotationRead])
def list_annotations(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return (
        db.query(Annotation)
        .filter(Annotation.project_id == project_id)
        .order_by(Annotation.created_at.asc())
        .all()
    )


@router.delete("/annotations/{annotation_id}", status_code=status.HTTP_200_OK)
def delete_annotation(annotation_id: str, db: Session = Depends(get_db)):
    ann = db.query(Annotation).filter(Annotation.id == annotation_id).first()
    if not ann:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Annotation not found.")
    db.delete(ann)
    db.commit()
    return {"deleted": True, "annotation_id": annotation_id}
