from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    database_ok: bool
    gemini_configured: bool
    reconstruction_engine_available: bool
    timestamp: datetime


class EngineDependencyStatus(BaseModel):
    engine_id: str
    display_name: str
    available: bool
    version: Optional[str] = None
    missing_dependencies: List[str] = Field(default_factory=list)
    supported_export_formats: List[str] = Field(default_factory=list)
    gpu_detected: Optional[bool] = None
    notes: str = ""


class SystemStatusResponse(BaseModel):
    app_name: str
    version: str
    gemini_configured: bool
    gemini_model: str
    reconstruction_engine: EngineDependencyStatus
    cv_dependencies: Dict[str, bool]
    storage_stats: Dict[str, Any]
    limits: Dict[str, int]
    demo_mode_notice: str


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    description: str = Field(default="", max_length=2000)
    category: str = Field(default="General Engineering", max_length=80)


class ProjectImageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    original_filename: str
    mime_type: str
    file_size_bytes: int
    width: int
    height: int
    quality_metrics: Dict[str, Any]
    uploaded_at: datetime
    file_url: str = ""
    thumbnail_url: str = ""


class ProjectReadinessReport(BaseModel):
    ready_for_reconstruction: bool
    readiness_score: int
    image_count: int
    min_required_images: int
    recommended_images: int
    sharp_images_count: int
    average_sharpness: float
    average_keypoints: float
    feature_overlap_score: float
    resolution_consistent: bool
    issues: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)


class ProjectImagesResponse(BaseModel):
    project_id: str
    images: List[ProjectImageRead]
    readiness: ProjectReadinessReport


class ReconstructionJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    engine_name: str
    mode: str
    status: str
    stage: str
    progress: float
    error: Optional[str] = None
    error_code: Optional[str] = None
    logs_json: List[Dict[str, Any]] = Field(default_factory=list)
    output_metadata: Dict[str, Any] = Field(default_factory=dict)
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime


class AnnotationCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=1500)
    category: str = Field(default="component", max_length=48)
    component_node: Optional[str] = Field(default=None, max_length=120)
    x: float
    y: float
    z: float
    normal_x: float = 0.0
    normal_y: float = 1.0
    normal_z: float = 0.0


class AnnotationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    label: str
    description: str
    category: str
    component_node: Optional[str] = None
    x: float
    y: float
    z: float
    normal_x: float
    normal_y: float
    normal_z: float
    created_at: datetime


class AIAnalysisRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    analysis_type: str
    model_used: str
    prompt_question: Optional[str] = None
    structured_result: Dict[str, Any]
    created_at: datetime


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str
    category: str
    status: str
    is_demo: bool
    source_type: str
    model_format: Optional[str] = None
    has_model: bool = False
    thumbnail_url: Optional[str] = None
    model_url: Optional[str] = None
    image_count: int = 0
    annotation_count: int = 0
    metadata_json: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class ProjectDetail(ProjectSummary):
    images: List[ProjectImageRead] = Field(default_factory=list)
    jobs: List[ReconstructionJobRead] = Field(default_factory=list)
    annotations: List[AnnotationRead] = Field(default_factory=list)
    ai_analyses: List[AIAnalysisRead] = Field(default_factory=list)


class ProjectListResponse(BaseModel):
    items: List[ProjectSummary]
    total: int
    page: int
    page_size: int
    stats: Dict[str, int]


class ReconstructRequest(BaseModel):
    mode: Literal["photogrammetry", "sample_demo"] = "photogrammetry"
    sample_asset_key: Literal["turbine", "gearbox"] = "turbine"
    quality_preset: Literal["fast", "balanced", "high"] = "balanced"


class AIAnalyzeRequest(BaseModel):
    project_id: str = Field(..., min_length=1)
    focus: Optional[str] = Field(default=None, max_length=500)


class AIAskRequest(BaseModel):
    project_id: str = Field(..., min_length=1)
    question: str = Field(..., min_length=2, max_length=1500)


class EpistemicFindings(BaseModel):
    visually_observed_details: List[str] = Field(default_factory=list)
    reasonable_interpretations: List[str] = Field(default_factory=list)
    uncertain_or_unverifiable: List[str] = Field(default_factory=list)


class AIAnalyzeResponse(BaseModel):
    analysis_id: str
    project_id: str
    ai_available: bool
    mode: Literal["gemini_multimodal", "deterministic_metadata_fallback"]
    model_used: str
    object_name: str
    general_description: str
    visible_components: List[Dict[str, Any]] = Field(default_factory=list)
    material_observations: List[str] = Field(default_factory=list)
    potential_use_cases: List[str] = Field(default_factory=list)
    epistemic_breakdown: EpistemicFindings
    limitation_notice: Optional[str] = None
    created_at: datetime


class AIAskResponse(BaseModel):
    analysis_id: str
    project_id: str
    ai_available: bool
    mode: Literal["gemini_multimodal", "deterministic_metadata_fallback"]
    model_used: str
    question: str
    answer: str
    epistemic_breakdown: EpistemicFindings
    confidence_note: str
    limitation_notice: Optional[str] = None
    created_at: datetime
