"""Regression tests for runtime-smoke port resolution."""

import importlib.util
import json
from pathlib import Path


def _load_runtime_smoke():
    module_path = Path(__file__).with_name("runtime-smoke.py")
    spec = importlib.util.spec_from_file_location("runtime_smoke", module_path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_resolve_port_from_services_map(tmp_path, monkeypatch):
    shared_dir = tmp_path / "shared"
    shared_dir.mkdir()
    (shared_dir / "services.json").write_text(
        json.dumps(
            {
                "services": {
                    "frontend": {
                        "port": 5173,
                        "framework": "code-frontend",
                    }
                }
            }
        )
    )
    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path))
    monkeypatch.setenv("MY_SERVICE_PORT", "3000")

    runtime_smoke = _load_runtime_smoke()

    assert runtime_smoke._resolve_port() == 5173


def test_resolve_port_keeps_legacy_services_list(tmp_path, monkeypatch):
    shared_dir = tmp_path / "shared"
    shared_dir.mkdir()
    (shared_dir / "services.json").write_text(
        json.dumps(
            {
                "services": [
                    {"name": "frontend", "port": 4173},
                ]
            }
        )
    )
    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path))

    runtime_smoke = _load_runtime_smoke()

    assert runtime_smoke._resolve_port() == 4173
