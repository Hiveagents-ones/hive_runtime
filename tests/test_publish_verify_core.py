"""Unit tests for publish-verify.py core logic.

Uses subprocess.run mock to avoid real curl + real HTTP server.
"""
import importlib.util
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest


def _load_publish(tmp_shared: Path):
    """Import publish-verify.py with env pointing at temp shared dir."""
    os.environ["PEER_COMM_EVENTS_DIR"] = str(tmp_shared / "events")
    os.environ["PEER_COMM_CONTRACTS_DIR"] = str(tmp_shared / "contracts")
    (tmp_shared / "contracts").mkdir(parents=True, exist_ok=True)
    (tmp_shared / "events").mkdir(parents=True, exist_ok=True)

    os.environ["AGENT_ID"] = "backend-test"
    os.environ["MY_SERVICE_PORT"] = "8947"
    os.environ.pop("HIVECORE_PEER_PUSH", None)  # default on

    # parents[1] = deploy worktree root; hooks at agent/hooks
    hooks_dir = Path(__file__).resolve().parents[1] / "agent" / "hooks"
    sys.path.insert(0, str(hooks_dir))
    # Force reimport of _common so it picks up new env
    if "_common" in sys.modules:
        del sys.modules["_common"]

    module_path = (Path(__file__).resolve().parents[1]
                   / "agent" / "skills" / "verify" / "publish-verify.py")
    spec = importlib.util.spec_from_file_location("publish_verify", module_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _write_spec(tmp_shared: Path, paths: dict) -> None:
    (tmp_shared / "contracts").mkdir(parents=True, exist_ok=True)
    (tmp_shared / "contracts" / "api_spec.json").write_text(
        json.dumps({"paths": paths}, indent=2)
    )


def _fake_curl(http_code: int, body: str):
    """Mock subprocess.run return value emitting 'body\\n<code>' on stdout."""
    m = MagicMock()
    m.stdout = f"{body}\n{http_code}"
    m.returncode = 0
    return m


def test_disabled_by_env_exits_zero(tmp_path):
    os.environ["HIVECORE_PEER_PUSH"] = "0"
    _write_spec(tmp_path, {"/a": {"status": "claimed", "method": "GET", "owner": "backend-test"}})
    mod = _load_publish(tmp_path)
    os.environ["HIVECORE_PEER_PUSH"] = "0"
    assert mod.main() == 0
    spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
    assert spec["paths"]["/a"]["status"] == "claimed"
    del os.environ["HIVECORE_PEER_PUSH"]


def test_publish_success_2xx(tmp_path):
    _write_spec(tmp_path, {
        "/api/login": {"status": "claimed", "method": "POST", "owner": "backend-test",
                       "sample_request": {"u": "alice"}},
    })
    mod = _load_publish(tmp_path)
    with patch("subprocess.run", return_value=_fake_curl(200, '{"token":"x"}')):
        assert mod.main() == 0
    spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
    assert spec["paths"]["/api/login"]["status"] == "published"
    assert spec["paths"]["/api/login"]["response_examples"][0]["status"] == 200
    evts = list((tmp_path / "events").glob("evt_*.json"))
    assert len(evts) == 1
    evt = json.loads(evts[0].read_text())
    assert evt["event_type"] == "contracts_published"
    assert evt["payload"]["endpoints"] == ["/api/login"]


def test_curl_4xx_keeps_claimed_no_event(tmp_path):
    _write_spec(tmp_path, {
        "/api/x": {"status": "claimed", "method": "GET", "owner": "backend-test"},
    })
    mod = _load_publish(tmp_path)
    with patch("subprocess.run", return_value=_fake_curl(404, '{"error":"nf"}')):
        assert mod.main() == 0
    spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
    assert spec["paths"]["/api/x"]["status"] == "claimed"
    assert not list((tmp_path / "events").glob("evt_*.json"))


def test_partial_failure_preserves_earlier_progress(tmp_path):
    """/a succeeds, /b fails → /a must be published despite /b's failure."""
    _write_spec(tmp_path, {
        "/a": {"status": "claimed", "method": "GET", "owner": "backend-test"},
        "/b": {"status": "claimed", "method": "GET", "owner": "backend-test"},
    })
    mod = _load_publish(tmp_path)
    call_count = {"n": 0}

    def fake_run(*args, **kwargs):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return _fake_curl(200, '{"ok":1}')
        raise OSError("simulated network err on /b")

    with patch("subprocess.run", side_effect=fake_run):
        assert mod.main() == 0
    spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
    assert spec["paths"]["/a"]["status"] == "published"


def test_owner_filter_skips_other_agents_endpoints(tmp_path):
    _write_spec(tmp_path, {
        "/a": {"status": "claimed", "method": "GET", "owner": "backend-other"},
        "/b": {"status": "claimed", "method": "GET", "owner": "backend-test"},
    })
    mod = _load_publish(tmp_path)
    with patch("subprocess.run", return_value=_fake_curl(200, "ok")):
        assert mod.main() == 0
    spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
    assert spec["paths"]["/a"]["status"] == "claimed"       # not mine
    assert spec["paths"]["/b"]["status"] == "published"     # mine


def test_flock_busy_skips_writing(tmp_path):
    """When another process holds the flock, we should skip, not wait."""
    _write_spec(tmp_path, {
        "/a": {"status": "claimed", "method": "GET", "owner": "backend-test"},
    })
    mod = _load_publish(tmp_path)

    import fcntl
    lock_path = (tmp_path / "contracts" / "api_spec.lock")
    with open(lock_path, "w") as outer_lock:
        fcntl.flock(outer_lock, fcntl.LOCK_EX)
        with patch("subprocess.run", return_value=_fake_curl(200, "ok")):
            assert mod.main() == 0
        spec = json.loads((tmp_path / "contracts" / "api_spec.json").read_text())
        assert spec["paths"]["/a"]["status"] == "claimed"
