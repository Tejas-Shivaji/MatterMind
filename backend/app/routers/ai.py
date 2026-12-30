from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import AIAnalysis, Project
from app.schemas import (
    AIAnalysisRead,
    AIAnalyzeRequest,
    AIAnalyzeResponse,
    AIAskRequest,
    AIAskResponse,
)
from app.services.gemini_service import analyze_project_object, ask_project_question

router = APIRouter(prefix="/api", tags=["ai"])


@router.post("/ai/analyze", response_model=AIAnalyzeResponse)
def analyze_object(payload: AIAnalyzeRequest, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == payload.project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    settings = get_settings()
    result = analyze_project_object(project, settings.storage_root, focus=payload.focus)

    record = AIAnalysis(
        project_id=project.id,
        analysis_type="object_analysis" if result["ai_available"] else "metadata_fallback",
        model_used=result["model_used"],
        prompt_question=payload.focus,
        structured_result=result,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return AIAnalyzeResponse(
        analysis_id=record.id,
        project_id=project.id,
        created_at=record.created_at,
        **result,
    )


@router.post("/ai/ask", response_model=AIAskResponse)
def ask_object_question(payload: AIAskRequest, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == payload.project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    settings = get_settings()
    result = ask_project_question(project, settings.storage_root, question=payload.question.strip())

    record = AIAnalysis(
        project_id=project.id,
        analysis_type="qa" if result["ai_available"] else "metadata_fallback",
        model_used=result["model_used"],
        prompt_question=payload.question.strip(),
        structured_result=result,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return AIAskResponse(
        analysis_id=record.id,
        project_id=project.id,
        created_at=record.created_at,
        **result,
    )


@router.get("/projects/{project_id}/ai-history", response_model=List[AIAnalysisRead])
def list_project_ai_history(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return (
        db.query(AIAnalysis)
        .filter(AIAnalysis.project_id == project_id)
        .order_by(AIAnalysis.created_at.desc())
        .all()
    )
