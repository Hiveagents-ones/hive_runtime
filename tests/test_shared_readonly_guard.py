"""Authorization tests for the shared workspace PreToolUse guard."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import pytest


GUARD = (
    Path(__file__).resolve().parents[1]
    / "agent"
    / "hooks"
    / "shared-readonly-guard.sh"
)


def _run_guard(
    tmp_path: Path,
    *,
    agent_id: str | None,
    role: str,
    tool_name: str,
    tool_input: dict[str, str],
    runners: list[str] | None = None,
    initializer: str | None = None,
) -> subprocess.CompletedProcess[str]:
    workspace = tmp_path / "workspace"
    shared = workspace / "shared"
    shared.mkdir(parents=True, exist_ok=True)
    (shared / "services.json").write_text(
        json.dumps(
            {
                "services": {
                    "main": {
                        "port": 5173,
                        "service_runners": (
                            ["frontend-agent"]
                            if runners is None
                            else runners
                        ),
                        "initializer_agent": initializer,
                    }
                }
            }
        ),
        encoding="utf-8",
    )
    env = {
        **os.environ,
        "AGENT_ROLE": role,
        "WORKSPACE_DIR": str(workspace),
    }
    if agent_id is None:
        env.pop("AGENT_ID", None)
    else:
        env["AGENT_ID"] = agent_id
    return subprocess.run(
        ["bash", str(GUARD)],
        input=json.dumps(
            {"tool_name": tool_name, "tool_input": tool_input}
        ),
        capture_output=True,
        text=True,
        env=env,
        timeout=10,
    )


def test_service_runner_can_write_own_exact_startup_manifest(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_frontend-agent.json"
        },
    )

    assert result.returncode == 0, result.stderr


def test_service_runner_cannot_write_manifest_through_bash(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/shared/startup_frontend-agent.json"
            )
        },
    )

    assert result.returncode == 2
    assert "Write/Edit" in result.stderr


def test_non_runner_cannot_write_own_startup_manifest(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_backend-agent.json"
        },
    )

    assert result.returncode == 2
    assert "service runner" in result.stderr


def test_runner_cannot_write_another_agents_startup_manifest(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_backend-agent.json"
        },
    )

    assert result.returncode == 2


def test_contract_owner_cannot_modify_orchestrator_services(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={"file_path": "/workspace/shared/services.json"},
    )

    assert result.returncode == 2
    assert "orchestrator-managed" in result.stderr


def test_contract_owner_can_still_write_api_contract(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/contracts/api_spec.json"
        },
    )

    assert result.returncode == 0, result.stderr


def test_contract_owner_cannot_modify_services_through_python(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "python3 -c \"open('/workspace/shared/services.json', "
                "'w').write('{}')\""
            )
        },
    )

    assert result.returncode == 2
    assert "not provably read-only" in result.stderr


def test_contract_owner_must_use_write_tool_for_api_contract(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/shared/contracts/api_spec.json"
            )
        },
    )

    assert result.returncode == 2
    assert "Write/Edit" in result.stderr


def test_runner_cannot_mix_own_manifest_with_topology_write(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/shared/startup_frontend-agent.json; "
                "printf '%s' '{}' > /workspace/shared/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_legacy_startup_manifest_is_immutable_for_contract_owner(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_manifest.json"
        },
    )

    assert result.returncode == 2


def test_shared_reads_remain_allowed(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={"command": "cat /workspace/shared/services.json"},
    )

    assert result.returncode == 0, result.stderr


def test_contract_owner_cannot_modify_services_after_cd(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "cd /workspace/shared && "
                "printf '%s' '{}' > services.json"
            )
        },
    )

    assert result.returncode == 2


def test_contract_owner_cannot_modify_services_through_variable(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "P=/workspace/shared/services.json; "
                "printf '%s' '{}' > \"$P\""
            )
        },
    )

    assert result.returncode == 2


def test_non_owner_cannot_remove_services_through_python(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "python3 -c \"import os; "
                "os.remove('/workspace/shared/services.json')\""
            )
        },
    )

    assert result.returncode == 2


def test_dot_segment_cannot_bypass_topology_protection(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={"file_path": "/workspace/./shared/services.json"},
    )

    assert result.returncode == 2


def test_shell_quote_concatenation_cannot_bypass_topology_protection(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/shared/ser''vices.json"
            )
        },
    )

    assert result.returncode == 2


def test_symlink_alias_cannot_bypass_topology_protection(
    tmp_path: Path,
) -> None:
    workspace = tmp_path / "workspace"
    shared = workspace / "shared"
    shared.mkdir(parents=True)
    (shared / "services.json").write_text("{}", encoding="utf-8")
    (workspace / "alias").symlink_to(shared, target_is_directory=True)
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={"file_path": str(workspace / "alias" / "services.json")},
    )

    assert result.returncode == 2


def test_empty_runner_list_fails_closed(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_frontend-agent.json"
        },
        runners=[],
    )

    assert result.returncode == 2


def test_missing_agent_identity_fails_closed(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id=None,
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_frontend-agent.json"
        },
    )

    assert result.returncode == 2


def test_initializer_can_write_own_exact_startup_manifest(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="initializer-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/startup_initializer-agent.json"
        },
        runners=[],
        initializer="initializer-agent",
    )

    assert result.returncode == 0, result.stderr


def test_shared_alias_allows_runner_exact_manifest(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={"file_path": "/shared/startup_frontend-agent.json"},
    )

    assert result.returncode == 0, result.stderr


def test_custom_workspace_path_allows_runner_exact_manifest(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Write",
        tool_input={
            "file_path": str(
                tmp_path
                / "workspace"
                / "shared"
                / "startup_frontend-agent.json"
            )
        },
    )

    assert result.returncode == 0, result.stderr


def test_nested_contract_file_named_services_is_not_topology(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Write",
        tool_input={
            "file_path": "/workspace/shared/contracts/services.json"
        },
    )

    assert result.returncode == 0, result.stderr


def test_common_shared_read_pipeline_remains_allowed(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "ls /workspace/shared/startup_*.json 2>/dev/null "
                "|| echo missing"
            )
        },
    )

    assert result.returncode == 0, result.stderr


def test_find_output_action_cannot_overwrite_topology(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "find /workspace/shared -maxdepth 1 "
                "-fprint /workspace/shared/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_long_sed_in_place_flag_cannot_modify_topology(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "sed --in-place 's/frontend/backend/' "
                "/workspace/shared/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_newline_cannot_hide_second_shared_mutation(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "cat /workspace/shared/services.json\n"
                "rm /workspace/shared/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_command_substitution_cannot_hide_shared_redirect(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                '"$(printf /workspace/shared)/services.json"'
            )
        },
    )

    assert result.returncode == 2


def test_glob_cannot_hide_shared_redirect(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > /workspace/sh*/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_ansi_quote_cannot_hide_shared_redirect(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/sha$'red'/services.json"
            )
        },
    )

    assert result.returncode == 2


@pytest.mark.parametrize(
    "command",
    [
        (
            "sort -o /workspace/shared/services.json "
            "/tmp/input"
        ),
        "uniq /tmp/input /workspace/shared/services.json",
    ],
)
def test_read_command_write_options_are_blocked(
    tmp_path: Path,
    command: str,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="backend-agent",
        role="code-backend",
        tool_name="Bash",
        tool_input={"command": command},
    )

    assert result.returncode == 2


def test_rg_preprocessor_cannot_execute_against_shared(tmp_path: Path) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "rg --pre /bin/rm needle "
                "/workspace/shared/services.json"
            )
        },
    )

    assert result.returncode == 2


def test_glob_redirect_cannot_write_nested_shared_contract(
    tmp_path: Path,
) -> None:
    result = _run_guard(
        tmp_path,
        agent_id="frontend-agent",
        role="code-frontend",
        tool_name="Bash",
        tool_input={
            "command": (
                "printf '%s' '{}' > "
                "/workspace/sh*/contracts/api_spec.json"
            )
        },
    )

    assert result.returncode == 2
