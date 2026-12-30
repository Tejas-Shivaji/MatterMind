import importlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)
    db_file = tmp_path / "test_mattermind.db"

    monkeypatch.setenv("STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("COLMAP_BIN", "nonexistent_colmap_binary_for_test")
    monkeypatch.setenv("MAX_UPLOAD_SIZE_MB", "1")

    import app.config as config_mod
    config_mod.get_settings.cache_clear()

    import app.database as db_mod
    db_mod.engine.dispose()
    db_mod.engine = db_mod.create_db_engine(f"sqlite:///{db_file.as_posix()}")
    db_mod.SessionLocal.configure(bind=db_mod.engine)

    import app.main as main_mod
    importlib.reload(main_mod)

    with TestClient(main_mod.app) as test_client:
        yield test_client

    db_mod.engine.dispose()
    config_mod.get_settings.cache_clear()
