"""Strict MCP mode must reach the real Claude Code argv."""

import json
import os
import textwrap

import pytest

from claude_runner import ClaudeRunner


def _fake_claude(tmp_path):
    script = tmp_path / "claude"
    script.write_text(
        textwrap.dedent("""\
            #!/usr/bin/env python3
            import json
            import os
            import sys

            with open(os.environ["ARGV_CAPTURE"], "w", encoding="utf-8") as fh:
                json.dump(sys.argv[1:], fh)
            print(json.dumps({
                "type": "result",
                "subtype": "success",
                "is_error": False,
                "duration_ms": 1,
                "num_turns": 1,
                "result": "ok",
                "stop_reason": "end_turn",
                "session_id": "strict-mcp-test",
                "usage": {},
            }), flush=True)
        """),
        encoding="utf-8",
    )
    script.chmod(0o755)
    return script


async def _run_and_capture(tmp_path, *, strict_mcp_config=False):
    capture = tmp_path / (
        "strict-argv.json" if strict_mcp_config else "normal-argv.json"
    )
    fake = _fake_claude(tmp_path)
    path = f"{tmp_path}:{os.environ.get('PATH', '')}"
    strict_kwargs = (
        {"strict_mcp_config": True}
        if strict_mcp_config
        else {}
    )
    result = await ClaudeRunner().run(
        "inspect argv",
        cwd=str(tmp_path),
        mcp_config=json.dumps({"mcpServers": {"reflection": {}}}),
        idle_timeout=2,
        env={"ARGV_CAPTURE": str(capture), "PATH": path},
        **strict_kwargs,
    )
    assert result.success is True
    return json.loads(capture.read_text(encoding="utf-8"))


@pytest.mark.asyncio
async def test_strict_mcp_config_adds_cli_flag(tmp_path):
    argv = await _run_and_capture(tmp_path, strict_mcp_config=True)

    assert "--strict-mcp-config" in argv
    assert "--mcp-config" in argv


@pytest.mark.asyncio
async def test_normal_worker_does_not_add_strict_mcp_flag(tmp_path):
    argv = await _run_and_capture(tmp_path)

    assert "--strict-mcp-config" not in argv
