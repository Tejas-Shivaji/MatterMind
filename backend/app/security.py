import re
from io import BytesIO
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PIL_FORMATS = {"JPEG": ("image/jpeg", ".jpg"), "PNG": ("image/png", ".png"), "WEBP": ("image/webp", ".webp")}

# Prevent decompression bomb attacks
Image.MAX_IMAGE_PIXELS = 50_000_000


def sanitize_filename(filename: str) -> str:
    """Strip path segments and unsafe characters, returning a safe filename."""
    base = Path(filename or "upload.jpg").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    if not cleaned:
        cleaned = "image.jpg"
    return cleaned[:120]


def resolve_storage_path(storage_root: Path, relative_key: str) -> Path:
    """Resolve a storage-relative path while preventing directory traversal."""
    if not relative_key or "\x00" in relative_key:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid storage path.")
    if relative_key.startswith(("/", "\\")) or ".." in Path(relative_key).parts:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Path traversal blocked.")

    root_resolved = storage_root.resolve()
    target = (root_resolved / relative_key).resolve()
    if not target.is_relative_to(root_resolved):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Storage boundary violation.")
    return target


def _has_valid_magic_bytes(raw: bytes) -> bool:
    if len(raw) < 12:
        return False
    is_jpeg = raw[:3] == b"\xff\xd8\xff"
    is_png = raw[:8] == b"\x89PNG\r\n\x1a\n"
    is_webp = raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
    return is_jpeg or is_png or is_webp


def validate_and_decode_image(
    raw_bytes: bytes, filename: str, max_bytes: int
) -> Tuple[Image.Image, str, str]:
    """
    Validate file size, extension, magic header, and Pillow image integrity.
    Returns (RGB PIL Image, mime_type, canonical_extension).
    """
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=getattr(status, "HTTP_413_CONTENT_TOO_LARGE", 413),
            detail=f"File '{sanitize_filename(filename)}' exceeds maximum upload size.",
        )

    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext or 'none'}'. Allowed: JPEG, PNG, WEBP.",
        )

    if not _has_valid_magic_bytes(raw_bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{sanitize_filename(filename)}' failed magic-byte image signature verification.",
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            probe.verify()
        with Image.open(BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_PIL_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Unsupported decoded image format '{fmt}'.",
                )
            mime_type, canonical_ext = ALLOWED_PIL_FORMATS[fmt]
            rgb = ImageOps.exif_transpose(img).convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Corrupt or unreadable image '{sanitize_filename(filename)}': {type(exc).__name__}",
        ) from exc

    if rgb.width < 64 or rgb.height < 64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Image dimensions ({rgb.width}x{rgb.height}) are too small. Minimum is 64x64 pixels.",
        )

    return rgb, mime_type, canonical_ext


def sanitize_error_message(message: str) -> str:
    """Redact local filesystem paths before exposing error messages to API consumers."""
    redacted = re.sub(r"[A-Za-z]:\\[^\s\"']+", "<local-path>", message)
    redacted = re.sub(r"/(?:Users|home|var|tmp|app|srv|etc)/[^\s\"']+", "<local-path>", redacted)
    return redacted[:600]
