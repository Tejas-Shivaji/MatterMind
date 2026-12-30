from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Application settings loaded from environment or .env file."""

    app_name: str = "MatterMind"
    app_version: str = "1.0.0"
    environment: str = "development"

    # Gemini AI (Backend-only)
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-2.5-flash", alias="GEMINI_MODEL")
    gemini_timeout_sec: int = Field(default=30, alias="GEMINI_TIMEOUT_SEC")

    # Photogrammetry / Reconstruction
    colmap_bin: str = Field(default="colmap", alias="COLMAP_BIN")
    reconstruction_timeout_sec: int = Field(default=300, alias="RECONSTRUCTION_TIMEOUT_SEC")

    # Storage & Database
    database_url: str = Field(default="sqlite:///./storage/mattermind.db", alias="DATABASE_URL")
    storage_dir: str = Field(default="./storage", alias="STORAGE_DIR")

    # Security & Upload Limits
    max_upload_size_mb: int = Field(default=20, alias="MAX_UPLOAD_SIZE_MB")
    max_images_per_project: int = Field(default=60, alias="MAX_IMAGES_PER_PROJECT")
    allowed_origins: str = Field(
        default=(
            "http://localhost:5173,http://127.0.0.1:5173,"
            "http://localhost:4173,http://127.0.0.1:4173,"
            "http://localhost:3000,http://127.0.0.1:3000"
        ),
        alias="ALLOWED_ORIGINS",
    )

    model_config = SettingsConfigDict(
        env_file=[str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")],
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def storage_root(self) -> Path:
        raw = Path(self.storage_dir)
        if not raw.is_absolute():
            raw = (BACKEND_DIR / raw).resolve()
        raw.mkdir(parents=True, exist_ok=True)
        return raw

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
