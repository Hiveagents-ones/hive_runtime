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
        (bundle_dir / "pretool-image-guard.sh").write_text(
            "#!/bin/bash\n:\n",
        )
    home = tmp_path / "home"
    target = home / ".claude" / "hooks"
    settings = home / ".claude" / "settings.json"
    hooks_mod.BUNDLE_HOOKS_DIR = str(bundle_dir)
    hooks_mod.AGENT_HOOKS_DIR = str(target)
    hooks_mod.SETTINGS_PATH = str(settings)
    return target, settings


def test_copies_hooks_and_registers_all(tmp_path):
    target, settings = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    assert (target / "log-mcp-result.sh").is_file()
    assert (target / "pretool-service-guard.sh").is_file()
    assert (target / "pretool-image-guard.sh").is_file()
    data = json.loads(settings.read_text())
    pre = data["hooks"]["PreToolUse"][0]
    post = data["hooks"]["PostToolUse"][0]
    assert pre["matcher"] == ".*"
    pre_cmds = [h["command"] for h in pre["hooks"]]
    assert any("pretool-service-guard.sh" in c for c in pre_cmds)
    assert any("pretool-image-guard.sh" in c for c in pre_cmds)
    assert post["matcher"] == "mcp__.*"
    assert "log-mcp-result.sh" in post["hooks"][0]["command"]


def test_image_guard_optional(tmp_path):
    """If image-guard script is missing from bundle, service-guard still
    registers cleanly."""
    bundle_dir = tmp_path / "bundle" / "hooks"
    bundle_dir.mkdir(parents=True)
    (bundle_dir / "log-mcp-result.sh").write_text("#!/bin/bash\n:\n")
    (bundle_dir / "pretool-service-guard.sh").write_text("#!/bin/bash\n:\n")
    # No image-guard.
    home = tmp_path / "home"
    hooks_mod.BUNDLE_HOOKS_DIR = str(bundle_dir)
    hooks_mod.AGENT_HOOKS_DIR = str(home / ".claude" / "hooks")
    hooks_mod.SETTINGS_PATH = str(home / ".claude" / "settings.json")
    hooks_mod.install_agent_hooks()
    data = json.loads(Path(hooks_mod.SETTINGS_PATH).read_text())
    pre_cmds = [h["command"] for h in data["hooks"]["PreToolUse"][0]["hooks"]]
    assert any("pretool-service-guard.sh" in c for c in pre_cmds)
    assert not any("pretool-image-guard.sh" in c for c in pre_cmds)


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
