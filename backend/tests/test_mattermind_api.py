from io import BytesIO
import json
from types import SimpleNamespace

import numpy as np
from PIL import Image, ImageDraw


def _make_textured_image_bytes(
    width: int = 320,
    height: int = 240,
    fmt: str = "JPEG",
    shift_x: int = 0,
) -> bytes:
    """Create a synthetic textured image with sharp geometric features for OpenCV ORB/Laplacian checks."""
    img = Image.new("RGB", (width, height), (28, 34, 48))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(42)
    for idx in range(28):
        x0 = int(rng.integers(20, width - 80)) + shift_x
        y0 = int(rng.integers(20, height - 80))
        x1 = x0 + int(rng.integers(20, 60))
        y1 = y0 + int(rng.integers(20, 60))
        color = (int(rng.integers(90, 250)), int(rng.integers(90, 250)), int(rng.integers(90, 250)))
        if idx % 2 == 0:
            draw.rectangle([x0, y0, x1, y1], outline=color, width=3)
        else:
            draw.ellipse([x0, y0, x1, y1], fill=color)
    buf = BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_health_and_system_status(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database_ok"] is True
    assert body["gemini_configured"] is False
    assert body["reconstruction_engine_available"] is False

    sys_res = client.get("/api/system/status")
    assert sys_res.status_code == 200
    sys_body = sys_res.json()
    assert sys_body["reconstruction_engine"]["available"] is False
    assert len(sys_body["reconstruction_engine"]["missing_dependencies"]) >= 1
    assert sys_body["cv_dependencies"]["opencv"] is True
    assert sys_body["cv_dependencies"]["trimesh"] is True
    assert "GEMINI_API_KEY" not in json.dumps(sys_body)


def test_demo_samples_seeded_and_valid_glb_served(client):
    res = client.get("/api/projects")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] >= 2
    demo = next(p for p in data["items"] if p["is_demo"] is True)
    assert demo["source_type"] == "demo_sample"
    assert demo["has_model"] is True

    # Verify GLB binary magic header ('glTF')
    glb_res = client.get(f"/api/projects/{demo['id']}/model")
    assert glb_res.status_code == 200
    assert glb_res.content[:4] == b"glTF"

    # Verify OBJ & PLY export endpoints
    obj_res = client.get(f"/api/projects/{demo['id']}/export?format=obj")
    assert obj_res.status_code == 200
    assert "v " in obj_res.text

    ply_res = client.get(f"/api/projects/{demo['id']}/export?format=ply")
    assert ply_res.status_code == 200
    assert ply_res.content.startswith(b"ply")

    # Verify sample endpoint for landing showcase
    sample_res = client.get("/api/samples/turbine/model.glb")
    assert sample_res.status_code == 200
    assert sample_res.content[:4] == b"glTF"


def test_project_crud_lifecycle(client):
    create_res = client.post(
        "/api/projects",
        json={
            "name": "CNC Aluminum Bracket",
            "description": "Multi-angle inspection scan of milled bracket.",
            "category": "Aerospace Hardware",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    pid = created["id"]
    assert created["is_demo"] is False
    assert created["status"] == "draft"
    assert created["has_model"] is False

    get_res = client.get(f"/api/projects/{pid}")
    assert get_res.status_code == 200
    assert get_res.json()["name"] == "CNC Aluminum Bracket"

    del_res = client.delete(f"/api/projects/{pid}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    missing_res = client.get(f"/api/projects/{pid}")
    assert missing_res.status_code == 404


def test_upload_validation_and_invalid_file_rejection(client):
    pid = client.post("/api/projects", json={"name": "Upload Validation Test"}).json()["id"]

    # Reject disguised text file claiming .jpg extension
    bad_jpg = client.post(
        f"/api/projects/{pid}/images",
        files=[("files", ("fake.jpg", b"not-an-image-payload-123456", "image/jpeg"))],
    )
    assert bad_jpg.status_code == 400

    # Reject unsupported extension
    bad_txt = client.post(
        f"/api/projects/{pid}/images",
        files=[("files", ("notes.txt", b"hello world", "text/plain"))],
    )
    assert bad_txt.status_code == 400

    # Reject undersized image (<64px)
    tiny_buf = BytesIO()
    Image.new("RGB", (32, 32), (10, 20, 30)).save(tiny_buf, format="PNG")
    bad_tiny = client.post(
        f"/api/projects/{pid}/images",
        files=[("files", ("tiny.png", tiny_buf.getvalue(), "image/png"))],
    )
    assert bad_tiny.status_code == 400

    # Reject oversized file (> 1MB configured in test fixture)
    oversized = client.post(
        f"/api/projects/{pid}/images",
        files=[("files", ("huge.jpg", b"\xff\xd8\xff" + b"0" * (1_200_000), "image/jpeg"))],
    )
    assert oversized.status_code == 413

    # Upload 3 valid textured images
    files = [
        ("files", ("angle_01.jpg", _make_textured_image_bytes(320, 240, "JPEG", shift_x=0), "image/jpeg")),
        ("files", ("angle_02.png", _make_textured_image_bytes(320, 240, "PNG", shift_x=4), "image/png")),
        ("files", ("angle_03.jpg", _make_textured_image_bytes(320, 240, "JPEG", shift_x=8), "image/jpeg")),
    ]
    ok_res = client.post(f"/api/projects/{pid}/images", files=files)
    assert ok_res.status_code == 201
    payload = ok_res.json()
    assert len(payload["images"]) == 3
    assert payload["readiness"]["image_count"] == 3
    assert payload["readiness"]["ready_for_reconstruction"] is True
    assert payload["images"][0]["quality_metrics"]["sharpness_score"] > 0

    # Verify thumbnail endpoint works and deleting one image updates readiness
    img_id = payload["images"][0]["id"]
    thumb_res = client.get(f"/api/projects/{pid}/images/{img_id}/thumbnail")
    assert thumb_res.status_code == 200
    assert thumb_res.content[:3] == b"\xff\xd8\xff"

    del_img = client.delete(f"/api/projects/{pid}/images/{img_id}")
    assert del_img.status_code == 200
    assert del_img.json()["readiness"]["image_count"] == 2
    assert del_img.json()["readiness"]["ready_for_reconstruction"] is False


def test_reconstruction_honest_unavailable_and_sample_demo_workflow(client):
    pid = client.post("/api/projects", json={"name": "Turbine Field Capture"}).json()["id"]

    # Attempt reconstruction with < 3 images -> must fail validation honestly
    job_under = client.post(
        f"/api/projects/{pid}/reconstruct",
        json={"mode": "photogrammetry", "quality_preset": "balanced"},
    )
    assert job_under.status_code == 202
    job_id_under = job_under.json()["id"]
    job_status_under = client.get(f"/api/jobs/{job_id_under}").json()
    assert job_status_under["status"] == "failed"
    assert job_status_under["error_code"] == "MINIMUM_IMAGES_NOT_MET"

    # Upload 3 valid images
    files = [
        ("files", (f"view_{i}.jpg", _make_textured_image_bytes(320, 240, "JPEG", shift_x=i * 3), "image/jpeg"))
        for i in range(3)
    ]
    assert client.post(f"/api/projects/{pid}/images", files=files).status_code == 201

    # Attempt photogrammetry when COLMAP is missing -> must fail explicitly without fabricating a 3D model
    job_missing = client.post(
        f"/api/projects/{pid}/reconstruct",
        json={"mode": "photogrammetry", "quality_preset": "balanced"},
    )
    assert job_missing.status_code == 202
    job_data = client.get(f"/api/jobs/{job_missing.json()['id']}").json()
    assert job_data["status"] == "failed"
    assert job_data["error_code"] == "RECONSTRUCTION_ENGINE_UNAVAILABLE"
    assert "COLMAP" in job_data["error"]
    assert client.get(f"/api/projects/{pid}/model").status_code == 404

    # Explicit Demo Sample attachment -> must succeed AND label project explicitly as demo
    demo_job = client.post(
        f"/api/projects/{pid}/reconstruct",
        json={"mode": "sample_demo", "sample_asset_key": "gearbox"},
    )
    assert demo_job.status_code == 202
    demo_status = client.get(f"/api/jobs/{demo_job.json()['id']}").json()
    assert demo_status["status"] == "completed"

    proj_after = client.get(f"/api/projects/{pid}").json()
    assert proj_after["is_demo"] is True
    assert proj_after["source_type"] == "demo_sample"
    assert proj_after["has_model"] is True


def test_annotations_crud(client):
    demo_id = client.get("/api/projects").json()["items"][0]["id"]

    create_ann = client.post(
        f"/api/projects/{demo_id}/annotations",
        json={
            "label": "Blade Tip Clearance Point",
            "description": "Inspect radial clearance to shroud wall.",
            "category": "measurement",
            "component_node": "Aerodynamic_Rotor_Blades",
            "x": 0.042,
            "y": 0.005,
            "z": -0.011,
        },
    )
    assert create_ann.status_code == 201
    ann = create_ann.json()
    assert ann["label"] == "Blade Tip Clearance Point"

    list_res = client.get(f"/api/projects/{demo_id}/annotations")
    assert list_res.status_code == 200
    assert any(item["id"] == ann["id"] for item in list_res.json())

    del_res = client.delete(f"/api/annotations/{ann['id']}")
    assert del_res.status_code == 200
    list_after = client.get(f"/api/projects/{demo_id}/annotations").json()
    assert all(item["id"] != ann["id"] for item in list_after)


def test_ai_unconfigured_fallback_and_mocked_gemini(client, monkeypatch):
    demo_id = client.get("/api/projects").json()["items"][0]["id"]

    # 1. Without GEMINI_API_KEY: honest deterministic fallback, never claims AI succeeded
    analyze_res = client.post("/api/ai/analyze", json={"project_id": demo_id, "focus": "Inspect blades"})
    assert analyze_res.status_code == 200
    analyze_body = analyze_res.json()
    assert analyze_body["ai_available"] is False
    assert analyze_body["mode"] == "deterministic_metadata_fallback"
    assert "GEMINI_API_KEY" in (analyze_body["limitation_notice"] or "")

    ask_res = client.post("/api/ai/ask", json={"project_id": demo_id, "question": "What are the dimensions?"})
    assert ask_res.status_code == 200
    ask_body = ask_res.json()
    assert ask_body["ai_available"] is False
    assert ask_body["mode"] == "deterministic_metadata_fallback"

    # 2. With GEMINI_API_KEY configured & mocked google-genai SDK response
    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key-for-mocked-unit-test")
    import app.config as config_mod
    config_mod.get_settings.cache_clear()

    class _FakeModels:
        def generate_content(self, model, contents, config):
            schema_cls = config.response_schema
            if schema_cls.__name__ == "_GeminiAnalyzeSchema":
                payload = {
                    "object_name": "Micro-Turbine Rotor Assembly",
                    "general_description": "Multi-part rotary turbine assembly with shrouded blades.",
                    "visible_components": [
                        {
                            "name": "Aerodynamic Rotor Blades",
                            "visual_evidence": "Twelve radially pitched violet blades inside outer shroud.",
                            "estimated_role": "Fluid momentum transfer rotor.",
                        }
                    ],
                    "material_observations": ["Matte dark-gray flange and anodized blue shroud appearance."],
                    "potential_use_cases": ["CAD clearance review and digital twin component tagging."],
                    "epistemic_breakdown": {
                        "visually_observed_details": ["12 radial blades inside circular shroud ring."],
                        "reasonable_interpretations": ["Designed for axial or mixed-flow rotation."],
                        "uncertain_or_unverifiable": ["Exact metal alloy or internal bearing geometry cannot be seen."],
                    },
                }
            else:
                payload = {
                    "answer": "Based on the visible geometry, there are twelve pitched blades inside the shroud.",
                    "epistemic_breakdown": {
                        "visually_observed_details": ["12 distinct radial blade surfaces visible."],
                        "reasonable_interpretations": ["Symmetric impeller stage."],
                        "uncertain_or_unverifiable": ["Operating RPM rating cannot be inferred visually."],
                    },
                    "confidence_note": "Grounded in orthographic renders and mesh metadata.",
                }
            return SimpleNamespace(text=json.dumps(payload))

    class _FakeClient:
        def __init__(self, api_key, http_options=None):
            self.models = _FakeModels()

    import google.genai as genai_mod
    monkeypatch.setattr(genai_mod, "Client", _FakeClient)

    ai_ok = client.post("/api/ai/analyze", json={"project_id": demo_id})
    assert ai_ok.status_code == 200
    ai_ok_body = ai_ok.json()
    assert ai_ok_body["ai_available"] is True
    assert ai_ok_body["mode"] == "gemini_multimodal"
    assert len(ai_ok_body["epistemic_breakdown"]["uncertain_or_unverifiable"]) >= 1

    ask_ok = client.post("/api/ai/ask", json={"project_id": demo_id, "question": "How many blades are visible?"})
    assert ask_ok.status_code == 200
    assert ask_ok.json()["ai_available"] is True
    assert "twelve" in ask_ok.json()["answer"].lower()
