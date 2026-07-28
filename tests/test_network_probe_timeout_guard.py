"""Behavior tests for bounded curl/wget probes in the Bash guard."""

import json
import os
import subprocess
from pathlib import Path

import pytest


HOOK = (
    Path(__file__).resolve().parents[1]
    / "agent"
    / "hooks"
    / "service-guard.sh"
)


def _run_guard(
    command: str,
    tmp_path: Path,
    *,
    tool_name: str = "Bash",
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [HOOK],
        input=json.dumps({
            "tool_name": tool_name,
            "tool_input": {"command": command},
        }),
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
        env={**os.environ, "WORKSPACE_DIR": str(tmp_path)},
    )


@pytest.mark.parametrize(
    "command",
    [
        "curl -sf http://localhost:5173/",
        "svc-restart frontend && curl -sf http://localhost:5173/",
        "/usr/bin/curl -sS http://localhost:3000/health",
        "wget -qO- http://localhost:5173/",
        "curl --connect-timeout 2 -sf http://localhost:5173/",
        "curl --max-time 0 -sf http://localhost:5173/",
        "timeout 0 curl -sf http://localhost:5173/",
        'echo "$(curl -sf http://localhost:5173/)"',
        "printf '%s\\n' http://localhost:5173/ | xargs curl -sf",
        "printf '%s\\n' http://localhost:5173/ | xargs wget -qO-",
        "busybox curl -sf http://localhost:5173/",
        "busybox wget -qO- http://localhost:5173/",
        "command curl -sf http://localhost:5173/",
        "command -p wget -qO- http://localhost:5173/",
        "curl -Hfoo:m5 http://localhost:5173/",
        "wget -Ufoo:T5 http://localhost:5173/",
    ],
)
def test_blocks_unbounded_network_probes(
    command: str,
    tmp_path: Path,
) -> None:
    result = _run_guard(command, tmp_path)

    assert result.returncode == 2
    assert "network-timeout-guard" in result.stderr
    assert "explicit timeout" in result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "curl --connect-timeout 2 --max-time 5 -sf http://localhost:5173/",
        "curl -m 5 -sf http://localhost:5173/",
        "wget --timeout=5 -qO- http://localhost:5173/",
        "wget -T 5 -qO- http://localhost:5173/",
        "timeout 5 curl -sf http://localhost:5173/",
        "timeout --signal=TERM 5s wget -qO- http://localhost:5173/",
        "svc-restart frontend && curl --max-time 5 -sf http://localhost:5173/",
        'echo "$(curl --max-time 5 -sf http://localhost:5173/)"',
        "printf '%s\\n' http://localhost:5173/ | xargs curl -m 5 -sf",
        "printf '%s\\n' http://localhost:5173/ | xargs wget --timeout=5 -qO-",
        "busybox curl -m 5 -sf http://localhost:5173/",
        "busybox wget -T 5 -qO- http://localhost:5173/",
        "timeout 5 busybox wget -qO- http://localhost:5173/",
        "printf '%s' 'curl -sf http://localhost:5173/'",
        "echo '$(curl -sf http://localhost:5173/)'",
        "rg 'wget http://' README.md",
        "command -v curl",
        "command -V wget",
        "command -pv curl",
        "type -a curl wget",
        "curl -sfm5 http://localhost:5173/",
        "wget -qT5 http://localhost:5173/",
    ],
)
def test_allows_bounded_probes_and_non_executed_mentions(
    command: str,
    tmp_path: Path,
) -> None:
    result = _run_guard(command, tmp_path)

    assert result.returncode == 0, result.stderr


def test_non_bash_tool_is_outside_network_probe_guard(tmp_path: Path) -> None:
    result = _run_guard(
        "curl -sf http://localhost:5173/",
        tmp_path,
        tool_name="Read",
    )

    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "curl --max-time 5 --max-time 0 http://localhost:5173/",
        "curl --max-time=5 -m0 http://localhost:5173/",
        "curl -m 5 --max-time=0 http://localhost:5173/",
        "curl -m5 -m 0 http://localhost:5173/",
        "wget --timeout 5 --timeout 0 http://localhost:5173/",
        "wget --timeout=5 -T0 http://localhost:5173/",
        "wget -T 5 --timeout=0 http://localhost:5173/",
        "wget -T5 -T 0 http://localhost:5173/",
    ],
)
def test_blocks_when_last_timeout_option_disables_the_bound(
    command: str,
    tmp_path: Path,
) -> None:
    result = _run_guard(command, tmp_path)

    assert result.returncode == 2
    assert "network-timeout-guard" in result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "curl --max-time 0 --max-time 5 http://localhost:5173/",
        "curl --max-time=0 -m5 http://localhost:5173/",
        "curl -m 0 --max-time=5 http://localhost:5173/",
        "curl -m0 -m 5 http://localhost:5173/",
        "wget --timeout 0 --timeout 5 http://localhost:5173/",
        "wget --timeout=0 -T5 http://localhost:5173/",
        "wget -T 0 --timeout=5 http://localhost:5173/",
        "wget -T0 -T 5 http://localhost:5173/",
    ],
)
def test_allows_when_last_timeout_option_enables_the_bound(
    command: str,
    tmp_path: Path,
) -> None:
    result = _run_guard(command, tmp_path)

    assert result.returncode == 0, result.stderr
