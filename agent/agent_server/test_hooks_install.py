"""Unit tests for v106.1 F1 — install_agent_hooks."""

import json
import os
from pathlib import Path

import pytest

from . import _hooks as hooks_mod


def _prep(tmp_path: Path, with_hooks: bool = True):
    bundle_dir = tmp_path / "bundle" / "hooks"
    bundle_dir.mkdir(parents=True)
    if with_hooks:
        (bundle_dir / "log-mcp-result.sh").write_text("#!/bin/bash\n:\n")
        (bundle_dir / "pretool-service-guard.sh").write_text(
            "#!/bin/bash\n:\n",
        )
    home = tmp_path / "home"
    target = home / ".claude" / "hooks"
    settings = home / ".claude" / "settings.json"
    hooks_mod.BUNDLE_HOOKS_DIR = str(bundle_dir)
    hooks_mod.AGENT_HOOKS_DIR = str(target)
    hooks_mod.SETTINGS_PATH = str(settings)
    return target, settings


def test_copies_hooks_and_registers_both(tmp_path):
    target, settings = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    assert (target / "log-mcp-result.sh").is_file()
    assert (target / "pretool-service-guard.sh").is_file()
    data = json.loads(settings.read_text())
    pre = data["hooks"]["PreToolUse"][0]
    post = data["hooks"]["PostToolUse"][0]
    assert pre["matcher"] == "Bash"
    assert "pretool-service-guard.sh" in pre["hooks"][0]["command"]
    assert post["matcher"] == "mcp__.*"
    assert "log-mcp-result.sh" in post["hooks"][0]["command"]


def test_missing_bundle_dir_skips(tmp_path):
    target, settings = _prep(tmp_path, with_hooks=False)
    # Point bundle dir at a non-existent path
    hooks_mod.BUNDLE_HOOKS_DIR = str(tmp_path / "missing")
    hooks_mod.install_agent_hooks()
    assert not settings.exists()


def test_preserves_existing_settings(tmp_path):
    target, settings = _prep(tmp_path)
    settings.parent.mkdir(parents=True, exist_ok=True)
    settings.write_text(
        json.dumps({"language": "中文", "custom": "keep-me"}),
    )
    hooks_mod.install_agent_hooks()
    data = json.loads(settings.read_text())
    assert data["language"] == "中文"
    assert data["custom"] == "keep-me"
    assert "PreToolUse" in data["hooks"]


def test_idempotent(tmp_path):
    _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    hooks_mod.install_agent_hooks()
    data = json.loads(Path(hooks_mod.SETTINGS_PATH).read_text())
    assert len(data["hooks"]["PreToolUse"]) == 1
    assert len(data["hooks"]["PostToolUse"]) == 1


def test_executable_bit_set(tmp_path):
    target, _ = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    mode = (target / "pretool-service-guard.sh").stat().st_mode
    assert mode & 0o100  # owner executable
