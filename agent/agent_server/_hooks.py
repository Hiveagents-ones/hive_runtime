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
import signal
import shutil
import subprocess
import threading
import time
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
BASHRC_EXTRA_PATH = "/opt/orchestrator/agent-config/bashrc-extra.sh"

_OPTIONAL_RUNTIME_PREWARM_DONE = threading.Event()
_OPTIONAL_RUNTIME_PREWARM_DONE.set()
_OPTIONAL_RUNTIME_PREWARM_LOCK = threading.Lock()
_OPTIONAL_RUNTIME_PREWARM_STATE = "idle"


def begin_optional_runtime_prewarm() -> None:
    """Close the Claude launch barrier before scheduling prewarm work."""
    global _OPTIONAL_RUNTIME_PREWARM_STATE
    with _OPTIONAL_RUNTIME_PREWARM_LOCK:
        _OPTIONAL_RUNTIME_PREWARM_STATE = "in_progress"
        _OPTIONAL_RUNTIME_PREWARM_DONE.clear()


def finish_optional_runtime_prewarm(success: bool) -> None:
    """Publish a terminal prewarm state and release Claude launches."""
    global _OPTIONAL_RUNTIME_PREWARM_STATE
    with _OPTIONAL_RUNTIME_PREWARM_LOCK:
        _OPTIONAL_RUNTIME_PREWARM_STATE = (
            "succeeded" if success else "failed"
        )
        _OPTIONAL_RUNTIME_PREWARM_DONE.set()


def wait_optional_runtime_prewarm(timeout: float) -> bool:
    """Wait until optional runtime mutation is no longer in progress."""
    return _OPTIONAL_RUNTIME_PREWARM_DONE.wait(timeout=max(0.0, timeout))


def install_agent_hooks() -> None:
    """Copy hook scripts while workspace_manager owns registration.

    Idempotent: safe to call on every agent startup.  Deliberately
    leaves the lower-precedence user settings.json untouched.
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

    # v119.14 — PreToolUse/PostToolUse 的权威注册点已迁至
    # orchestration.workspace_manager._build_peer_comm_settings 写的
    # /workspace/.claude/settings.local.json。settings.local.json 优先
    # 级 > settings.json,Claude Code wholesale 覆盖,在这里重复写
    # settings.json 的 PreToolUse/PostToolUse 会被直接忽略(round 162
    # 诊断:A 套 ".*" matcher 永不 fire,B 套 settings.local.json 赢)。
    # 现只保留 hook 文件 copy(/home/node/.claude/hooks/ 作 fallback
    # 路径,供 orchestrator 容器里可能引用的 hooks 使用)。
    #
    # 如果将来要在 settings.json 层加 hook,必须确认它不会被
    # settings.local.json 覆盖 —— 方法是在 workspace_manager 那边
    # 同步加条目,而不是在这里。
    logger.info(
        "[hooks] scripts copied to %s; PreToolUse/PostToolUse "
        "registration delegated to workspace_manager "
        "(.claude/settings.local.json).",
        target_dir,
    )


def ensure_workspace_shared_symlink() -> None:
    """Ensure /workspace/shared → /shared symlink (v124).

    The sidecar container's ``start.sh`` builds this symlink once at
    boot, but ECI's ws-{i} EmptyDir mount on /workspace/ is layered
    *after* start.sh runs and overlays the symlink with an empty
    directory inside the per-agent ws-{i} prjquota subvolume. Result:

    - /shared/                    ← real shared EmptyDir, has services.json
                                    api_spec.json, project_spec.json, etc.
    - /workspace/shared/          ← empty dir inside ws-{i} (overlay)
    - /workspace/shared/services  ← does NOT exist for this sidecar

    Verified live on round 491 v123 (2026-04-25 12:18): backend wrote
    /workspace/shared/services.json (its own ws-{i} copy, 325B 12:14)
    while frontend's /workspace/shared/ stayed empty so frontend Read
    failed "doesn't exist" — both writers hit independent ws-{i} subs.

    Fix: forcibly rm + ln on every agent_server startup (and per board
    task in `_cleanup_between_tasks`) so the symlink is restored
    *after* ECI has finished overlaying mounts.

    Idempotent + silent on failure (sudo may not be available in some
    container variants).
    """
    import subprocess
    target = "/shared"
    link = "/workspace/shared"
    if not os.path.isdir(target):
        return
    try:
        # readlink -f resolves to /shared if symlink is correct.
        # If ECI ws-{i} mount has overlayed the symlink with an empty
        # dir, readlink returns the link path itself (/workspace/shared).
        # Caller invokes this function at multiple lifecycle points
        # (create_app + each _execute_board entry) so a startup-time
        # short-circuit is harmless — by the time a board task runs,
        # ws-{i} mount has stabilized and we'll see the overlay.
        result = subprocess.run(
            ["readlink", "-f", link],
            capture_output=True, text=True, timeout=5,
        )
        if result.returncode == 0 and result.stdout.strip() == target:
            return  # already correct — nothing to do
    except Exception:
        pass
    try:
        subprocess.run(
            ["sudo", "rm", "-rf", link],
            capture_output=True, timeout=5, check=False,
        )
        subprocess.run(
            ["sudo", "ln", "-sf", target, link],
            capture_output=True, timeout=5, check=True,
        )
        logger.info(
            "[shared-symlink] Rebuilt %s → %s (was overlayed by ws-{i} mount)",
            link, target,
        )
    except Exception as exc:
        logger.warning("[shared-symlink] rebuild failed: %s", exc)


def _terminate_bundle_process(
    proc: subprocess.Popen[str],
) -> tuple[str, str]:
    """Terminate the whole bundle-command process group and reap it."""
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    except OSError:
        proc.terminate()
    try:
        return proc.communicate(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        except OSError:
            proc.kill()
        return proc.communicate()


def _run_bundle_command(
    option: str,
    *,
    timeout: float,
    cancel_event: threading.Event | None,
) -> tuple[int, str, str, bool]:
    """Run a hot-bundle command, optionally supporting cooperative cancel."""
    args = ["bash", BASHRC_EXTRA_PATH, option]
    if cancel_event is None:
        proc = subprocess.run(
            args,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr, False

    proc = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        start_new_session=True,
    )
    deadline = time.monotonic() + timeout
    while True:
        if cancel_event.is_set():
            stdout, stderr = _terminate_bundle_process(proc)
            return proc.returncode or -signal.SIGTERM, stdout, stderr, True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            stdout, stderr = _terminate_bundle_process(proc)
            raise subprocess.TimeoutExpired(
                args,
                timeout,
                output=stdout,
                stderr=stderr,
            )
        try:
            stdout, stderr = proc.communicate(timeout=min(0.1, remaining))
            return proc.returncode, stdout, stderr, False
        except subprocess.TimeoutExpired:
            continue


def ensure_supervisor_runtime(
    cancel_event: threading.Event | None = None,
) -> bool:
    """Install and start supervisord through the hot-bundle entrypoint."""
    if not os.path.isfile(BASHRC_EXTRA_PATH):
        logger.warning(
            "[svc] bashrc-extra.sh missing at %s — skip supervisor bootstrap",
            BASHRC_EXTRA_PATH,
        )
        return False
    try:
        returncode, stdout, stderr, cancelled = _run_bundle_command(
            "--ensure-supervisor",
            timeout=180,
            cancel_event=cancel_event,
        )
    except Exception as exc:
        logger.warning("[svc] supervisor bootstrap failed: %s", exc)
        return False
    for line in (stdout + stderr).splitlines():
        line = line.strip()
        if line:
            logger.info("[svc] %s", line)
    if cancelled:
        logger.info("[svc] supervisor bootstrap cancelled")
        return False
    if returncode != 0:
        logger.warning(
            "[svc] supervisor bootstrap exited rc=%d",
            returncode,
        )
        return False
    return True


def prewarm_optional_runtime(
    cancel_event: threading.Event | None = None,
) -> bool:
    """Install optional plugin/CLI updates after the A2A listener starts."""
    if not os.path.isfile(BASHRC_EXTRA_PATH):
        logger.warning(
            "[runtime-prewarm] bashrc-extra.sh missing at %s",
            BASHRC_EXTRA_PATH,
        )
        return False
    try:
        returncode, stdout, stderr, cancelled = _run_bundle_command(
            "--prewarm-optional",
            timeout=180,
            cancel_event=cancel_event,
        )
    except Exception as exc:
        logger.warning("[runtime-prewarm] optional install failed: %s", exc)
        return False
    for line in (stdout + stderr).splitlines():
        line = line.strip()
        if line:
            logger.info("[runtime-prewarm] %s", line)
    if cancelled:
        logger.info("[runtime-prewarm] optional install cancelled")
        return False
    if returncode != 0:
        logger.warning(
            "[runtime-prewarm] optional install exited rc=%d",
            returncode,
        )
        return False
    return True


def install_svc_wrappers() -> None:
    """Install /usr/local/bin/svc-* wrappers in the sidecar container.

    The agent sidecar container's image-pinned start.sh predates the
    svc-* design — agents fall back to `nohup npm run dev` after
    `svc-start: command not found`, bypassing supervisord and
    triggering endless port-supervisor ESC loops.  Bundle hot-update
    replaces /opt/agent/start.sh on disk but bash PID 1 does not
    re-read the script, so the new install logic there never runs.

    This path runs from create_app() on every sidecar boot, which
    picks up the latest bundle.  It delegates to
    `bashrc-extra.sh --install-wrappers` so the install contract
    lives alongside the function definitions it wraps.
    """
    import subprocess

    extra = BASHRC_EXTRA_PATH
    if not os.path.isfile(extra):
        logger.warning(
            "[svc] bashrc-extra.sh missing at %s — skip wrapper install",
            extra,
        )
        return
    try:
        # This synchronous readiness path only installs tiny wrapper files.
        # Optional plugin/Claude upgrades run in prewarm_optional_runtime().
        proc = subprocess.run(
            ["bash", extra, "--install-wrappers"],
            capture_output=True, text=True, timeout=30, check=False,
        )
    except Exception as exc:
        logger.warning("[svc] wrapper install failed: %s", exc)
        return
    for line in (proc.stdout + proc.stderr).splitlines():
        line = line.strip()
        if line:
            logger.info("[svc] %s", line)
    if proc.returncode != 0:
        logger.warning("[svc] wrapper install exited rc=%d", proc.returncode)
