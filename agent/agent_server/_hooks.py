"""v106.1 — Install Claude Code hooks inside the sidecar agent
container.

The orchestrator container installs PreToolUse service-guard and
PostToolUse mcp-log hooks in its own ~/.claude/settings.json via
container_orchestrator._install_mcp_hooks.  Sidecar agents run in
**separate** containers and never went through that code path, so
their settings.json had no hooks registered — the guard script was
shipped in the bundle but never fired.

This module is called from agent_server.main.create_app on
startup.  Since the a2a-server starts after the bundle is already
extracted to /opt, the bundle's agent-config/hooks directory is
available.
"""
from __future__ import annotations

import json
import logging
import os
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)

BUNDLE_HOOKS_DIR = "/opt/orchestrator/agent-config/hooks"
AGENT_HOOKS_DIR = os.path.expanduser("~/.claude/hooks")
SETTINGS_PATH = os.path.expanduser("~/.claude/settings.json")
# v106.3 Level-1 — also write workspace-level settings so
# project/local scopes (higher precedence than ~/.claude/) cannot
# clobber the PreToolUse registration.  Claude Code merges matchers
# within the same file, but does NOT merge across precedence levels
# — project-level wins wholesale.
WORKSPACE_DIR = os.environ.get("WORKSPACE_DIR", "/workspace")


def install_agent_hooks() -> None:
    """Copy hook scripts from bundle and merge into settings.json.

    Idempotent: safe to call on every agent startup.  Does not
    overwrite non-hook keys in settings.json.
    """
    bundle_dir = Path(BUNDLE_HOOKS_DIR)
    if not bundle_dir.is_dir():
        logger.info(
            "[hooks] bundle hooks dir missing, skip: %s", bundle_dir,
        )
        return

    target_dir = Path(AGENT_HOOKS_DIR)
    target_dir.mkdir(parents=True, exist_ok=True)

    copied: list[str] = []
    for src in sorted(bundle_dir.glob("*.sh")):
        dst = target_dir / src.name
        try:
            shutil.copy2(src, dst)
            dst.chmod(0o755)
            copied.append(dst.name)
        except Exception as exc:
            logger.warning(
                "[hooks] copy failed for %s: %s", src.name, exc,
            )
    if not copied:
        return
    logger.info("[hooks] copied %d script(s): %s", len(copied), copied)

    settings_path = Path(SETTINGS_PATH)
    settings: dict = {}
    if settings_path.is_file():
        try:
            settings = json.loads(settings_path.read_text() or "{}")
        except Exception:
            settings = {}

    hooks = settings.setdefault("hooks", {})

    mcp_log = target_dir / "log-mcp-result.sh"
    if mcp_log.is_file():
        hooks["PostToolUse"] = [
            {
                "matcher": "mcp__.*",
                "hooks": [
                    {
                        "type": "command",
                        "command": str(mcp_log),
                        "timeout": 5,
                    }
                ],
            }
        ]

    # PreToolUse hooks: matcher ".*" so each script sees every tool call
    # and filters by tool_name internally — avoids Claude-Code tool-name
    # casing traps.  Multiple hook commands under one matcher fire
    # sequentially; exit 2 from any one of them blocks the tool call.
    pre_commands: list[dict] = []

    svc_guard = target_dir / "pretool-service-guard.sh"
    if svc_guard.is_file():
        pre_commands.append({
            "type": "command",
            "command": str(svc_guard),
            "timeout": 5,
        })
        logger.info(
            "[hooks] v106 PreToolUse service-guard registered at %s",
            svc_guard,
        )

    image_guard = target_dir / "pretool-image-guard.sh"
    if image_guard.is_file():
        pre_commands.append({
            "type": "command",
            "command": str(image_guard),
            "timeout": 5,
        })
        logger.info(
            "[hooks] PreToolUse image-guard registered at %s",
            image_guard,
        )

    if pre_commands:
        hooks["PreToolUse"] = [
            {"matcher": ".*", "hooks": pre_commands}
        ]

    settings_path.parent.mkdir(parents=True, exist_ok=True)
    settings_path.write_text(
        json.dumps(settings, ensure_ascii=False, indent=2),
    )

    # Level-1 — also write to workspace-level .claude/settings.json so
    # it wins the precedence fight.  We reuse the same ``settings``
    # dict so any language/MCP config is preserved; only the hooks
    # key matters for our purposes.
    try:
        ws_settings_dir = Path(WORKSPACE_DIR) / ".claude"
        ws_settings_dir.mkdir(parents=True, exist_ok=True)
        ws_settings_path = ws_settings_dir / "settings.json"
        # Preserve anything the workspace had (e.g. project-specific
        # rules) by merging hooks on top of the existing file.
        ws_settings: dict = {}
        if ws_settings_path.is_file():
            try:
                ws_settings = json.loads(
                    ws_settings_path.read_text() or "{}",
                )
            except Exception:
                ws_settings = {}
        ws_hooks = ws_settings.setdefault("hooks", {})
        ws_hooks["PreToolUse"] = settings["hooks"].get("PreToolUse", [])
        ws_hooks["PostToolUse"] = settings["hooks"].get("PostToolUse", [])
        ws_settings_path.write_text(
            json.dumps(ws_settings, ensure_ascii=False, indent=2),
        )
        logger.info(
            "[hooks] workspace-level mirror written to %s",
            ws_settings_path,
        )
    except Exception as exc:
        logger.warning(
            "[hooks] workspace-level mirror failed: %s", exc,
        )
