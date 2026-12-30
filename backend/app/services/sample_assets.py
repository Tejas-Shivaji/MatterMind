import math
import shutil
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
import trimesh
from PIL import Image, ImageDraw
from sqlalchemy.orm import Session

from app.models import AIAnalysis, Annotation, Project, ProjectImage, ReconstructionJob
from app.services.image_quality import analyze_single_image, create_thumbnail_bytes


def _color_mesh(mesh: trimesh.Trimesh, rgba: Tuple[int, int, int, int]) -> trimesh.Trimesh:
    face_colors = np.tile(np.array(rgba, dtype=np.uint8), (len(mesh.faces), 1))
    mesh.visual = trimesh.visual.ColorVisuals(mesh=mesh, face_colors=face_colors)
    return mesh


def _build_turbine_parts() -> Tuple[Dict[str, trimesh.Trimesh], Dict[str, Any]]:
    """Build a multi-part Precision Micro-Turbine Rotor Assembly centered at origin."""
    parts: Dict[str, trimesh.Trimesh] = {}

    # 1. Base Mounting Flange + 6 perimeter bolt bosses
    flange = trimesh.creation.cylinder(radius=0.092, height=0.016, sections=48)
    flange.apply_translation([0.0, -0.056, 0.0])
    # Rotate cylinder from Z-axis to Y-axis (trimesh cylinders align along Z by default)
    rot_x = trimesh.transformations.rotation_matrix(math.pi / 2.0, [1, 0, 0])
    flange = trimesh.creation.cylinder(radius=0.092, height=0.016, sections=48)
    flange.apply_transform(rot_x)
    flange.apply_translation([0.0, -0.056, 0.0])

    flange_pieces = [flange]
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0
        boss = trimesh.creation.cylinder(radius=0.009, height=0.022, sections=16)
        boss.apply_transform(rot_x)
        boss.apply_translation([0.074 * math.cos(ang), -0.053, 0.074 * math.sin(ang)])
        flange_pieces.append(boss)
    parts["Base_Mounting_Flange"] = _color_mesh(
        trimesh.util.concatenate(flange_pieces), (52, 61, 76, 255)
    )

    # 2. Stator Shroud Ring (outer annulus around blades)
    shroud_outer = trimesh.creation.annulus(r_min=0.068, r_max=0.078, height=0.044, sections=48)
    shroud_outer.apply_transform(rot_x)
    shroud_outer.apply_translation([0.0, -0.004, 0.0])
    parts["Stator_Shroud_Ring"] = _color_mesh(shroud_outer, (59, 130, 246, 255))

    # 3. Central Drive Spindle
    spindle = trimesh.creation.cylinder(radius=0.014, height=0.118, sections=32)
    spindle.apply_transform(rot_x)
    spindle.apply_translation([0.0, -0.002, 0.0])
    parts["Central_Drive_Spindle"] = _color_mesh(spindle, (176, 188, 206, 255))

    # 4. Impeller Core Hub
    hub = trimesh.creation.cone(radius=0.032, height=0.052, sections=36)
    hub.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2.0, [1, 0, 0]))
    hub.apply_translation([0.0, -0.022, 0.0])
    parts["Impeller_Core_Hub"] = _color_mesh(hub, (94, 108, 128, 255))

    # 5. Aerodynamic Rotor Blades (12 radial pitched blades)
    blades: List[trimesh.Trimesh] = []
    for i in range(12):
        angle = (2.0 * math.pi * i) / 12.0
        blade = trimesh.creation.box(extents=[0.036, 0.028, 0.0045])
        pitch = trimesh.transformations.rotation_matrix(0.45, [1, 0, 0])
        yaw = trimesh.transformations.rotation_matrix(angle, [0, 1, 0])
        blade.apply_transform(pitch)
        blade.apply_translation([0.043, -0.004, 0.0])
        blade.apply_transform(yaw)
        blades.append(blade)
    parts["Aerodynamic_Rotor_Blades"] = _color_mesh(
        trimesh.util.concatenate(blades), (139, 92, 246, 255)
    )

    # 6. Telemetry Sensor Cap (hexagonal cap on top of spindle)
    cap = trimesh.creation.cylinder(radius=0.022, height=0.018, sections=6)
    cap.apply_transform(rot_x)
    cap.apply_translation([0.0, 0.062, 0.0])
    parts["Telemetry_Sensor_Cap"] = _color_mesh(cap, (226, 180, 72, 255))

    # Center entire assembly around bounding box midpoint
    combined = trimesh.util.concatenate(list(parts.values()))
    center_offset = -combined.bounding_box.centroid
    for mesh in parts.values():
        mesh.apply_translation(center_offset)

    meta = {
        "sample_key": "turbine",
        "title": "Precision Micro-Turbine Assembly (Demo Sample)",
        "category": "Aerospace & Turbomachinery",
        "description": (
            "Pre-packaged reference 3D digital twin showcasing a multi-part micro-turbine rotor "
            "with mounting flange, stator shroud, pitched rotor blades, and telemetry cap."
        ),
        "annotations": [
            {
                "label": "Aerodynamic Rotor Blades",
                "description": "12-blade pitched radial impeller array housed inside the stator ring.",
                "category": "component",
                "component_node": "Aerodynamic_Rotor_Blades",
                "offset": [0.048, 0.004, 0.012],
            },
            {
                "label": "Stator Shroud Ring",
                "description": "Annular outer containment collar shielding rotating blade tips.",
                "category": "structural",
                "component_node": "Stator_Shroud_Ring",
                "offset": [-0.073, 0.002, 0.015],
            },
            {
                "label": "Base Mounting Flange",
                "description": "Six-bolt circular mounting flange providing axial seating.",
                "category": "fastener",
                "component_node": "Base_Mounting_Flange",
                "offset": [0.074, -0.046, 0.0],
            },
            {
                "label": "Telemetry Sensor Cap",
                "description": "Hexagonal top cap aligned with the central drive spindle axis.",
                "category": "sensor",
                "component_node": "Telemetry_Sensor_Cap",
                "offset": [0.0, 0.066, 0.012],
            },
        ],
    }
    return parts, meta


def _build_gearbox_parts() -> Tuple[Dict[str, trimesh.Trimesh], Dict[str, Any]]:
    """Build a multi-part Coaxial Planetary Gear Carrier centered at origin."""
    parts: Dict[str, trimesh.Trimesh] = {}
    rot_x = trimesh.transformations.rotation_matrix(math.pi / 2.0, [1, 0, 0])

    base = trimesh.creation.cylinder(radius=0.085, height=0.016, sections=48)
    base.apply_transform(rot_x)
    base.apply_translation([0.0, -0.036, 0.0])
    parts["Carrier_Base_Plate"] = _color_mesh(base, (58, 68, 84, 255))

    ring = trimesh.creation.annulus(r_min=0.072, r_max=0.084, height=0.042, sections=48)
    ring.apply_transform(rot_x)
    ring.apply_translation([0.0, -0.006, 0.0])
    parts["Ring_Housing_Collar"] = _color_mesh(ring, (59, 130, 246, 255))

    sun = trimesh.creation.cylinder(radius=0.022, height=0.056, sections=14)
    sun.apply_transform(rot_x)
    sun.apply_translation([0.0, 0.0, 0.0])
    parts["Sun_Gear_Core"] = _color_mesh(sun, (226, 180, 72, 255))

    planets: List[trimesh.Trimesh] = []
    for i in range(3):
        ang = (2.0 * math.pi * i) / 3.0
        pg = trimesh.creation.cylinder(radius=0.018, height=0.034, sections=12)
        pg.apply_transform(rot_x)
        pg.apply_translation([0.046 * math.cos(ang), -0.004, 0.046 * math.sin(ang)])
        planets.append(pg)
    parts["Planet_Gears_Triad"] = _color_mesh(trimesh.util.concatenate(planets), (139, 92, 246, 255))

    boss = trimesh.creation.cylinder(radius=0.028, height=0.024, sections=24)
    boss.apply_transform(rot_x)
    boss.apply_translation([0.0, 0.036, 0.0])
    parts["Output_Coupling_Boss"] = _color_mesh(boss, (164, 178, 198, 255))

    combined = trimesh.util.concatenate(list(parts.values()))
    center_offset = -combined.bounding_box.centroid
    for mesh in parts.values():
        mesh.apply_translation(center_offset)

    meta = {
        "sample_key": "gearbox",
        "title": "Coaxial Planetary Gear Carrier (Demo Sample)",
        "category": "Mechanical Transmission",
        "description": (
            "Pre-packaged reference 3D model representing a planetary gear carrier with "
            "sun gear, three planet gears, outer ring housing, and output coupling boss."
        ),
        "annotations": [
            {
                "label": "Sun Gear Core",
                "description": "Central spur shaft driving the three radially balanced planet gears.",
                "category": "component",
                "component_node": "Sun_Gear_Core",
                "offset": [0.0, 0.02, 0.018],
            },
            {
                "label": "Planet Gears Triad",
                "description": "Three symmetric intermediate gears transferring torque inside the ring.",
                "category": "component",
                "component_node": "Planet_Gears_Triad",
                "offset": [0.046, 0.01, 0.0],
            },
        ],
    }
    return parts, meta


def render_mesh_view_png(
    parts: Dict[str, trimesh.Trimesh],
    yaw_deg: float = 35.0,
    pitch_deg: float = 24.0,
    width: int = 640,
    height: int = 480,
) -> bytes:
    """Render a deterministic shaded 3D isometric/orthographic PNG directly from mesh faces."""
    img = Image.new("RGB", (width, height), (12, 16, 24))
    draw = ImageDraw.Draw(img)

    # Subtle engineering horizon grid lines
    for gx in range(0, width, 40):
        draw.line([(gx, 0), (gx, height)], fill=(20, 26, 38), width=1)
    for gy in range(0, height, 40):
        draw.line([(0, gy), (width, gy)], fill=(20, 26, 38), width=1)

    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    rot_y = np.array(
        [[math.cos(yaw), 0.0, math.sin(yaw)], [0.0, 1.0, 0.0], [-math.sin(yaw), 0.0, math.cos(yaw)]]
    )
    rot_x = np.array(
        [[1.0, 0.0, 0.0], [0.0, math.cos(pitch), -math.sin(pitch)], [0.0, math.sin(pitch), math.cos(pitch)]]
    )
    rot = rot_x @ rot_y
    light_dir = np.array([0.45, 0.78, 0.43])
    light_dir /= np.linalg.norm(light_dir)

    all_polys: List[Tuple[float, List[Tuple[float, float]], Tuple[int, int, int]]] = []

    combined_verts = np.vstack([m.vertices for m in parts.values()])
    max_radius = float(np.max(np.linalg.norm(combined_verts, axis=1))) or 0.1
    scale = (min(width, height) * 0.36) / max_radius

    for mesh in parts.values():
        verts_rot = (rot @ mesh.vertices.T).T
        normals_rot = (rot @ mesh.face_normals.T).T
        face_colors = (
            mesh.visual.face_colors[:, :3]
            if hasattr(mesh.visual, "face_colors") and mesh.visual.face_colors is not None
            else np.full((len(mesh.faces), 3), 160, dtype=np.uint8)
        )

        for f_idx, face in enumerate(mesh.faces):
            n = normals_rot[f_idx]
            if n[2] < -0.1:
                continue
            tri = verts_rot[face]
            depth = float(np.mean(tri[:, 2]))
            intensity = max(0.24, min(1.1, 0.32 + 0.75 * max(0.0, float(np.dot(n, light_dir)))))
            base_c = face_colors[f_idx]
            shaded = (
                min(255, int(base_c[0] * intensity)),
                min(255, int(base_c[1] * intensity)),
                min(255, int(base_c[2] * intensity)),
            )
            pts = [
                (width * 0.5 + float(tri[k, 0]) * scale, height * 0.52 - float(tri[k, 1]) * scale)
                for k in range(3)
            ]
            all_polys.append((depth, pts, shaded))

    all_polys.sort(key=lambda item: item[0])
    for _, pts, color in all_polys:
        draw.polygon(pts, fill=color)

    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_sample_bundle(storage_root: Path, sample_key: str) -> Dict[str, Any]:
    """Generate and cache GLB, OBJ, PLY, and preview PNG files for a built-in reference asset."""
    builders = {"turbine": _build_turbine_parts, "gearbox": _build_gearbox_parts}
    if sample_key not in builders:
        raise ValueError(f"Unknown sample asset key: {sample_key}")

    parts, meta = builders[sample_key]()
    sample_dir = storage_root / "samples" / sample_key
    sample_dir.mkdir(parents=True, exist_ok=True)

    glb_path = sample_dir / "model.glb"
    obj_path = sample_dir / "model.obj"
    ply_path = sample_dir / "model.ply"
    preview_path = sample_dir / "preview.png"

    scene = trimesh.Scene()
    for node_name, mesh in parts.items():
        scene.add_geometry(mesh, node_name=node_name, geom_name=node_name)

    combined = trimesh.util.concatenate(list(parts.values()))

    if not glb_path.is_file():
        glb_path.write_bytes(scene.export(file_type="glb"))
    if not obj_path.is_file():
        obj_path.write_text(combined.export(file_type="obj"), encoding="utf-8")
    if not ply_path.is_file():
        ply_path.write_bytes(combined.export(file_type="ply"))
    if not preview_path.is_file():
        preview_path.write_bytes(render_mesh_view_png(parts))

    extents_m = combined.extents.tolist()
    model_metadata = {
        "source": "demo_sample",
        "sample_key": sample_key,
        "demo_notice": (
            "Pre-packaged reference 3D asset for interactive studio evaluation. "
            "Not reconstructed from user photographs."
        ),
        "vertex_count": int(len(combined.vertices)),
        "face_count": int(len(combined.faces)),
        "component_nodes": list(parts.keys()),
        "dimensions_mm": {
            "width_x": round(float(extents_m[0]) * 1000.0, 2),
            "height_y": round(float(extents_m[1]) * 1000.0, 2),
            "depth_z": round(float(extents_m[2]) * 1000.0, 2),
        },
        "is_watertight": bool(combined.is_watertight),
        "available_formats": ["glb", "obj", "ply"],
    }

    return {
        "parts": parts,
        "meta": meta,
        "glb_path": glb_path,
        "obj_path": obj_path,
        "ply_path": ply_path,
        "preview_path": preview_path,
        "model_metadata": model_metadata,
    }


def _create_demo_project_record(
    db: Session, storage_root: Path, sample_key: str, with_reference_views: bool = True
) -> Project:
    bundle = generate_sample_bundle(storage_root, sample_key)
    meta = bundle["meta"]
    parts = bundle["parts"]

    project = Project(
        name=meta["title"],
        description=meta["description"],
        category=meta["category"],
        status="completed",
        is_demo=True,
        source_type="demo_sample",
        model_format="glb",
        metadata_json=bundle["model_metadata"],
    )
    db.add(project)
    db.flush()

    proj_dir = storage_root / "projects" / project.id
    models_dir = proj_dir / "models"
    images_dir = proj_dir / "images"
    thumbs_dir = proj_dir / "thumbnails"
    models_dir.mkdir(parents=True, exist_ok=True)
    images_dir.mkdir(parents=True, exist_ok=True)
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    shutil.copy2(bundle["glb_path"], models_dir / "model.glb")
    shutil.copy2(bundle["obj_path"], models_dir / "model.obj")
    shutil.copy2(bundle["ply_path"], models_dir / "model.ply")
    shutil.copy2(bundle["preview_path"], thumbs_dir / "project_preview.png")

    project.model_path = f"projects/{project.id}/models/model.glb"
    project.thumbnail_path = f"projects/{project.id}/thumbnails/project_preview.png"

    if with_reference_views:
        angles = [(25.0, 22.0, "front_iso"), (115.0, 22.0, "side_iso"), (205.0, 24.0, "rear_iso"), (295.0, 20.0, "quarter_iso")]
        for yaw, pitch, tag in angles:
            png_bytes = render_mesh_view_png(parts, yaw_deg=yaw, pitch_deg=pitch, width=640, height=480)
            pil_img = Image.open(BytesIO(png_bytes)).convert("RGB")
            metrics = analyze_single_image(pil_img)
            img_rel = f"projects/{project.id}/images/sample_{tag}.png"
            thumb_rel = f"projects/{project.id}/thumbnails/sample_{tag}.jpg"
            (storage_root / img_rel).write_bytes(png_bytes)
            (storage_root / thumb_rel).write_bytes(create_thumbnail_bytes(pil_img))
            db.add(
                ProjectImage(
                    project_id=project.id,
                    file_path=img_rel,
                    thumbnail_path=thumb_rel,
                    original_filename=f"{sample_key}_{tag}.png",
                    mime_type="image/png",
                    file_size_bytes=len(png_bytes),
                    width=640,
                    height=480,
                    quality_metrics=metrics,
                )
            )

    now = datetime.now(timezone.utc)
    db.add(
        ReconstructionJob(
            project_id=project.id,
            engine_name="demo_sample_library",
            mode="sample_demo",
            status="completed",
            stage="completed",
            progress=100.0,
            logs_json=[
                {
                    "timestamp": now.isoformat(),
                    "stage": "sample_attach",
                    "level": "info",
                    "message": "Loaded pre-built reference CAD sample asset (Demo Mode — not generated from live photogrammetry).",
                }
            ],
            output_metadata=bundle["model_metadata"],
            started_at=now,
            completed_at=now,
        )
    )

    for ann in meta["annotations"]:
        node_name = ann["component_node"]
        node_mesh = parts.get(node_name)
        if node_mesh is not None:
            centroid = node_mesh.bounding_box.centroid.tolist()
            # Use offset near actual component centroid
            x, y, z = ann["offset"]
            # Blend slightly toward centroid so marker is guaranteed to hug the part
            px = round((centroid[0] + x) * 0.5, 5)
            py = round((centroid[1] + y) * 0.5, 5)
            pz = round((centroid[2] + z) * 0.5, 5)
        else:
            px, py, pz = ann["offset"]

        db.add(
            Annotation(
                project_id=project.id,
                label=ann["label"],
                description=ann["description"],
                category=ann["category"],
                component_node=node_name,
                x=px,
                y=py,
                z=pz,
                normal_x=0.0,
                normal_y=1.0,
                normal_z=0.0,
            )
        )

    db.add(
        AIAnalysis(
            project_id=project.id,
            analysis_type="metadata_fallback",
            model_used="deterministic-geometry-inspector",
            structured_result={
                "object_name": meta["title"],
                "general_description": meta["description"],
                "note": "Initial geometric inspection generated from sample 3D mesh topology.",
            },
        )
    )

    db.commit()
    db.refresh(project)
    return project


def ensure_demo_data(db: Session, storage_root: Path, force_restore: bool = False) -> List[Project]:
    """Generate sample GLB/OBJ/PLY assets on disk and seed demo projects if DB is empty or restored."""
    generate_sample_bundle(storage_root, "turbine")
    generate_sample_bundle(storage_root, "gearbox")

    existing_count = db.query(Project).count()
    if existing_count > 0 and not force_restore:
        return []

    existing_demo_keys = {
        (p.metadata_json or {}).get("sample_key")
        for p in db.query(Project).filter(Project.is_demo.is_(True)).all()
    }

    created: List[Project] = []
    if "turbine" not in existing_demo_keys:
        created.append(_create_demo_project_record(db, storage_root, "turbine", with_reference_views=True))
    if "gearbox" not in existing_demo_keys:
        created.append(_create_demo_project_record(db, storage_root, "gearbox", with_reference_views=True))
    return created
