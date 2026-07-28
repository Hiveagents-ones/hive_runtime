"""Unit tests for v106.1 F1 — install_agent_hooks."""

import json
import os
import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from pathlib import Path
import signal
import threading
import time
from types import SimpleNamespace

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


def test_copies_hooks_without_writing_lower_precedence_settings(tmp_path):
    target, settings = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    assert (target / "log-mcp-result.sh").is_file()
    assert (target / "pretool-service-guard.sh").is_file()
    assert (target / "pretool-image-guard.sh").is_file()
    assert not settings.exists()


def test_image_guard_optional(tmp_path):
    """If image-guard script is missing from bundle, service-guard still
    copies cleanly."""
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
    target = Path(hooks_mod.AGENT_HOOKS_DIR)
    assert (target / "log-mcp-result.sh").is_file()
    assert (target / "pretool-service-guard.sh").is_file()
    assert not (target / "pretool-image-guard.sh").exists()
    assert not Path(hooks_mod.SETTINGS_PATH).exists()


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
    assert data == {"language": "中文", "custom": "keep-me"}


def test_idempotent(tmp_path):
    target, settings = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    hooks_mod.install_agent_hooks()
    assert sorted(path.name for path in target.iterdir()) == [
        "log-mcp-result.sh",
        "pretool-image-guard.sh",
        "pretool-service-guard.sh",
    ]
    assert not settings.exists()


def test_executable_bit_set(tmp_path):
    target, _ = _prep(tmp_path)
    hooks_mod.install_agent_hooks()
    mode = (target / "pretool-service-guard.sh").stat().st_mode
    assert mode & 0o100  # owner executable


def test_ensure_supervisor_runtime_uses_hot_bundle_entrypoint(
    tmp_path,
    monkeypatch,
):
    calls = []
    extra = tmp_path / "bashrc-extra.sh"
    extra.write_text("#!/bin/bash\n", encoding="utf-8")
    monkeypatch.setattr(hooks_mod, "BASHRC_EXTRA_PATH", str(extra))

    def fake_run(args, **kwargs):
        calls.append((args, kwargs))
        return SimpleNamespace(returncode=0, stdout="ready\n", stderr="")

    monkeypatch.setattr("subprocess.run", fake_run)

    assert hooks_mod.ensure_supervisor_runtime() is True
    assert calls[0][0][-1] == "--ensure-supervisor"
    assert calls[0][1]["timeout"] == 180


def test_create_app_does_not_wait_for_supervisor_prewarm(
    tmp_path,
    monkeypatch,
):
    """Slow optional prewarms must not delay the A2A app factory."""
    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path / "workspace"))
    monkeypatch.setenv("AGENT_BOARD_PERSIST_DIR", str(tmp_path / "boards"))
    optional_prewarm = getattr(
        hooks_mod,
        "prewarm_optional_runtime",
        None,
    )
    assert optional_prewarm is not None
    from . import main as main_mod

    supervisor_entered = threading.Event()
    optional_entered = threading.Event()
    release = threading.Event()

    def blocking_supervisor_bootstrap(cancel_event=None):
        supervisor_entered.set()
        release.wait(timeout=2)
        return True

    def blocking_optional_prewarm(cancel_event=None):
        optional_entered.set()
        release.wait(timeout=2)
        return True

    monkeypatch.setattr(
        hooks_mod,
        "ensure_supervisor_runtime",
        blocking_supervisor_bootstrap,
    )
    monkeypatch.setattr(
        hooks_mod,
        "prewarm_optional_runtime",
        blocking_optional_prewarm,
    )
    monkeypatch.setattr(hooks_mod, "ensure_workspace_shared_symlink", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_agent_hooks", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_svc_wrappers", lambda: None)

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(main_mod.create_app)
        try:
            app = future.result(timeout=0.2)
        except TimeoutError:
            release.set()
            future.result(timeout=2)
            raise

    assert app is not None
    assert not supervisor_entered.is_set()
    assert not optional_entered.is_set()

    async def run_startup() -> None:
        async with app.router.lifespan_context(app):
            assert await asyncio.to_thread(supervisor_entered.wait, 0.2)
            assert await asyncio.to_thread(optional_entered.wait, 0.2)
            release.set()
            await asyncio.wait_for(
                app.state.supervisor_prewarm_task,
                timeout=2,
            )
            await asyncio.wait_for(
                app.state.optional_runtime_prewarm_task,
                timeout=2,
            )

    try:
        asyncio.run(run_startup())
    finally:
        release.set()


def test_real_a2a_wrapper_uses_lifespan_without_legacy_event_api(
    tmp_path,
    monkeypatch,
):
    """Production Starlette removed app.add_event_handler entirely."""
    from a2a.server.apps.jsonrpc.fastapi_app import A2AFastAPI
    from starlette.applications import Starlette

    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path / "workspace"))
    monkeypatch.setenv("AGENT_BOARD_PERSIST_DIR", str(tmp_path / "boards"))
    from . import main as main_mod

    supervisor_entered = threading.Event()
    optional_entered = threading.Event()

    def wait_for_cancel(entered, cancel_event=None):
        entered.set()
        assert cancel_event is not None
        cancel_event.wait(timeout=2)
        return False

    monkeypatch.setattr(
        hooks_mod,
        "ensure_supervisor_runtime",
        lambda cancel_event=None: wait_for_cancel(
            supervisor_entered,
            cancel_event,
        ),
    )
    monkeypatch.setattr(
        hooks_mod,
        "prewarm_optional_runtime",
        lambda cancel_event=None: wait_for_cancel(
            optional_entered,
            cancel_event,
        ),
    )
    monkeypatch.setattr(hooks_mod, "ensure_workspace_shared_symlink", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_agent_hooks", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_svc_wrappers", lambda: None)

    # Match FastAPI 0.135.3 / Starlette 1.0.0 while retaining the real
    # A2A SDK builder and A2AFastAPI wrapper type.
    monkeypatch.delattr(Starlette, "add_event_handler")

    app = main_mod.create_app()

    assert isinstance(app, A2AFastAPI)

    async def exercise_lifespan() -> None:
        async with app.router.lifespan_context(app):
            assert await asyncio.to_thread(supervisor_entered.wait, 0.2)
            assert await asyncio.to_thread(optional_entered.wait, 0.2)
        assert app.state.supervisor_prewarm_task.done()
        assert app.state.optional_runtime_prewarm_task.done()

    asyncio.run(exercise_lifespan())


def test_startup_marks_optional_prewarm_in_progress_atomically(
    tmp_path,
    monkeypatch,
):
    """The barrier closes before the optional worker thread can launch."""
    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path / "workspace"))
    monkeypatch.setenv("AGENT_BOARD_PERSIST_DIR", str(tmp_path / "boards"))
    from . import main as main_mod

    entered = threading.Event()
    release = threading.Event()

    def slow_optional(cancel_event=None):
        entered.set()
        release.wait(timeout=2)
        return True

    monkeypatch.setattr(hooks_mod, "ensure_supervisor_runtime", lambda *_: True)
    monkeypatch.setattr(hooks_mod, "prewarm_optional_runtime", slow_optional)
    monkeypatch.setattr(hooks_mod, "ensure_workspace_shared_symlink", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_agent_hooks", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_svc_wrappers", lambda: None)

    app = main_mod.create_app()

    async def exercise() -> None:
        async with app.router.lifespan_context(app):
            assert hooks_mod.wait_optional_runtime_prewarm(0) is False
            assert await asyncio.to_thread(entered.wait, 0.2)
            release.set()
            await app.state.optional_runtime_prewarm_task
            assert hooks_mod.wait_optional_runtime_prewarm(0) is True

    try:
        asyncio.run(exercise())
    finally:
        release.set()


def test_shutdown_cancels_and_awaits_prewarm_tasks(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKSPACE_DIR", str(tmp_path / "workspace"))
    monkeypatch.setenv("AGENT_BOARD_PERSIST_DIR", str(tmp_path / "boards"))
    from . import main as main_mod

    supervisor_entered = threading.Event()
    optional_entered = threading.Event()
    supervisor_cancelled = threading.Event()
    optional_cancelled = threading.Event()

    def wait_for_cancel(entered, cancelled, cancel_event=None):
        entered.set()
        assert cancel_event is not None
        if cancel_event.wait(timeout=2):
            cancelled.set()
        return False

    monkeypatch.setattr(
        hooks_mod,
        "ensure_supervisor_runtime",
        lambda cancel_event=None: wait_for_cancel(
            supervisor_entered,
            supervisor_cancelled,
            cancel_event,
        ),
    )
    monkeypatch.setattr(
        hooks_mod,
        "prewarm_optional_runtime",
        lambda cancel_event=None: wait_for_cancel(
            optional_entered,
            optional_cancelled,
            cancel_event,
        ),
    )
    monkeypatch.setattr(hooks_mod, "ensure_workspace_shared_symlink", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_agent_hooks", lambda: None)
    monkeypatch.setattr(hooks_mod, "install_svc_wrappers", lambda: None)
    app = main_mod.create_app()

    async def exercise() -> None:
        async with app.router.lifespan_context(app):
            assert await asyncio.to_thread(supervisor_entered.wait, 0.2)
            assert await asyncio.to_thread(optional_entered.wait, 0.2)
        assert app.state.supervisor_prewarm_task.done()
        assert app.state.optional_runtime_prewarm_task.done()
        assert app.state.supervisor_prewarm_task.result() is False
        assert app.state.optional_runtime_prewarm_task.result() is False
        assert supervisor_cancelled.is_set()
        assert optional_cancelled.is_set()

    async def run_with_timeout() -> None:
        await asyncio.wait_for(exercise(), timeout=1)

    asyncio.run(run_with_timeout())


def test_optional_prewarm_cancel_terminates_child_process(
    tmp_path,
    monkeypatch,
):
    pid_file = tmp_path / "prewarm.pid"
    script = tmp_path / "bashrc-extra.sh"
    script.write_text(
        "#!/bin/bash\n"
        "trap 'exit 0' TERM INT\n"
        "echo $$ > \"$PREWARM_PID_FILE\"\n"
        "while true; do :; done\n",
        encoding="utf-8",
    )
    script.chmod(0o755)
    monkeypatch.setattr(hooks_mod, "BASHRC_EXTRA_PATH", str(script))
    monkeypatch.setenv("PREWARM_PID_FILE", str(pid_file))
    cancel_event = threading.Event()

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(hooks_mod.prewarm_optional_runtime, cancel_event)
        deadline = time.monotonic() + 1
        while not pid_file.exists() and time.monotonic() < deadline:
            time.sleep(0.01)
        assert pid_file.exists()
        pid = int(pid_file.read_text(encoding="utf-8"))
        try:
            cancel_event.set()
            assert future.result(timeout=2) is False
            with pytest.raises(ProcessLookupError):
                os.kill(pid, 0)
        finally:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
