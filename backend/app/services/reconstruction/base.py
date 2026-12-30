from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional


ProgressCallback = Callable[[str, float, str], None]


@dataclass
class EngineStatus:
    engine_id: str
    display_name: str
    available: bool
    version: Optional[str] = None
    missing_dependencies: List[str] = field(default_factory=list)
    supported_export_formats: List[str] = field(default_factory=lambda: ["glb", "obj", "ply"])
    gpu_detected: Optional[bool] = None
    notes: str = ""


@dataclass
class ReconstructionOutput:
    glb_path: Path
    obj_path: Optional[Path]
    ply_path: Optional[Path]
    metadata: Dict[str, object]


class ReconstructionAdapter(ABC):
    """Abstract interface for photogrammetry / 3D reconstruction backends."""

    engine_id: str
    display_name: str

    @abstractmethod
    def detect_status(self) -> EngineStatus:
        """Inspect host binaries and libraries without throwing."""

    @abstractmethod
    def reconstruct(
        self,
        workspace_dir: Path,
        image_paths: List[Path],
        quality_preset: str,
        progress_cb: ProgressCallback,
    ) -> ReconstructionOutput:
        """Execute 3D reconstruction in workspace_dir and emit GLB/OBJ/PLY outputs."""
