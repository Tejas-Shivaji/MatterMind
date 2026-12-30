import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image
from pydantic import BaseModel, Field

from app.config import get_settings
from app.models import Project
from app.security import resolve_storage_path, sanitize_error_message


class _GeminiComponent(BaseModel):
    name: str
    visual_evidence: str
    estimated_role: str


class _GeminiEpistemic(BaseModel):
    visually_observed_details: List[str] = Field(default_factory=list)
    reasonable_interpretations: List[str] = Field(default_factory=list)
    uncertain_or_unverifiable: List[str] = Field(default_factory=list)


class _GeminiAnalyzeSchema(BaseModel):
    object_name: str
    general_description: str
    visible_components: List[_GeminiComponent] = Field(default_factory=list)
    material_observations: List[str] = Field(default_factory=list)
    potential_use_cases: List[str] = Field(default_factory=list)
    epistemic_breakdown: _GeminiEpistemic


class _GeminiAskSchema(BaseModel):
    answer: str
    epistemic_breakdown: _GeminiEpistemic
    confidence_note: str


_SYSTEM_GUARDRAIL = (
    "You are MatterMind Object Intelligence, a rigorous engineering inspection assistant. "
    "Ground every statement strictly in the supplied photographs, 3D mesh metadata, and user annotations. "
    "You MUST separate: (1) visually_observed_details directly visible in images/geometry, "
    "(2) reasonable_interpretations inferred from visible form/function, and "
    "(3) uncertain_or_unverifiable aspects. "
    "NEVER claim exact alloy grades, internal hidden components, chemical composition, or structural load limits "
    "from external photographs alone."
)


def _load_project_images(project: Project, storage_root: Path, max_images: int = 4) -> List[Image.Image]:
    loaded: List[Image.Image] = []
    for img_rec in list(project.images)[:max_images]:
        try:
            path = resolve_storage_path(storage_root, img_rec.file_path)
            if path.is_file():
                with Image.open(path) as im:
                    copy_im = im.convert("RGB")
                    copy_im.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
                    loaded.append(copy_im)
        except Exception:
            continue
    return loaded


def _build_grounded_context(project: Project) -> str:
    meta = project.metadata_json or {}
    dims = meta.get("dimensions_mm") or {}
    nodes = meta.get("component_nodes") or []
    anns = [
        f"- {a.label} ({a.category}, node={a.component_node or 'unassigned'} @ [{a.x:.3f}, {a.y:.3f}, {a.z:.3f}]): {a.description}"
        for a in project.annotations
    ]
    return (
        f"Project Name: {project.name}\n"
        f"Category: {project.category}\n"
        f"Description: {project.description}\n"
        f"Source Type: {project.source_type} (is_demo={project.is_demo})\n"
        f"Uploaded Images Count: {len(project.images)}\n"
        f"Mesh Stats: vertices={meta.get('vertex_count', 'unknown')}, faces={meta.get('face_count', 'unknown')}, "
        f"watertight={meta.get('is_watertight', 'unknown')}\n"
        f"Bounding Box (mm): X={dims.get('width_x', 'n/a')}, Y={dims.get('height_y', 'n/a')}, Z={dims.get('depth_z', 'n/a')}\n"
        f"Named Mesh Nodes: {', '.join(nodes) if nodes else 'None recorded'}\n"
        f"Spatial Annotations:\n" + ("\n".join(anns) if anns else "None placed yet.")
    )


def _deterministic_analyze_fallback(project: Project, reason: str) -> Dict[str, Any]:
    meta = project.metadata_json or {}
    dims = meta.get("dimensions_mm") or {}
    nodes = meta.get("component_nodes") or []
    img_count = len(project.images)

    visible_components = [
        {
            "name": node.replace("_", " "),
            "visual_evidence": f"Recorded as named 3D mesh node '{node}' in project asset geometry.",
            "estimated_role": "Inspect in the 3D Studio viewport or configure GEMINI_API_KEY for multimodal visual role inference.",
        }
        for node in nodes
    ]
    if not visible_components and project.annotations:
        for ann in project.annotations:
            visible_components.append(
                {
                    "name": ann.label,
                    "visual_evidence": f"User annotation at ({ann.x:.3f}, {ann.y:.3f}, {ann.z:.3f}).",
                    "estimated_role": ann.description or ann.category,
                }
            )

    observed = [
        f"Project '{project.name}' holds {img_count} validated source image(s).",
    ]
    if dims:
        observed.append(
            f"3D bounding box spans {dims.get('width_x', '?')} × {dims.get('height_y', '?')} × {dims.get('depth_z', '?')} mm "
            f"with {meta.get('vertex_count', '?')} vertices and {meta.get('face_count', '?')} triangular faces."
        )
    if project.is_demo:
        observed.append("Provenance is explicitly marked as a pre-packaged Demo Sample reference asset.")

    return {
        "ai_available": False,
        "mode": "deterministic_metadata_fallback",
        "model_used": "deterministic-metadata-inspector",
        "object_name": project.name,
        "general_description": (
            project.description
            or f"Engineering digital twin record in category '{project.category}'."
        ),
        "visible_components": visible_components,
        "material_observations": [
            "Surface material composition cannot be inferred without Gemini multimodal vision enabled or physical sensor data."
        ],
        "potential_use_cases": [
            "3D dimensional inspection, spatial annotation tracking, and multi-format CAD/mesh export (GLB/OBJ/PLY)."
        ],
        "epistemic_breakdown": {
            "visually_observed_details": observed,
            "reasonable_interpretations": [
                f"Categorized under '{project.category}' with {len(nodes)} structural mesh part(s)."
            ],
            "uncertain_or_unverifiable": [
                "Multimodal visual classification, surface finish interpretation, and component semantics require GEMINI_API_KEY.",
                "Internal hidden assemblies, exact material alloys, and structural load capacity cannot be verified from surface geometry alone.",
            ],
        },
        "limitation_notice": reason,
    }


def _deterministic_ask_fallback(project: Project, question: str, reason: str) -> Dict[str, Any]:
    meta = project.metadata_json or {}
    dims = meta.get("dimensions_mm") or {}
    nodes = meta.get("component_nodes") or []
    q_lower = question.lower()

    matched_anns = [
        a for a in project.annotations if any(w in (a.label + " " + a.description).lower() for w in q_lower.split() if len(w) > 2)
    ]

    details: List[str] = []
    if dims:
        details.append(
            f"Measured 3D bounding box: {dims.get('width_x', '?')} × {dims.get('height_y', '?')} × {dims.get('depth_z', '?')} mm."
        )
    if nodes:
        details.append(f"Recorded mesh nodes: {', '.join(nodes)}.")
    if matched_anns:
        details.append(
            "Matching annotations: " + "; ".join(f"{a.label}: {a.description}" for a in matched_anns[:4])
        )
    if not details:
        details.append(f"Project contains {len(project.images)} validated image(s) and {len(project.annotations)} annotation(s).")

    answer = (
        f"Gemini multimodal AI is currently unavailable ({reason}), so this response is grounded solely in "
        f"recorded project geometry and metadata for '{project.name}': " + " ".join(details)
    )

    return {
        "ai_available": False,
        "mode": "deterministic_metadata_fallback",
        "model_used": "deterministic-metadata-inspector",
        "question": question,
        "answer": answer,
        "epistemic_breakdown": {
            "visually_observed_details": details,
            "reasonable_interpretations": [],
            "uncertain_or_unverifiable": [
                "Natural-language visual reasoning requires configuring GEMINI_API_KEY on the backend.",
                "Hidden internal structures and exact material composition cannot be determined without physical inspection.",
            ],
        },
        "confidence_note": "Deterministic metadata lookup only (no LLM inference executed).",
        "limitation_notice": reason,
    }


def analyze_project_object(project: Project, storage_root: Path, focus: Optional[str] = None) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.gemini_configured:
        return _deterministic_analyze_fallback(
            project,
            "GEMINI_API_KEY is not configured on the backend server. Showing deterministic geometry & metadata inspection.",
        )

    pil_images = _load_project_images(project, storage_root, max_images=4)
    context_text = _build_grounded_context(project)
    prompt = (
        f"Inspect this physical object / digital twin and return structured JSON.\n"
        f"{context_text}\n"
        f"Focus requested by user: {focus or 'General engineering inspection and component breakdown.'}"
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(timeout=settings.gemini_timeout_sec * 1000),
        )
        contents: List[Any] = [prompt, *pil_images]
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=_SYSTEM_GUARDRAIL,
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=_GeminiAnalyzeSchema,
            ),
        )
        parsed = json.loads(response.text or "{}")
        validated = _GeminiAnalyzeSchema.model_validate(parsed)
        return {
            "ai_available": True,
            "mode": "gemini_multimodal",
            "model_used": settings.gemini_model,
            "object_name": validated.object_name,
            "general_description": validated.general_description,
            "visible_components": [c.model_dump() for c in validated.visible_components],
            "material_observations": validated.material_observations,
            "potential_use_cases": validated.potential_use_cases,
            "epistemic_breakdown": validated.epistemic_breakdown.model_dump(),
            "limitation_notice": None,
        }
    except Exception as exc:
        safe_reason = f"Gemini API request failed ({sanitize_error_message(str(exc))}). Fell back to deterministic metadata view."
        return _deterministic_analyze_fallback(project, safe_reason)


def ask_project_question(project: Project, storage_root: Path, question: str) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.gemini_configured:
        return _deterministic_ask_fallback(
            project,
            question,
            "GEMINI_API_KEY is not configured on the backend server.",
        )

    pil_images = _load_project_images(project, storage_root, max_images=4)
    context_text = _build_grounded_context(project)
    prompt = (
        f"Answer the user's question about this object using ONLY the supplied images, geometry metadata, "
        f"and annotations.\n\n{context_text}\n\nUser Question: {question}"
    )

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(timeout=settings.gemini_timeout_sec * 1000),
        )
        contents: List[Any] = [prompt, *pil_images]
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=_SYSTEM_GUARDRAIL,
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=_GeminiAskSchema,
            ),
        )
        parsed = json.loads(response.text or "{}")
        validated = _GeminiAskSchema.model_validate(parsed)
        return {
            "ai_available": True,
            "mode": "gemini_multimodal",
            "model_used": settings.gemini_model,
            "question": question,
            "answer": validated.answer,
            "epistemic_breakdown": validated.epistemic_breakdown.model_dump(),
            "confidence_note": validated.confidence_note,
            "limitation_notice": None,
        }
    except Exception as exc:
        safe_reason = f"Gemini API request failed ({sanitize_error_message(str(exc))})."
        return _deterministic_ask_fallback(project, question, safe_reason)
