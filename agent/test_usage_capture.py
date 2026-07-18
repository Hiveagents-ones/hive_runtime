# -*- coding: utf-8 -*-
"""Test for per-run usage capture from the CLI ``result`` event.

Task A5: sidecar per-agent usage reporting. The CLI's ``result`` event
carries both a ``usage`` dict (token counts) and a top-level
``total_cost_usd`` field. ``claude_runner.py`` must fold both into
``RunResult.usage`` so the executor can forward them to the backend via
A2A response metadata.
"""

import asyncio
import json
import os
import sys
import tempfile
import textwrap

import pytest

sys.path.insert(0, os.path.dirname(__file__))

from claude_runner import ClaudeRunner


class FakeSSE:
    """No-op SSE bridge for testing."""
    def on_progress(self, **kwargs):
        pass


def _make_fake_claude_with_cost(tmpdir: str) -> str:
    """Fake claude CLI emitting a result event with usage + total_cost_usd."""
    script = textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys

        evt = {
            "type": "assistant",
            "message": {"content": [{"type": "text", "text": "Done."}]},
            "session_id": "test-session",
            "uuid": "uuid-1",
        }
        print(json.dumps(evt), flush=True)

        result = {
            "type": "result",
            "subtype": "success",
            "is_error": False,
            "duration_ms": 1200,
            "num_turns": 1,
            "result": "Done.",
            "stop_reason": "end_turn",
            "session_id": "test-session",
            "total_cost_usd": 0.0345,
            "usage": {
                "input_tokens": 800,
                "output_tokens": 120,
            },
            "uuid": "uuid-2",
        }
        print(json.dumps(result), flush=True)
        sys.exit(0)
    """)
    path = os.path.join(tmpdir, "fake_claude_cost")
    with open(path, "w") as f:
        f.write(script)
    os.chmod(path, 0o755)
    return path


class TestUsageCapture:
    """RunResult.usage must include total_cost_usd from the result event."""

    @pytest.mark.asyncio
    async def test_result_event_captures_total_cost_usd(self, tmp_path):
        fake_claude = _make_fake_claude_with_cost(str(tmp_path))

        runner = ClaudeRunner(sse=FakeSSE())
        result = await runner.run(
            prompt="test prompt",
            cwd=str(tmp_path),
            phase="test-usage-cost",
            max_turns=50,
            idle_timeout=5,
            _claude_cmd=fake_claude,
        )

        assert result.return_code == 0
        assert result.usage.get("input_tokens") == 800
        assert result.usage.get("output_tokens") == 120
        assert result.usage.get("total_cost_usd") == pytest.approx(0.0345)


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
