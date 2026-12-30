from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List

import cv2
import numpy as np
from PIL import Image

from app.models import ProjectImage
from app.security import resolve_storage_path


def create_thumbnail_bytes(rgb_image: Image.Image, max_size: tuple[int, int] = (480, 360)) -> bytes:
    thumb = rgb_image.copy()
    thumb.thumbnail(max_size, Image.Resampling.LANCZOS)
    buf = BytesIO()
    thumb.save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue()


def analyze_single_image(rgb_image: Image.Image) -> Dict[str, Any]:
    """Compute real computer-vision quality metrics using OpenCV."""
    np_rgb = np.array(rgb_image, dtype=np.uint8)
    gray = cv2.cvtColor(np_rgb, cv2.COLOR_RGB2GRAY)

    # Resize huge images for consistent metric scaling across camera resolutions
    h, w = gray.shape
    scale = min(1.0, 1024.0 / max(h, w))
    if scale < 1.0:
        gray_scaled = cv2.resize(
            gray,
            (max(64, int(w * scale)), max(64, int(h * scale))),
            interpolation=cv2.INTER_AREA,
        )
    else:
        gray_scaled = gray

    laplacian_var = float(cv2.Laplacian(gray_scaled, cv2.CV_64F).var())
    mean_brightness = float(np.mean(gray_scaled))
    contrast_std = float(np.std(gray_scaled))

    orb = cv2.ORB_create(nfeatures=500)
    keypoints, _ = orb.detectAndCompute(gray_scaled, None)
    keypoint_count = int(len(keypoints) if keypoints is not None else 0)

    # Normalize scores to 0-100 for UX clarity
    sharpness_score = round(min(100.0, (laplacian_var / 220.0) * 100.0), 1)
    brightness_score = round(max(0.0, 100.0 - abs(mean_brightness - 128.0) * 0.9), 1)
    contrast_score = round(min(100.0, (contrast_std / 64.0) * 100.0), 1)

    is_blurry = laplacian_var < 35.0
    if mean_brightness < 50.0:
        exposure_status = "underexposed"
    elif mean_brightness > 210.0:
        exposure_status = "overexposed"
    else:
        exposure_status = "balanced"

    warnings: List[str] = []
    if is_blurry:
        warnings.append("Low edge sharpness detected; photo may introduce surface noise.")
    if exposure_status != "balanced":
        warnings.append(f"Image appears {exposure_status} (mean luminance {mean_brightness:.0f}/255).")
    if keypoint_count < 40:
        warnings.append("Low visual texture/keypoints; featureless surfaces reduce SfM alignment.")
    if w < 640 or h < 480:
        warnings.append(f"Low resolution ({w}x{h}px); 800x600px or higher is recommended.")

    composite = 0.5 * sharpness_score + 0.25 * contrast_score + 0.25 * min(100.0, keypoint_count / 3.0)
    if composite >= 72.0 and not is_blurry:
        quality_grade = "excellent"
    elif composite >= 50.0 and not is_blurry:
        quality_grade = "good"
    elif composite >= 30.0:
        quality_grade = "fair"
    else:
        quality_grade = "poor"

    return {
        "laplacian_variance": round(laplacian_var, 2),
        "sharpness_score": sharpness_score,
        "mean_brightness": round(mean_brightness, 1),
        "brightness_score": brightness_score,
        "contrast_score": contrast_score,
        "orb_keypoints": keypoint_count,
        "is_blurry": is_blurry,
        "exposure_status": exposure_status,
        "quality_grade": quality_grade,
        "warnings": warnings,
    }


def _compute_consecutive_overlap(image_paths: List[Path]) -> float:
    """Measure average ORB descriptor match ratio between consecutive uploaded photos."""
    if len(image_paths) < 2:
        return 0.0

    orb = cv2.ORB_create(nfeatures=400)
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    descriptors_list: List[Any] = []

    for path in image_paths[:16]:
        img = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        h, w = img.shape
        scale = min(1.0, 640.0 / max(h, w))
        if scale < 1.0:
            img = cv2.resize(img, (max(64, int(w * scale)), max(64, int(h * scale))))
        _, desc = orb.detectAndCompute(img, None)
        if desc is not None and len(desc) >= 8:
            descriptors_list.append(desc)

    if len(descriptors_list) < 2:
        return 0.0

    pair_scores: List[float] = []
    for idx in range(len(descriptors_list) - 1):
        d1 = descriptors_list[idx]
        d2 = descriptors_list[idx + 1]
        matches = matcher.match(d1, d2)
        good_matches = [m for m in matches if m.distance < 52]
        denom = max(1, min(len(d1), len(d2)))
        ratio = min(1.0, len(good_matches) / (denom * 0.45))
        pair_scores.append(ratio * 100.0)

    return round(float(np.mean(pair_scores)), 1) if pair_scores else 0.0


def compute_project_readiness(images: List[ProjectImage], storage_root: Path) -> Dict[str, Any]:
    min_required = 3
    recommended = 8
    count = len(images)

    if count == 0:
        return {
            "ready_for_reconstruction": False,
            "readiness_score": 0,
            "image_count": 0,
            "min_required_images": min_required,
            "recommended_images": recommended,
            "sharp_images_count": 0,
            "average_sharpness": 0.0,
            "average_keypoints": 0.0,
            "feature_overlap_score": 0.0,
            "resolution_consistent": True,
            "issues": ["Upload at least 3 overlapping photographs to begin validation."],
            "recommendations": ["Capture 8–24 overlapping views orbiting 360° around the object."],
        }

    sharpnesses = [float(img.quality_metrics.get("sharpness_score", 0.0)) for img in images]
    keypoints = [float(img.quality_metrics.get("orb_keypoints", 0.0)) for img in images]
    sharp_count = sum(1 for img in images if not img.quality_metrics.get("is_blurry", False))
    resolutions = {(img.width, img.height) for img in images}
    resolution_consistent = len(resolutions) <= 2

    resolved_paths: List[Path] = []
    for img in images:
        try:
            p = resolve_storage_path(storage_root, img.file_path)
            if p.is_file():
                resolved_paths.append(p)
        except Exception:
            continue

    overlap_score = _compute_consecutive_overlap(resolved_paths)
    avg_sharp = round(float(np.mean(sharpnesses)), 1)
    avg_kp = round(float(np.mean(keypoints)), 1)

    issues: List[str] = []
    recommendations: List[str] = []

    if count < min_required:
        issues.append(f"Minimum {min_required} photographs required (currently {count}).")
    elif count < recommended:
        recommendations.append(
            f"{count} photos uploaded. Adding {recommended - count}+ more angles improves mesh completeness."
        )

    if sharp_count < min_required and count >= min_required:
        issues.append(f"Only {sharp_count} sharp photos detected; remove blurry shots or re-capture.")

    if avg_kp < 50:
        recommendations.append(
            "Low surface texture detected across images. Diffuse lighting and textured backgrounds help SfM."
        )

    if not resolution_consistent:
        recommendations.append("Mixed camera resolutions detected; keep focal length and zoom fixed during capture.")

    if overlap_score < 20.0 and count >= 2:
        recommendations.append(
            "Low feature overlap between adjacent photos. Ensure 60–75% overlap between consecutive camera angles."
        )

    count_factor = min(100.0, (count / recommended) * 100.0)
    sharp_ratio = (sharp_count / max(1, count)) * 100.0
    readiness_score = int(
        round(
            min(
                100.0,
                0.35 * count_factor + 0.30 * sharp_ratio + 0.20 * avg_sharp + 0.15 * overlap_score,
            )
        )
    )

    ready = count >= min_required and sharp_count >= 2 and all(img.width >= 128 and img.height >= 128 for img in images)

    return {
        "ready_for_reconstruction": ready,
        "readiness_score": readiness_score,
        "image_count": count,
        "min_required_images": min_required,
        "recommended_images": recommended,
        "sharp_images_count": sharp_count,
        "average_sharpness": avg_sharp,
        "average_keypoints": avg_kp,
        "feature_overlap_score": overlap_score,
        "resolution_consistent": resolution_consistent,
        "issues": issues,
        "recommendations": recommendations,
    }
