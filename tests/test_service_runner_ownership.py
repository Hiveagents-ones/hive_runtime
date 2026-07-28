"""Behavior tests for deploy-side service runner authorization."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import time

import pytest


DEPLOY_ROOT = Path(__file__).resolve().parents[1]
BASHRC_EXTRA = DEPLOY_ROOT / "orchestrator/agent-config/bashrc-extra.sh"
SERVICE_GUARD = DEPLOY_ROOT / "agent/hooks/service-guard.sh"
AGENT_START = DEPLOY_ROOT / "agent/start.sh"
SERVICE_ENV = DEPLOY_ROOT / "agent/agent_server/service-env.sh"
SERVICE_OWNER_HELPER = DEPLOY_ROOT / "agent/agent_server/service_ownership.py"


def _write_services(
    workspace: Path,
    service: dict | None,
    *,
    name: str = "frontend",
) -> Path:
    shared = workspace / "shared"
    shared.mkdir(parents=True)
    path = shared / "services.json"
    services = {} if service is None else {name: service}
    path.write_text(json.dumps({"services": services}), encoding="utf-8")
    return path


def _write_executable(path: Path, body: str) -> None:
    path.write_text("#!/bin/sh\n" + body, encoding="utf-8")
    path.chmod(0o755)


def _fake_commands(tmp_path: Path) -> tuple[Path, Path]:
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    call_log = tmp_path / "calls.log"
    _write_executable(
        fake_bin / "fuser",
        'printf "fuser %s\\n" "$*" >> "$CALL_LOG"\n',
    )
    _write_executable(
        fake_bin / "supervisorctl",
        'printf "supervisorctl %s\\n" "$*" >> "$CALL_LOG"\n',
    )
    return fake_bin, call_log


def _run_supervisor_ensure(
    tmp_path: Path,
    *,
    ready_exists: bool = False,
    supervisord_rc: int = 0,
    supervisorctl_recovers: bool = False,
    pid_connected: bool = False,
    stale_pid: int | None = None,
    supervisorctl_hangs_before_start: bool = False,
    supervisord_leaks_stdio: bool = False,
    supervisorctl_timeout_seconds: str = "0.5",
    supervisor_lock_timeout_seconds: str = "0.5",
    ensure_calls: int = 1,
) -> tuple[subprocess.CompletedProcess[str], Path, str]:
    """Run the real shell function with its /tmp paths isolated."""
    runtime_dir = tmp_path / "supervisor"
    ready_file = tmp_path / ".supervisord-ready"
    started_file = tmp_path / "supervisord-started"
    calls_file = tmp_path / "supervisor-calls.log"
    if ready_exists:
        ready_file.touch()
    if stale_pid is not None:
        runtime_dir.mkdir(parents=True)
        (runtime_dir / "supervisord.pid").write_text(
            str(stale_pid),
            encoding="utf-8",
        )
        (runtime_dir / "supervisor.sock").touch()

    isolated_script = tmp_path / "bashrc-extra.sh"
    source = BASHRC_EXTRA.read_text(encoding="utf-8")
    source = source.replace("/tmp/.supervisord-ready", str(ready_file))
    source = source.replace("/tmp/supervisor", str(runtime_dir))
    isolated_script.write_text(source, encoding="utf-8")

    fake_bin = tmp_path / "supervisor-bin"
    fake_bin.mkdir()
    _write_executable(
        fake_bin / "flock",
        (
            f'exec "{sys.executable}" - "$@" <<\'PY\'\n'
            "import fcntl\n"
            "import sys\n"
            "import time\n"
            "\n"
            "args = sys.argv[1:]\n"
            "timeout = None\n"
            "fd_arg = None\n"
            "index = 0\n"
            "while index < len(args):\n"
            "    arg = args[index]\n"
            "    if arg in ('-w', '--timeout'):\n"
            "        timeout = float(args[index + 1])\n"
            "        index += 2\n"
            "    elif arg.startswith('--timeout='):\n"
            "        timeout = float(arg.split('=', 1)[1])\n"
            "        index += 1\n"
            "    elif arg in ('-x', '--exclusive'):\n"
            "        index += 1\n"
            "    else:\n"
            "        fd_arg = arg\n"
            "        index += 1\n"
            "fd = int(fd_arg)\n"
            "if timeout is None:\n"
            "    fcntl.flock(fd, fcntl.LOCK_EX)\n"
            "    raise SystemExit(0)\n"
            "deadline = time.monotonic() + timeout\n"
            "while True:\n"
            "    try:\n"
            "        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)\n"
            "        raise SystemExit(0)\n"
            "    except BlockingIOError:\n"
            "        if time.monotonic() >= deadline:\n"
            "            raise SystemExit(1)\n"
            "        time.sleep(0.01)\n"
            "PY\n"
        ),
    )
    _write_executable(
        fake_bin / "supervisorctl",
        (
            'printf "supervisorctl %s\\n" "$*" >> "$CALL_LOG"\n'
            'case " $* " in\n'
            '  *" pid "*)\n'
            '    if [ "$CTL_HANGS_BEFORE_START" = "1" ] && '
            '[ -e "$SUPERVISOR_SOCKET" ]; then\n'
            '      sleep 4\n'
            '    fi\n'
            '    if [ "$PID_CONNECTED" = "1" ] || '
            '{ [ "$CTL_RECOVERS" = "1" ] && [ -f "$STARTED_FILE" ]; }; then\n'
            '      echo 12345\n'
            '      exit 0\n'
            '    fi\n'
            '    ;;\n'
            '  *" status "*)\n'
            '    if [ "$CTL_RECOVERS" = "1" ] && [ -f "$STARTED_FILE" ]; then\n'
            '      exit 0\n'
            '    fi\n'
            '    ;;\n'
            'esac\n'
            'exit 1\n'
        ),
    )
    _write_executable(
        fake_bin / "supervisord",
        (
            'printf "supervisord %s\\n" "$*" >> "$CALL_LOG"\n'
            'touch "$STARTED_FILE"\n'
            'if [ "$SUPERVISORD_LEAKS_STDIO" = "1" ]; then\n'
            '  (sleep 4) &\n'
            'fi\n'
            f'exit {supervisord_rc}\n'
        ),
    )
    env = {
        **os.environ,
        "HOME": str(tmp_path / "home"),
        "PATH": f"{fake_bin}:/usr/bin:/bin",
        "CALL_LOG": str(calls_file),
        "STARTED_FILE": str(started_file),
        "SUPERVISOR_SOCKET": str(runtime_dir / "supervisor.sock"),
        "CTL_RECOVERS": "1" if supervisorctl_recovers else "0",
        "PID_CONNECTED": "1" if pid_connected else "0",
        "CTL_HANGS_BEFORE_START": (
            "1" if supervisorctl_hangs_before_start else "0"
        ),
        "SUPERVISORD_LEAKS_STDIO": "1" if supervisord_leaks_stdio else "0",
        "SVC_SUPERVISORCTL_TIMEOUT_SECONDS": supervisorctl_timeout_seconds,
        "SVC_SUPERVISOR_LOCK_TIMEOUT_SECONDS": (
            supervisor_lock_timeout_seconds
        ),
    }
    ensure_command = "; ".join(
        "_svc_ensure_supervisord" for _ in range(ensure_calls)
    )
    result = subprocess.run(
        [
            "bash",
            "-c",
            f'source "{isolated_script}"; {ensure_command}',
        ],
        capture_output=True,
        text=True,
        env=env,
        timeout=10,
    )
    calls = calls_file.read_text(encoding="utf-8") if calls_file.exists() else ""
    return result, ready_file, calls


def _run_bashrc_cli(
    tmp_path: Path,
    option: str,
    *,
    plugin_rc: int = 0,
    upgrade_rc: int = 0,
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    """Exercise the real CLI dispatch with slow functions replaced."""
    call_log = tmp_path / "bashrc-cli-calls.log"
    script = tmp_path / "bashrc-cli.sh"
    source = BASHRC_EXTRA.read_text(encoding="utf-8")
    marker = "# CLI entry:"
    overrides = f'''\
_install_svc_wrappers() {{ echo wrappers >> "$CALL_LOG"; return 0; }}
_install_superpowers() {{ echo superpowers >> "$CALL_LOG"; return {plugin_rc}; }}
_upgrade_claude_code() {{ echo upgrade >> "$CALL_LOG"; return {upgrade_rc}; }}
'''
    script.write_text(
        source.replace(marker, overrides + marker, 1),
        encoding="utf-8",
    )
    result = subprocess.run(
        ["bash", str(script), option],
        capture_output=True,
        text=True,
        env={**os.environ, "CALL_LOG": str(call_log)},
        timeout=10,
    )
    calls = (
        call_log.read_text(encoding="utf-8").splitlines()
        if call_log.exists()
        else []
    )
    return result, calls


def test_install_wrappers_cli_skips_optional_prewarm(tmp_path: Path) -> None:
    result, calls = _run_bashrc_cli(tmp_path, "--install-wrappers")

    assert result.returncode == 0, result.stderr
    assert calls == ["wrappers"]


def test_optional_prewarm_keeps_upgrade_failure_nonfatal(tmp_path: Path) -> None:
    result, calls = _run_bashrc_cli(
        tmp_path,
        "--prewarm-optional",
        upgrade_rc=9,
    )

    assert result.returncode == 0, result.stderr
    assert calls == ["superpowers", "upgrade"]


def test_optional_prewarm_surfaces_plugin_failure(tmp_path: Path) -> None:
    result, calls = _run_bashrc_cli(
        tmp_path,
        "--prewarm-optional",
        plugin_rc=7,
    )

    assert result.returncode != 0
    assert calls == ["superpowers", "upgrade"]


def test_supervisor_ready_sentinel_is_revalidated(tmp_path: Path) -> None:
    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        ready_exists=True,
    )

    assert result.returncode != 0
    assert not ready_file.exists()
    assert "supervisorctl" in calls


def test_supervisor_ready_reused_when_daemon_pid_is_reachable(
    tmp_path: Path,
) -> None:
    """Stopped children make status nonzero but do not mean daemon death."""
    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        ready_exists=True,
        pid_connected=True,
    )

    assert result.returncode == 0, result.stderr
    assert ready_file.exists()
    assert " pid" in calls
    assert not any(
        line.startswith("supervisord ")
        for line in calls.splitlines()
    )


def test_supervisor_start_failure_does_not_write_ready(tmp_path: Path) -> None:
    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        supervisord_rc=7,
    )

    assert result.returncode != 0
    assert not ready_file.exists()
    assert "supervisord" in calls


def test_supervisor_start_failure_accepts_concurrent_recovery(
    tmp_path: Path,
) -> None:
    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        supervisord_rc=7,
        supervisorctl_recovers=True,
    )

    assert result.returncode == 0, result.stderr
    assert ready_file.exists()
    call_lines = calls.splitlines()
    start_index = next(
        index
        for index, line in enumerate(call_lines)
        if line.startswith("supervisord ")
    )
    assert any(
        line.startswith("supervisorctl ")
        for line in call_lines[start_index + 1 :]
    )


def test_supervisor_bootstrap_is_serialized_across_processes(
    tmp_path: Path,
) -> None:
    runtime_dir = tmp_path / "supervisor"
    ready_file = tmp_path / ".supervisord-ready"
    started_file = tmp_path / "supervisord-started"
    calls_file = tmp_path / "supervisor-calls.log"
    isolated_script = tmp_path / "bashrc-extra.sh"
    source = BASHRC_EXTRA.read_text(encoding="utf-8")
    source = source.replace("/tmp/.supervisord-ready", str(ready_file))
    source = source.replace("/tmp/supervisor", str(runtime_dir))
    isolated_script.write_text(source, encoding="utf-8")

    fake_bin = tmp_path / "supervisor-bin"
    fake_bin.mkdir()
    _write_executable(
        fake_bin / "flock",
        (
            f'exec "{sys.executable}" -c '
            "'import fcntl, sys; fcntl.flock(int(sys.argv[-1]), fcntl.LOCK_EX)' "
            '"$@"\n'
        ),
    )
    _write_executable(
        fake_bin / "supervisorctl",
        (
            'printf "supervisorctl %s\\n" "$*" >> "$CALL_LOG"\n'
            '[ -f "$STARTED_FILE" ] && echo 12345 && exit 0\n'
            'exit 1\n'
        ),
    )
    _write_executable(
        fake_bin / "supervisord",
        (
            'printf "supervisord %s\\n" "$*" >> "$CALL_LOG"\n'
            'sleep 0.2\n'
            'touch "$STARTED_FILE"\n'
        ),
    )
    env = {
        **os.environ,
        "HOME": str(tmp_path / "home"),
        "PATH": f"{fake_bin}:/usr/bin:/bin",
        "CALL_LOG": str(calls_file),
        "STARTED_FILE": str(started_file),
    }
    command = [
        "bash",
        "-c",
        f'source "{isolated_script}"; _svc_ensure_supervisord',
    ]
    first = subprocess.Popen(command, env=env)
    second = subprocess.Popen(command, env=env)
    assert first.wait(timeout=5) == 0
    assert second.wait(timeout=5) == 0

    calls = calls_file.read_text(encoding="utf-8").splitlines()
    assert sum(line.startswith("supervisord ") for line in calls) == 1


def test_supervisor_ready_written_after_control_socket_recovers(
    tmp_path: Path,
) -> None:
    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        supervisorctl_recovers=True,
    )

    assert result.returncode == 0, result.stderr
    assert ready_file.exists()
    call_lines = calls.splitlines()
    start_index = next(
        index
        for index, line in enumerate(call_lines)
        if line.startswith("supervisord ")
    )
    assert any(
        line.startswith("supervisorctl ")
        for line in call_lines[start_index + 1 :]
    )


def test_supervisor_stale_dead_pid_and_hung_control_probe_self_heal(
    tmp_path: Path,
) -> None:
    dead_process = subprocess.Popen(["true"])
    dead_process.wait(timeout=1)
    started_at = time.monotonic()

    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        ready_exists=True,
        stale_pid=dead_process.pid,
        supervisorctl_hangs_before_start=True,
        supervisorctl_recovers=True,
        supervisorctl_timeout_seconds="0.1",
    )

    assert result.returncode == 0, result.stderr
    assert time.monotonic() - started_at < 3
    assert "supervisorctl pid probe timed out" in result.stderr
    assert ready_file.exists()
    assert not (tmp_path / "supervisor" / "supervisord.pid").exists()
    assert not (tmp_path / "supervisor" / "supervisor.sock").exists()
    assert any(
        line.startswith("supervisord ")
        for line in calls.splitlines()
    )


def test_supervisord_start_does_not_leak_bootstrap_capture_pipes(
    tmp_path: Path,
) -> None:
    started_at = time.monotonic()

    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        supervisorctl_recovers=True,
        supervisord_leaks_stdio=True,
        supervisorctl_timeout_seconds="0.1",
    )

    assert result.returncode == 0, result.stderr
    assert time.monotonic() - started_at < 3
    assert ready_file.exists()
    assert "supervisord " in calls


def test_supervisord_child_does_not_retain_bootstrap_lock(
    tmp_path: Path,
) -> None:
    started_at = time.monotonic()

    result, ready_file, calls = _run_supervisor_ensure(
        tmp_path,
        supervisorctl_recovers=True,
        supervisord_leaks_stdio=True,
        supervisorctl_timeout_seconds="0.1",
        supervisor_lock_timeout_seconds="0.2",
        ensure_calls=2,
    )

    assert result.returncode == 0, result.stderr
    assert time.monotonic() - started_at < 3
    assert ready_file.exists()
    assert sum(
        line.startswith("supervisord ")
        for line in calls.splitlines()
    ) == 1


def test_supervisor_bootstrap_lock_wait_is_bounded(
    tmp_path: Path,
) -> None:
    runtime_dir = tmp_path / "supervisor"
    runtime_dir.mkdir()
    lock_ready = tmp_path / "lock-ready"
    lock_holder = subprocess.Popen(
        [
            sys.executable,
            "-c",
            (
                "import fcntl, pathlib, sys, time; "
                "handle = open(sys.argv[1], 'w'); "
                "fcntl.flock(handle, fcntl.LOCK_EX); "
                "pathlib.Path(sys.argv[2]).touch(); "
                "time.sleep(float(sys.argv[3]))"
            ),
            str(runtime_dir / ".bootstrap.lock"),
            str(lock_ready),
            "4",
        ],
    )
    try:
        deadline = time.monotonic() + 2
        while not lock_ready.exists() and time.monotonic() < deadline:
            time.sleep(0.01)
        assert lock_ready.exists(), (
            "lock holder did not acquire bootstrap lock"
        )
        started_at = time.monotonic()

        result, _, _ = _run_supervisor_ensure(
            tmp_path,
            supervisor_lock_timeout_seconds="0.1",
        )

        assert result.returncode != 0
        assert time.monotonic() - started_at < 2
        assert (
            "supervisor bootstrap lock timed out after 0.1s"
            in result.stderr
        )
    finally:
        lock_holder.terminate()
        lock_holder.wait(timeout=2)


def test_svc_start_keeps_user_local_supervisorctl_on_parent_path(
    tmp_path: Path,
) -> None:
    """The parent svc-start shell must retain the bootstrap PATH repair."""
    runtime_dir = tmp_path / "supervisor"
    ready_file = tmp_path / ".supervisord-ready"
    started_file = tmp_path / "supervisord-started"
    calls_file = tmp_path / "supervisor-calls.log"
    isolated_script = tmp_path / "bashrc-extra.sh"
    source = BASHRC_EXTRA.read_text(encoding="utf-8")
    source = source.replace("/tmp/.supervisord-ready", str(ready_file))
    source = source.replace("/tmp/supervisor", str(runtime_dir))
    isolated_script.write_text(source, encoding="utf-8")

    home_dir = tmp_path / "home"
    user_bin = home_dir / ".local/bin"
    user_bin.mkdir(parents=True)
    system_bin = tmp_path / "system-bin"
    system_bin.mkdir()
    _write_executable(system_bin / "flock", "exit 0\n")
    _write_executable(
        system_bin / "fuser",
        'printf "fuser %s\\n" "$*" >> "$CALL_LOG"\n',
    )
    _write_executable(
        user_bin / "supervisord",
        (
            'printf "supervisord %s\\n" "$*" >> "$CALL_LOG"\n'
            'touch "$STARTED_FILE"\n'
        ),
    )
    _write_executable(
        user_bin / "supervisorctl",
        (
            'printf "supervisorctl %s\\n" "$*" >> "$CALL_LOG"\n'
            'case " $* " in\n'
            '  *" pid "*) [ -f "$STARTED_FILE" ] && exit 0 ;;\n'
            '  *) exit 0 ;;\n'
            'esac\n'
            'exit 1\n'
        ),
    )

    result = subprocess.run(
        [
            "bash",
            "-c",
            (
                f'source "{isolated_script}"; '
                f'svc-start frontend 5173 "{tmp_path}" '
                "printf --port 5173"
            ),
        ],
        capture_output=True,
        text=True,
        env={
            **os.environ,
            "HOME": str(home_dir),
            "PATH": f"{system_bin}:/usr/bin:/bin",
            "CALL_LOG": str(calls_file),
            "STARTED_FILE": str(started_file),
            "WORKSPACE_DIR": str(tmp_path / "workspace"),
            "SVC_SUPERVISORCTL_TIMEOUT_SECONDS": "0.2",
        },
        timeout=10,
    )

    calls = calls_file.read_text(encoding="utf-8").splitlines()
    assert result.returncode == 0, result.stderr
    assert (runtime_dir / "conf.d/frontend.conf").exists()
    for action in ("reread", "update", "restart frontend"):
        assert any(action in call for call in calls), (
            f"missing supervisorctl {action}: {calls}"
        )


def _run_svc(
    tmp_path: Path,
    command: str,
    *,
    agent_id: str | None,
    service: dict | None,
    service_name: str = "frontend",
) -> tuple[subprocess.CompletedProcess[str], str]:
    workspace = tmp_path / "workspace"
    _write_services(workspace, service, name=service_name)
    fake_bin, call_log = _fake_commands(tmp_path)
    env = {
        **os.environ,
        "WORKSPACE_DIR": str(workspace),
        "PATH": f"{fake_bin}:{os.environ.get('PATH', '')}",
        "CALL_LOG": str(call_log),
        "SERVICE_OWNERSHIP_HELPER": str(SERVICE_OWNER_HELPER),
    }
    if agent_id is None:
        env.pop("AGENT_ID", None)
    else:
        env["AGENT_ID"] = agent_id

    shell = (
        f'source "{BASHRC_EXTRA}"\n'
        "_svc_ensure_supervisord() { "
        "mkdir -p /tmp/supervisor/conf.d; return 0; }\n"
        f"{command}\n"
    )
    result = subprocess.run(
        ["bash", "-c", shell],
        capture_output=True,
        text=True,
        env=env,
        timeout=10,
    )
    calls = call_log.read_text(encoding="utf-8") if call_log.exists() else ""
    return result, calls


@pytest.fixture
def runner_service() -> dict:
    return {
        "port": 5173,
        "framework": "vite",
        "agents": ["frontend-agent", "ui-agent"],
        "initializer_agent": "initializer-agent",
        "service_runners": ["frontend-agent"],
    }


def test_svc_start_rejects_repo_collaborator_before_fuser(
    tmp_path: Path,
    runner_service: dict,
) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5173 /tmp npm run dev -- --port 5173",
        agent_id="ui-agent",
        service=runner_service,
    )

    assert result.returncode != 0
    assert "not a service runner" in result.stderr
    assert "fuser" not in calls


@pytest.mark.parametrize("agent_id", [None, ""])
def test_svc_start_fails_closed_without_agent_identity(
    tmp_path: Path,
    runner_service: dict,
    agent_id: str | None,
) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5173 /tmp npm run dev -- --port 5173",
        agent_id=agent_id,
        service=runner_service,
    )

    assert result.returncode != 0
    assert "AGENT_ID" in result.stderr
    assert "fuser" not in calls


def test_svc_start_fails_closed_when_owner_is_missing(tmp_path: Path) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5173 /tmp npm run dev -- --port 5173",
        agent_id="frontend-agent",
        service={
            "port": 5173,
            "agents": ["frontend-agent"],
        },
    )

    assert result.returncode != 0
    assert "no service runner" in result.stderr
    assert "fuser" not in calls


def test_svc_start_fails_closed_when_service_is_missing(tmp_path: Path) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5173 /tmp npm run dev -- --port 5173",
        agent_id="frontend-agent",
        service=None,
    )

    assert result.returncode != 0
    assert "not declared" in result.stderr
    assert "fuser" not in calls


def test_svc_start_rejects_wrong_port_before_fuser(
    tmp_path: Path,
    runner_service: dict,
) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5174 /tmp npm run dev -- --port 5174",
        agent_id="frontend-agent",
        service=runner_service,
    )

    assert result.returncode != 0
    assert "port 5174" in result.stderr
    assert "fuser" not in calls


def test_svc_start_allows_initializer_runner(
    tmp_path: Path,
    runner_service: dict,
) -> None:
    result, calls = _run_svc(
        tmp_path,
        "svc-start frontend 5173 /tmp npm run dev -- --port 5173",
        agent_id="initializer-agent",
        service=runner_service,
    )

    assert result.returncode == 0, result.stderr
    assert "fuser -k 5173/tcp" in calls
    assert "supervisorctl" in calls


@pytest.mark.parametrize("verb", ["svc-stop", "svc-restart"])
def test_service_lifecycle_rejects_non_runner(
    tmp_path: Path,
    runner_service: dict,
    verb: str,
) -> None:
    result, calls = _run_svc(
        tmp_path,
        f"{verb} frontend",
        agent_id="ui-agent",
        service=runner_service,
    )

    assert result.returncode != 0
    assert "not a service runner" in result.stderr
    assert "supervisorctl" not in calls


def _run_guard(
    tmp_path: Path,
    command: str,
    *,
    agent_id: str | None,
    service: dict,
    ss_output: str = "",
) -> subprocess.CompletedProcess[str]:
    workspace = tmp_path / "workspace"
    _write_services(workspace, service)
    fake_bin = tmp_path / "guard-bin"
    fake_bin.mkdir()
    _write_executable(fake_bin / "ss", f"cat <<'EOF'\n{ss_output}\nEOF\n")
    env = {
        **os.environ,
        "WORKSPACE_DIR": str(workspace),
        "PATH": f"{fake_bin}:{os.environ.get('PATH', '')}",
        "SERVICE_OWNERSHIP_HELPER": str(SERVICE_OWNER_HELPER),
    }
    if agent_id is None:
        env.pop("AGENT_ID", None)
    else:
        env["AGENT_ID"] = agent_id
    payload = json.dumps({
        "tool_name": "Bash",
        "tool_input": {"command": command},
    })
    return subprocess.run(
        [str(SERVICE_GUARD)],
        input=payload,
        capture_output=True,
        text=True,
        env=env,
        timeout=10,
    )


@pytest.mark.parametrize(
    "command",
    [
        "fuser -k 5173/tcp",
        "svc-stop frontend",
        "svc-restart frontend",
    ],
)
def test_modern_guard_blocks_non_runner_destructive_commands(
    tmp_path: Path,
    runner_service: dict,
    command: str,
) -> None:
    result = _run_guard(
        tmp_path,
        command,
        agent_id="ui-agent",
        service=runner_service,
    )

    assert result.returncode == 2
    assert "service runner" in result.stderr


def test_modern_guard_blocks_non_runner_kill_for_listening_service_pid(
    tmp_path: Path,
    runner_service: dict,
) -> None:
    result = _run_guard(
        tmp_path,
        "kill -9 4242",
        agent_id="ui-agent",
        service=runner_service,
        ss_output=(
            'LISTEN 0 511 0.0.0.0:5173 0.0.0.0:* '
            'users:(("node",pid=4242,fd=19))'
        ),
    )

    assert result.returncode == 2
    assert "service runner" in result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "/usr/bin/fuser -k 5173/tcp",
        "/bin/kill -9 4242",
    ],
)
def test_modern_guard_blocks_absolute_destructive_commands(
    tmp_path: Path,
    runner_service: dict,
    command: str,
) -> None:
    result = _run_guard(
        tmp_path,
        command,
        agent_id="ui-agent",
        service=runner_service,
        ss_output=(
            'LISTEN 0 511 0.0.0.0:5173 0.0.0.0:* '
            'users:(("node",pid=4242,fd=19))'
        ),
    )

    assert result.returncode == 2
    assert "service runner" in result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "fuser -k 5173/tcp",
        "svc-stop frontend",
        "svc-restart frontend",
        "kill -9 4242",
    ],
)
def test_modern_guard_allows_runner_destructive_commands(
    tmp_path: Path,
    runner_service: dict,
    command: str,
) -> None:
    result = _run_guard(
        tmp_path,
        command,
        agent_id="frontend-agent",
        service=runner_service,
        ss_output=(
            'LISTEN 0 511 0.0.0.0:5173 0.0.0.0:* '
            'users:(("node",pid=4242,fd=19))'
        ),
    )

    assert result.returncode == 0, result.stderr


def test_service_env_only_assigns_my_port_to_runner(
    tmp_path: Path,
    runner_service: dict,
) -> None:
    services_path = _write_services(tmp_path / "workspace", runner_service)

    runner = subprocess.run(
        ["bash", str(SERVICE_ENV), str(services_path), "frontend-agent"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    initializer = subprocess.run(
        ["bash", str(SERVICE_ENV), str(services_path), "initializer-agent"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    collaborator = subprocess.run(
        ["bash", str(SERVICE_ENV), str(services_path), "ui-agent"],
        capture_output=True,
        text=True,
        timeout=10,
    )

    assert runner.returncode == 0, runner.stderr
    assert "FRONTEND_PORT=5173" in runner.stdout
    assert "MY_SERVICE_PORT=5173" in runner.stdout
    assert initializer.returncode == 0, initializer.stderr
    assert "MY_SERVICE_PORT=5173" in initializer.stdout
    assert collaborator.returncode == 0, collaborator.stderr
    assert "FRONTEND_PORT=5173" in collaborator.stdout
    assert "MY_SERVICE_PORT" not in collaborator.stdout


def test_agent_start_passes_only_agent_id_to_service_env() -> None:
    source = AGENT_START.read_text(encoding="utf-8")
    env_block = source.split("# ── D4:", 1)[1].split(
        "# ── Claude Code slash commands", 1,
    )[0]

    assert '_AID="${AGENT_ID:-}"' in env_block
    assert "AGENT_ROLE" not in env_block
    assert 'bash "$_SERVICE_ENV_HELPER" "$_SVC_JSON" "$_AID"' in env_block
