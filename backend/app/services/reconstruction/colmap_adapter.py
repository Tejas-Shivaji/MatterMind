import importlib.util
import shutil
import subprocess
from pathlib import Path
from typing import List, Optional

import numpy as np
import trimesh

from app.config import get_settings
from app.security import sanitize_error_message
from app.services.reconstruction.base import (
    EngineStatus,
    ProgressCallback,
    ReconstructionAdapter,
    ReconstructionOutput,
)


def _probe_nvidia_gpu() -> Optional[bool]:
    nvidia_smi = shutil.which("nvidia-smi")
    if not nvidia_smi:
        return False
    try:
        proc = subprocess.run(
            [nvidia_smi, "--query-gpu=name", "--format=csv,noheader"],
            shell=False,
            capture_output=True,
            text=True,
            timeout=3,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return True
        return None
    except Exception:
        return None


class ColmapPhotogrammetryAdapter(ReconstructionAdapter):
    """Genuine COLMAP Structure-from-Motion + surface triangulation adapter."""

    engine_id = "colmap"
    display_name = "COLMAP SfM Photogrammetry Engine"

    def _resolve_colmap_bin(self) -> Optional[str]:
        settings = get_settings()
        configured = (settings.colmap_bin or "colmap").strip()
        if not configured:
            return None
        resolved = shutil.which(configured)
        if resolved:
            return resolved
        candidate = Path(configured)
        if candidate.is_file():
            return str(candidate.resolve())
        return None

    def detect_status(self) -> EngineStatus:
        colmap_path = self._resolve_colmap_bin()
        open3d_installed = importlib.util.find_spec("open3d") is not None
        gpu_detected = _probe_nvidia_gpu()

        if not colmap_path:
            return EngineStatus(
                engine_id=self.engine_id,
                display_name=self.display_name,
                available=False,
                version=None,
                missing_dependencies=[
                    "COLMAP CLI binary ('colmap') not found on PATH or via COLMAP_BIN."
                ],
                supported_export_formats=["glb", "obj", "ply"],
                gpu_detected=gpu_detected,
                notes=(
                    "Install COLMAP and set COLMAP_BIN (or add to PATH) to run live multi-view "
                    "photogrammetry. Without COLMAP, image validation and Demo Sample workflows "
                    "remain fully operational."
                ),
            )

        version_str: Optional[str] = None
        try:
            proc = subprocess.run(
                [colmap_path, "-h"],
                shell=False,
                capture_output=True,
                text=True,
                timeout=5,
            )
            first_line = (proc.stdout or proc.stderr or "").strip().splitlines()
            if first_line:
                version_str = first_line[0][:80]
        except Exception as exc:
            return EngineStatus(
                engine_id=self.engine_id,
                display_name=self.display_name,
                available=False,
                missing_dependencies=[
                    f"COLMAP binary failed health check: {sanitize_error_message(str(exc))}"
                ],
                gpu_detected=gpu_detected,
            )

        notes = "COLMAP CLI ready for Structure-from-Motion reconstruction."
        if not open3d_installed:
            notes += " (Using SciPy/Trimesh surface extraction; install open3d for Poisson meshing.)"

        return EngineStatus(
            engine_id=self.engine_id,
            display_name=self.display_name,
            available=True,
            version=version_str or "COLMAP CLI",
            missing_dependencies=[],
            supported_export_formats=["glb", "obj", "ply"],
            gpu_detected=gpu_detected,
            notes=notes,
        )

    def _run_colmap_step(self, args: List[str], timeout_sec: int, cwd: Path) -> None:
        proc = subprocess.run(
            args,
            cwd=str(cwd),
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout_sec,
        )
        if proc.returncode != 0:
            err_tail = (proc.stderr or proc.stdout or "Unknown COLMAP failure")[-400:]
            raise RuntimeError(f"COLMAP step '{args[1]}' failed: {sanitize_error_message(err_tail)}")

    def reconstruct(
        self,
        workspace_dir: Path,
        image_paths: List[Path],
        quality_preset: str,
        progress_cb: ProgressCallback,
    ) -> ReconstructionOutput:
        status = self.detect_status()
        if not status.available:
            raise RuntimeError(
                "COLMAP reconstruction engine is unavailable: "
                + "; ".join(status.missing_dependencies)
            )

        colmap_bin = self._resolve_colmap_bin()
        assert colmap_bin is not None
        settings = get_settings()
        timeout_sec = max(60, settings.reconstruction_timeout_sec)

        images_dir = workspace_dir / "input_images"
        sparse_dir = workspace_dir / "sparse"
        output_dir = workspace_dir / "output"
        images_dir.mkdir(parents=True, exist_ok=True)
        sparse_dir.mkdir(parents=True, exist_ok=True)
        output_dir.mkdir(parents=True, exist_ok=True)
        db_path = workspace_dir / "database.db"

        for idx, src in enumerate(image_paths):
            dst = images_dir / f"frame_{idx:04d}{src.suffix.lower()}"
            shutil.copy2(src, dst)

        use_gpu = "1" if status.gpu_detected else "0"
        max_features = "4096" if quality_preset == "fast" else ("12288" if quality_preset == "high" else "8192")

        progress_cb("feature_extraction", 28.0, f"Extracting SIFT features across {len(image_paths)} images...")
        self._run_colmap_step(
            [
                colmap_bin,
                "feature_extractor",
                "--database_path",
                str(db_path),
                "--image_path",
                str(images_dir),
                "--ImageReader.single_camera",
                "1",
                "--SiftExtraction.use_gpu",
                use_gpu,
                "--SiftExtraction.max_num_features",
                max_features,
            ],
            timeout_sec=timeout_sec,
            cwd=workspace_dir,
        )

        progress_cb("feature_matching", 48.0, "Matching multi-view keypoints via COLMAP exhaustive matcher...")
        self._run_colmap_step(
            [
                colmap_bin,
                "exhaustive_matcher",
                "--database_path",
                str(db_path),
                "--SiftMatching.use_gpu",
                use_gpu,
            ],
            timeout_sec=timeout_sec,
            cwd=workspace_dir,
        )

        progress_cb("sparse_sfm", 68.0, "Solving camera poses and 3D point cloud via COLMAP mapper...")
        self._run_colmap_step(
            [
                colmap_bin,
                "mapper",
                "--database_path",
                str(db_path),
                "--image_path",
                str(images_dir),
                "--output_path",
                str(sparse_dir),
            ],
            timeout_sec=timeout_sec,
            cwd=workspace_dir,
        )

        model_subdirs = sorted([p for p in sparse_dir.iterdir() if p.is_dir()])
        if not model_subdirs:
            raise RuntimeError(
                "COLMAP mapper could not register enough overlapping camera views to produce a 3D model."
            )

        raw_ply = output_dir / "sparse_points.ply"
        progress_cb("mesh_conversion", 84.0, "Converting reconstructed 3D geometry to GLB/OBJ/PLY assets...")
        self._run_colmap_step(
            [
                colmap_bin,
                "model_converter",
                "--input_path",
                str(model_subdirs[0]),
                "--output_path",
                str(raw_ply),
                "--output_type",
                "PLY",
            ],
            timeout_sec=timeout_sec,
            cwd=workspace_dir,
        )

        geom = trimesh.load(raw_ply)
        points = np.asarray(geom.vertices)
        if len(points) < 4:
            raise RuntimeError("Reconstructed point cloud contained fewer than 4 points.")

        points = points - points.mean(axis=0)
        max_extent = float(np.max(np.ptp(points, axis=0))) or 1.0
        if max_extent > 5.0:
            points = points * (0.25 / max_extent)

        mesh: trimesh.Trimesh
        if importlib.util.find_spec("open3d") is not None:
            import open3d as o3d  # type: ignore

            pcd = o3d.geometry.PointCloud()
            pcd.points = o3d.utility.Vector3dVector(points)
            pcd.estimate_normals()
            o3d_mesh, _ = o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(pcd, depth=7)
            mesh = trimesh.Trimesh(
                vertices=np.asarray(o3d_mesh.vertices),
                faces=np.asarray(o3d_mesh.triangles),
                process=True,
            )
        else:
            try:
                from scipy.spatial import ConvexHull  # type: ignore

                hull = ConvexHull(points)
                mesh = trimesh.Trimesh(vertices=points, faces=hull.simplices, process=True)
            except Exception:
                mesh = trimesh.PointCloud(points).convex_hull

        glb_path = output_dir / "model.glb"
        obj_path = output_dir / "model.obj"
        ply_path = output_dir / "model.ply"

        scene = trimesh.Scene({"Reconstructed_Object": mesh})
        glb_path.write_bytes(scene.export(file_type="glb"))
        obj_path.write_text(mesh.export(file_type="obj"), encoding="utf-8")
        ply_path.write_bytes(mesh.export(file_type="ply"))

        extents_m = mesh.extents.tolist()
        metadata = {
            "source": "colmap_photogrammetry",
            "engine": self.engine_id,
            "quality_preset": quality_preset,
            "input_image_count": len(image_paths),
            "vertex_count": int(len(mesh.vertices)),
            "face_count": int(len(mesh.faces)),
            "component_nodes": ["Reconstructed_Object"],
            "dimensions_mm": {
                "width_x": round(float(extents_m[0]) * 1000.0, 2),
                "height_y": round(float(extents_m[1]) * 1000.0, 2),
                "depth_z": round(float(extents_m[2]) * 1000.0, 2),
            },
            "is_watertight": bool(mesh.is_watertight),
        }

        return ReconstructionOutput(
            glb_path=glb_path,
            obj_path=obj_path,
            ply_path=ply_path,
            metadata=metadata,
        )
