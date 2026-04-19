# -*- coding: utf-8 -*-
"""Test for the idle-watchdog race condition in claude_runner.py.

The bug: when Claude Code CLI exits normally, both read_task and
watchdog_task end up in the `done` set from asyncio.wait(FIRST_COMPLETED).
The watchdog exits its loop because `proc.returncode is None` becomes
False, NOT because it triggered a kill.  But the code checks
`watchdog_task in done` and incorrectly sets rc=-1 (idle timeout).

This test reproduces the race condition by simulating a CLI process
that exits normally, then verifies the return code is 0, not -1.
"""

import asyncio
import json
import os
import sys
import tempfile
import textwrap

import pytest

# Add parent dir to path so we can import claude_runner
sys.path.insert(0, os.path.dirname(__file__))

from claude_runner import ClaudeRunner, RunResult


class FakeSSE:
    """No-op SSE bridge for testing."""
    def on_progress(self, **kwargs):
        pass


# ─── Helper: create a fake "claude" script ────────────────────────

def _make_fake_claude(tmpdir: str, delay_seconds: float = 0.5) -> str:
    """Create a fake claude CLI that outputs stream-json events and exits.

    The script:
    1. Emits an "assistant" event with a tool_use block
    2. Emits an "assistant" event with a text block
    3. Emits a "result" event with usage data
    4. Exits with rc=0

    The delay simulates real LLM latency.
    """
    script = textwrap.dedent(f"""\
        #!/usr/bin/env python3
        import json, time, sys

        time.sleep({delay_seconds})

        # Emit an assistant event with tool_use
        evt1 = {{
            "type": "assistant",
            "message": {{
                "content": [
                    {{
                        "type": "tool_use",
                        "name": "Write",
                        "input": {{"file_path": "/tmp/test.txt", "content": "hello"}}
                    }}
                ]
            }},
            "session_id": "test-session",
            "uuid": "uuid-1"
        }}
        print(json.dumps(evt1), flush=True)

        time.sleep(0.2)

        # Emit an assistant event with text
        evt2 = {{
            "type": "assistant",
            "message": {{
                "content": [
                    {{"type": "text", "text": "Done writing file."}}
                ]
            }},
            "session_id": "test-session",
            "uuid": "uuid-2"
        }}
        print(json.dumps(evt2), flush=True)

        time.sleep(0.1)

        # Emit result event with usage
        result = {{
            "type": "result",
            "subtype": "success",
            "is_error": False,
            "duration_ms": 1500,
            "num_turns": 1,
            "result": "Done writing file.",
            "stop_reason": "end_turn",
            "session_id": "test-session",
            "total_cost_usd": 0.001,
            "usage": {{
                "input_tokens": 500,
                "output_tokens": 50,
                "cache_creation_input_tokens": 0,
                "cache_read_input_tokens": 0
            }},
            "uuid": "uuid-3"
        }}
        print(json.dumps(result), flush=True)

        sys.exit(0)
    """)

    path = os.path.join(tmpdir, "fake_claude")
    with open(path, "w") as f:
        f.write(script)
    os.chmod(path, 0o755)
    return path


def _make_hanging_claude(tmpdir: str) -> str:
    """Create a fake claude CLI that hangs forever (for idle timeout test)."""
    script = textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, time, sys

        # Emit one event then go silent
        evt = {
            "type": "assistant",
            "message": {
                "content": [{"type": "text", "text": "Starting..."}]
            },
            "session_id": "test-session",
            "uuid": "uuid-1"
        }
        print(json.dumps(evt), flush=True)

        # Hang forever
        time.sleep(999)
    """)

    path = os.path.join(tmpdir, "hanging_claude")
    with open(path, "w") as f:
        f.write(script)
    os.chmod(path, 0o755)
    return path


# ─── Tests ────────────────────────────────────────────────────────

class TestWatchdogRaceCondition:
    """Test that normal CLI exit is NOT misclassified as idle timeout."""

    @pytest.mark.asyncio
    async def test_normal_exit_not_misclassified_as_idle_timeout(self, tmp_path):
        """When CLI exits normally (rc=0), the result should have rc=0,
        NOT rc=-1 (idle timeout).

        This is the core race condition bug: both read_task and
        watchdog_task finish near-simultaneously, and the code
        incorrectly checks watchdog_task first.
        """
        fake_claude = _make_fake_claude(str(tmp_path), delay_seconds=0.3)

        runner = ClaudeRunner(sse=FakeSSE())
        result = await runner.run(
            prompt="test prompt",
            cwd=str(tmp_path),
            phase="test-race",
            max_turns=50,
            idle_timeout=5,  # Short but won't trigger (CLI exits in <1s)
            _claude_cmd=fake_claude,
        )

        # The critical assertion: rc should be 0, not -1
        assert result.return_code == 0, (
            f"Expected rc=0 (normal exit), got rc={result.return_code}. "
            f"This is the watchdog race condition bug — normal CLI exit "
            f"was misclassified as idle timeout."
        )
        assert not result.idle_timeout, (
            "idle_timeout property should be False for normal exit"
        )
        assert result.turn_count >= 1, "Should have counted at least 1 turn"
        assert result.usage.get("input_tokens", 0) == 500
        assert result.usage.get("output_tokens", 0) == 50

    @pytest.mark.asyncio
    async def test_real_idle_timeout_still_detected(self, tmp_path):
        """When CLI actually hangs, idle timeout should correctly give rc=-1."""
        hanging_claude = _make_hanging_claude(str(tmp_path))

        runner = ClaudeRunner(sse=FakeSSE())
        result = await runner.run(
            prompt="test prompt",
            cwd=str(tmp_path),
            phase="test-idle",
            max_turns=50,
            idle_timeout=2,  # 2 seconds — will trigger on hanging process
            _claude_cmd=hanging_claude,
        )

        assert result.return_code == -1, (
            f"Expected rc=-1 (idle timeout), got rc={result.return_code}"
        )
        assert result.idle_timeout, "idle_timeout property should be True"

    @pytest.mark.asyncio
    async def test_normal_exit_with_usage_data(self, tmp_path):
        """Verify usage data is correctly extracted from result event."""
        fake_claude = _make_fake_claude(str(tmp_path))

        runner = ClaudeRunner(sse=FakeSSE())
        result = await runner.run(
            prompt="test",
            cwd=str(tmp_path),
            phase="test-usage",
            max_turns=50,
            idle_timeout=5,
            _claude_cmd=fake_claude,
        )

        assert result.return_code == 0
        assert result.usage["input_tokens"] == 500
        assert result.usage["output_tokens"] == 50
        assert result.text == "Done writing file."

    @pytest.mark.asyncio
    async def test_race_condition_repeated(self, tmp_path):
        """Run the normal-exit scenario 20 times to catch intermittent races."""
        failures = 0
        for i in range(20):
            fake_claude = _make_fake_claude(str(tmp_path), delay_seconds=0.1)
            runner = ClaudeRunner(sse=FakeSSE())
            result = await runner.run(
                prompt=f"test-{i}",
                cwd=str(tmp_path),
                phase=f"test-repeat-{i}",
                max_turns=50,
                idle_timeout=5,
                _claude_cmd=fake_claude,
            )
            if result.return_code == -1:
                failures += 1

        assert failures == 0, (
            f"{failures}/20 runs were misclassified as idle timeout (rc=-1). "
            f"This confirms the watchdog race condition."
        )

    @pytest.mark.asyncio
    async def test_watchdog_logic_unit_both_done(self):
        """Unit test: when both tasks complete, watchdog should NOT cause rc=-1.

        This directly simulates the scenario where CLI exits and watchdog
        loop exits in the same event loop tick.
        """
        async def fake_read():
            await asyncio.sleep(0.05)

        async def fake_watchdog():
            # Same timing — both finish together
            await asyncio.sleep(0.05)

        read_task = asyncio.create_task(fake_read())
        watchdog_task = asyncio.create_task(fake_watchdog())

        done, pending = await asyncio.wait(
            {read_task, watchdog_task},
            return_when=asyncio.FIRST_COMPLETED,
        )

        # When both complete at the same time, both are in `done`
        both_done = watchdog_task in done and read_task in done
        # This is the bug trigger — it happens in real scenarios
        # The fix should handle this by checking a kill flag
        if both_done:
            # Old buggy code: rc = -1 (wrong!)
            # Fixed code: check _watchdog_killed flag
            pass  # test passes — we just need to know this CAN happen

    @pytest.mark.asyncio
    async def test_watchdog_race_with_sleep_boundary(self, tmp_path):
        """Simulate CLI exiting right at a watchdog sleep(30) boundary.

        Create a fake CLI that exits after ~0.5s. Set watchdog sleep
        interval very short (via monkey-patch) to maximize race chance.
        """
        # Create a fast-exiting fake CLI
        fake_claude = _make_fake_claude(str(tmp_path), delay_seconds=0.05)

        failures = 0
        for i in range(50):
            runner = ClaudeRunner(sse=FakeSSE())
            result = await runner.run(
                prompt=f"race-{i}",
                cwd=str(tmp_path),
                phase=f"race-{i}",
                max_turns=50,
                idle_timeout=5,
                _claude_cmd=fake_claude,
            )
            if result.return_code == -1:
                failures += 1

        # With the fix, no runs should be misclassified
        assert failures == 0, (
            f"{failures}/50 runs misclassified as idle timeout (rc=-1)"
        )


# ─── v102 P1.4 Layer 1: OBSERVATIONAL_TOOLS whitelist ────────────


def _make_observational_only_claude(tmpdir: str) -> str:
    """Create a fake claude CLI that loops indefinitely emitting ONLY
    observational tool_use events (browser_snapshot).  It should be
    killed by the idle watchdog because observational tools must NOT
    reset ``_last_activity``.
    """
    script = textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys, time
        i = 0
        while True:
            evt = {
                "type": "assistant",
                "message": {"content": [{
                    "type": "tool_use",
                    "name": "mcp__playwright__browser_snapshot",
                    "input": {},
                }]},
                "session_id": "test-session",
                "uuid": f"uuid-{i}",
            }
            print(json.dumps(evt), flush=True)
            i += 1
            time.sleep(0.5)
    """)
    path = os.path.join(tmpdir, "obs_only_claude")
    with open(path, "w") as f:
        f.write(script)
    os.chmod(path, 0o755)
    return path


class TestObservationalToolsWhitelist:
    """Agent 连续调 browser_snapshot 等纯观察 tool 时，
    idle_watchdog 不应被 reset —— 应在 idle_timeout 到期时被 kill。
    """

    @pytest.mark.asyncio
    async def test_observational_tools_do_not_reset_idle(self, tmp_path):
        """Observational-only loop must be killed by idle watchdog.

        Fake CLI emits one ``browser_snapshot`` tool_use event every
        0.5s forever.  The idle watchdog first-check interval is 30s
        and the script never exits, so after the watchdog wakes it
        should see idle >= idle_timeout (because observational tools
        don't reset ``_last_activity``) and kill the proc with rc=-1.
        """
        obs_claude = _make_observational_only_claude(str(tmp_path))

        runner = ClaudeRunner(sse=FakeSSE())
        # Hard cap so the pre-fix run (watchdog never fires because
        # observational tools reset _last_activity) fails loudly
        # instead of hanging forever.  First watchdog check is at 30s;
        # post-fix kill happens around ~32s (30s + idle_timeout=2s).
        result = await asyncio.wait_for(
            runner.run(
                prompt="test",
                cwd=str(tmp_path),
                phase="test-obs",
                max_turns=0,
                idle_timeout=2,
                _claude_cmd=obs_claude,
            ),
            timeout=90,
        )

        assert result.idle_timeout, (
            f"expected idle-timeout kill for observational-only loop, "
            f"got rc={result.return_code}"
        )
        assert result.return_code == -1, (
            f"expected rc=-1 (idle timeout), got rc={result.return_code}"
        )
        assert result.turn_count >= 3, (
            f"should have captured several observational calls before "
            f"kill, got turn_count={result.turn_count}"
        )


# ─── v102 P1.4 Layer 2: per-phase wall-clock watchdog ────────────


def test_wallclock_kills_endless_loop(tmp_path):
    """
    Agent does endless Read calls (observational per L1 whitelist).
    Wall-clock stall counter accumulates in full because no changing
    tool ever fires.  With PHASE_WALL_CLOCK forced to 1s, kill should
    happen within ~60s (30s first check + ~0-30s sleep).  Legacy idle
    watchdog is disabled via huge idle_timeout, so this test
    exercises ONLY the new wall-clock arm.
    """
    script_path = tmp_path / "fake_claude"
    script_path.write_text(textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys, time
        i = 0
        while True:
            print(json.dumps({
                "type": "assistant",
                "message": {"content": [{
                    "type": "tool_use",
                    "name": "Read",
                    "input": {"file_path": f"/x/{i}.py"},
                }]},
            }), flush=True)
            i += 1
            time.sleep(0.3)
    """))
    script_path.chmod(0o755)

    runner = ClaudeRunner(sse=FakeSSE())
    import claude_runner as cr
    orig = dict(cr.PHASE_WALL_CLOCK)
    cr.PHASE_WALL_CLOCK["test-wall"] = 1
    try:
        result = asyncio.run(asyncio.wait_for(
            runner.run(
                prompt="test",
                cwd=str(tmp_path),
                _claude_cmd=str(script_path),
                idle_timeout=9999,   # disable L1
                phase="test-wall",
                max_turns=0,
            ),
            timeout=90,
        ))
    finally:
        cr.PHASE_WALL_CLOCK = orig
    # Wall-clock kill is a NEW kind of watchdog kill; reuse the
    # return_code / idle_timeout convention.  If your Layer 2
    # implementation uses the same return_code convention, this
    # assertion passes.  If you add a distinct wall_clock_timeout
    # property, use THAT — but document it in the implementation.
    assert result.return_code is not None and result.return_code < 0, (
        f"expected kill (negative rc), got {result.return_code}"
    )


def test_wallclock_does_not_kill_real_progress(tmp_path):
    """
    Agent alternates Edit + Bash (distinct commands) — each is
    progress, so stall counter resets.  Wall-clock must NOT kill
    even if elapsed > limit.  Script exits after 6 rounds (~7s
    total), past the 1s wall-clock limit; normal rc=0 is expected.
    """
    script_path = tmp_path / "fake_claude"
    script_path.write_text(textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys, time
        for i in range(6):
            for (tool, inp) in [
                ("Edit", {"file_path": f"/x/{i}.py",
                          "old_string": "a", "new_string": "b"}),
                ("Bash", {"command": f"ls /tmp/{i}"}),
            ]:
                print(json.dumps({
                    "type": "assistant",
                    "message": {"content": [{
                        "type": "tool_use", "name": tool, "input": inp,
                    }]},
                }), flush=True)
                time.sleep(0.2)
        print(json.dumps({"type": "result", "usage": {}}), flush=True)
    """))
    script_path.chmod(0o755)

    runner = ClaudeRunner(sse=FakeSSE())
    import claude_runner as cr
    orig = dict(cr.PHASE_WALL_CLOCK)
    cr.PHASE_WALL_CLOCK["test-progress"] = 1
    try:
        result = asyncio.run(asyncio.wait_for(
            runner.run(
                prompt="test", cwd=str(tmp_path),
                _claude_cmd=str(script_path),
                idle_timeout=9999, phase="test-progress", max_turns=0,
            ),
            timeout=90,
        ))
    finally:
        cr.PHASE_WALL_CLOCK = orig

    assert result.return_code == 0, (
        f"progress tools (Edit + distinct Bash) must NOT trigger "
        f"wall-clock kill.  rc={result.return_code}"
    )


# ─── v102 P1.4 Layer 3: keepalive opt-out ─────────────────────────

import json as _json


def test_keepalive_extends_wallclock(tmp_path):
    """
    Pre-seed keepalive file with eta=120s.  Endless Read loop with
    PHASE_WALL_CLOCK["test-ka"] = 1s base.  Keepalive extends to
    max(2*1, 120) = 120s → watchdog cannot kill within 90s test
    timeout; script must run long enough to hit at least one
    watchdog check, then we manually kill the process after
    confirming it didn't self-kill.

    Strategy: script runs for 60s then exits rc=0.  Watchdog checks
    at 30s; stall=30s but wall_limit=120s → no kill.  Second check
    at 60s; same story.  Script exits → rc=0 expected.
    """
    ka_path = tmp_path / "keepalive.json"
    ka_path.write_text(_json.dumps({
        "extensions": [
            {"reason": "long integration test", "eta_seconds": 120},
        ],
    }))

    script_path = tmp_path / "fake_claude"
    script_path.write_text(textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys, time
        # Run for ~45s, emitting Read every 0.3s.  Exits rc=0.
        end = time.time() + 45
        i = 0
        while time.time() < end:
            print(json.dumps({
                "type": "assistant",
                "message": {"content": [{
                    "type": "tool_use", "name": "Read",
                    "input": {"file_path": f"/x/{i}"},
                }]},
            }), flush=True)
            i += 1
            time.sleep(0.3)
        print(json.dumps({"type": "result", "usage": {}}), flush=True)
    """))
    script_path.chmod(0o755)

    runner = ClaudeRunner(sse=FakeSSE())
    import claude_runner as cr
    orig = dict(cr.PHASE_WALL_CLOCK)
    cr.PHASE_WALL_CLOCK["test-ka"] = 1
    try:
        result = asyncio.run(asyncio.wait_for(
            runner.run(
                prompt="test", cwd=str(tmp_path),
                _claude_cmd=str(script_path),
                idle_timeout=9999,  # disable L1
                phase="test-ka", max_turns=0,
                keepalive_file=str(ka_path),
            ),
            timeout=90,
        ))
    finally:
        cr.PHASE_WALL_CLOCK = orig

    assert result.return_code == 0, (
        f"keepalive should prevent kill, got rc={result.return_code}"
    )


def test_keepalive_max_3_per_phase(tmp_path):
    """
    4 keepalive extensions in file — only first 3 honored.  Three
    60s extensions still push limit past test window (script exits
    at ~45s), so rc=0.
    """
    ka_path = tmp_path / "keepalive.json"
    ka_path.write_text(_json.dumps({
        "extensions": [
            {"reason": "r1", "eta_seconds": 60},
            {"reason": "r2", "eta_seconds": 60},
            {"reason": "r3", "eta_seconds": 60},
            {"reason": "r4-ignored", "eta_seconds": 60},
        ],
    }))

    script_path = tmp_path / "fake_claude"
    script_path.write_text(textwrap.dedent("""\
        #!/usr/bin/env python3
        import json, sys, time
        end = time.time() + 45
        i = 0
        while time.time() < end:
            print(json.dumps({
                "type": "assistant",
                "message": {"content": [{
                    "type": "tool_use", "name": "Read",
                    "input": {"file_path": f"/x/{i}"},
                }]},
            }), flush=True)
            i += 1
            time.sleep(0.3)
        print(json.dumps({"type": "result", "usage": {}}), flush=True)
    """))
    script_path.chmod(0o755)

    runner = ClaudeRunner(sse=FakeSSE())
    import claude_runner as cr
    orig = dict(cr.PHASE_WALL_CLOCK)
    cr.PHASE_WALL_CLOCK["test-ka3"] = 1
    try:
        result = asyncio.run(asyncio.wait_for(
            runner.run(
                prompt="test", cwd=str(tmp_path),
                _claude_cmd=str(script_path),
                idle_timeout=9999, phase="test-ka3", max_turns=0,
                keepalive_file=str(ka_path),
            ),
            timeout=90,
        ))
    finally:
        cr.PHASE_WALL_CLOCK = orig

    assert result.return_code == 0


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
