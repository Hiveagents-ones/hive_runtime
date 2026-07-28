"""Behavior tests for deploy-side service runner authorization."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess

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
