# MatterMind

[Open the interactive 3D studio](https://tejas-shivaji.github.io/MatterMind/). Inspect two generated reference models, highlight parts, measure distances and place temporary pins. The hosted demo uses WebGL and does not upload photos or run COLMAP or Gemini. Use the local setup below for those features.

Build the demo in `frontend` using `npm run build -- --mode demo --base ./ --outDir pages-build`. The sample GLBs come from the procedural mesh builders in `backend/app/services/sample_assets.py`.

**"Bridge the Physical World and Digital Intelligence."**

MatterMind is an AI-powered 3D Object Reconstruction and Digital Twin Studio. It lets engineers and creators upload multi-angle object photographs, validate capture quality and feature overlap with OpenCV, execute a subprocess-safe COLMAP Structure-from-Motion reconstruction pipeline, inspect GLB/OBJ/PLY assets in an interactive Three.js WebGL studio, place persistent model-space annotations, and run grounded multimodal object analysis via a backend-only Gemini integration.

---

## Screenshots & Studio Tour

- **Landing Showcase (`/`)**: Interactive 3D GLB hero viewport displaying the reference micro-turbine rotor assembly alongside pipeline overview and architecture cards.
- **Engineering Workspace (`/workspace`)**: Real-time asset KPIs, recent digital twins, processing queue telemetry, and quick-launch demo inspection.
- **New Object Scan (`/scan/new`)**: 7-step guided workflow with drag-and-drop multi-file upload, XHR progress, OpenCV Laplacian sharpness & ORB keypoint cards, BFMatcher overlap readiness score, and reconstruction job logs.
- **3D Reconstruction Studio (`/studio/:projectId`)**: Interactive Three.js viewport with OrbitControls, Reset Camera, 4 procedural IBL lighting rigs, 4 studio backgrounds, wireframe mode, bounding box + millimeter dimensions, 2-point 3D ruler, raycast surface annotation pins, and GLB/OBJ/PLY export.
- **Object Intelligence (`/intelligence`)**: Structured inspection separating *Visually Observed Details*, *Reasonable Interpretations*, and *Uncertain / Unverifiable* aspects, plus natural-language Q&A.
- **Asset Library (`/library`)** & **Settings (`/settings`)**: Searchable/sortable project archive with confirmation deletes, Gemini/COLMAP diagnostics, theme toggles, and storage stats.

---

## Architecture

```text
+--------------------------+        /api (Vite/Nginx)       +-------------------------------+
|  React 18 + TypeScript   | -----------------------------> |  FastAPI + Pydantic v2        |
|  Three.js / R3F / Drei   |                                |  SQLAlchemy 2.0 + SQLite WAL  |
|  Tailwind CSS + Zustand  | <----------------------------- |  UUID Storage + Traversal Guard|
+--------------------------+    GLB/OBJ/PLY + JSON API      +-------------------------------+
                                                               |            |             |
                                                               v            v             v
                                                        +-----------+ +-----------+ +-----------+
                                                        | OpenCV +  | | COLMAP    | | Gemini    |
                                                        | Pillow +  | | Subprocess| | Backend   |
                                                        | Trimesh   | | Adapter   | | Service   |
                                                        +-----------+ +-----------+ +-----------+
```

---

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS v4, Three.js, React Three Fiber, Drei, Lucide React, Zustand, React Router.
- **Backend**: Python 3.12, FastAPI, Pydantic v2, Pydantic Settings, SQLAlchemy 2.0, SQLite (WAL + foreign keys).
- **Computer Vision & 3D**: OpenCV (`opencv-python-headless`), Pillow, NumPy, Trimesh, optional Open3D, COLMAP CLI subprocess adapter.
- **AI / Multimodal**: Google GenAI SDK (`google-genai`) on backend only (`GEMINI_API_KEY`, `GEMINI_MODEL`).
- **Testing**: Pytest + FastAPI TestClient, Vitest + React Testing Library, Playwright (Chrome).

---

## Local Installation

### Prerequisites
- **Python 3.12** (recommended for binary CV wheels)
- **Node.js 20+** and **npm**
- Optional: **COLMAP** CLI on `PATH` (for live multi-view photogrammetry)
- Optional: **Gemini API Key** (for multimodal AI object analysis and Q&A)

### 1. Backend Setup

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

*(Note: Invoking `python -m pip` ensures compatibility with Windows Application Control policies where standalone `pip.exe` may be restricted.)*

### 2. Frontend Setup

```powershell
cd frontend
npm install
```

---

## Environment Variables

Copy `.env.example` to `.env` in the repository root (never commit `.env` or real API keys):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(empty)* | Backend-only Gemini API key. Leave blank for deterministic non-AI metadata fallback. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model ID used by `/api/ai/analyze` and `/api/ai/ask`. |
| `COLMAP_BIN` | `colmap` | Executable name or full path to COLMAP CLI. |
| `RECONSTRUCTION_TIMEOUT_SEC` | `300` | Subprocess timeout per COLMAP stage. |
| `DATABASE_URL` | `sqlite:///./storage/mattermind.db` | SQLAlchemy database connection string. |
| `STORAGE_DIR` | `./storage` | Directory for uploaded photos, thumbnails, workspaces, and 3D models. |
| `MAX_UPLOAD_SIZE_MB` | `20` | Maximum size per uploaded photograph. |
| `MAX_IMAGES_PER_PROJECT` | `60` | Maximum photographs allowed per project. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | Comma-separated CORS origins. |

---

## Starting the Application

### Backend Startup (Port 8000)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend Startup (Port 5173)
```powershell
cd frontend
npm run dev
```

Or launch both together on Windows using:
```powershell
.\start-dev.ps1
```

---

## Reconstruction Setup (COLMAP)

MatterMind uses a modular `ReconstructionAdapter` interface (`backend/app/services/reconstruction/base.py`) with `ColmapPhotogrammetryAdapter`:
1. Install COLMAP (`colmap` CLI on `PATH` or set `COLMAP_BIN` in `.env`).
2. When COLMAP is installed, `POST /api/projects/{id}/reconstruct` runs `feature_extractor` → `exhaustive_matcher` → `mapper` → `model_converter`, triangulates/meshes the sparse cloud with Trimesh (or Open3D Poisson if installed), and exports `.glb`, `.obj`, and `.ply`.
3. **Honest Fallback**: When COLMAP is *not* installed, MatterMind explicitly reports `RECONSTRUCTION_ENGINE_UNAVAILABLE`, refuses to fabricate a 3D mesh from user photos, and offers an explicitly badged `[DEMO SAMPLE]` asset workflow (`turbine` or `gearbox`) so you can still evaluate the full 3D Studio, annotation, and export features.

---

## Gemini Setup

1. Set `GEMINI_API_KEY=<your-key>` in `.env` (never in `frontend/`).
2. Restart the backend.
3. Without `GEMINI_API_KEY`, Object Intelligence and Q&A clearly display `GEMINI_API_KEY is not configured` and return deterministic geometric metadata and annotations instead of fake AI text.

---

## Testing

### Backend (Pytest)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Build & Unit Tests (Vitest)
```powershell
cd frontend
npm run build
npm test
```

### End-to-End Browser Verification (Playwright)
```powershell
cd frontend
npx playwright test
```

---

## Docker Deployment

```bash
cp .env.example .env
docker compose up --build -d
```
- Frontend Studio: `http://localhost:8080`
- Backend API Docs: `http://localhost:8000/docs`

---

## Known Limitations

- **COLMAP Host Dependency**: Real multi-view photogrammetry requires the `colmap` CLI binary to be installed on the host or container; without it, photogrammetry jobs intentionally fail with `RECONSTRUCTION_ENGINE_UNAVAILABLE` rather than faking results.
- **Dense MVS / Open3D**: When `open3d` is absent (for example on Python 3.12 + NumPy 2.x environments), sparse COLMAP point clouds fall back to convex-hull surface meshing rather than Poisson surface reconstruction.
- **Photographic Epistemic Limits**: Visual AI analysis cannot determine hidden internal components, exact metal alloys, or structural load limits from surface photographs alone.

