# -*- coding: utf-8 -*-
"""Tests for the v164 orphan-pipe EOF guard in ``ClaudeRunner.run``.

A background service the agent starts via a Bash tool (``npx serve &``)
inherits the CLI's stdout write-end. When the CLI process itself exits,
that write-end stays open in the orphaned service, so the runner's
``read()`` never observes EOF and previously froze forever. These tests
verify the runner now escapes via a bounded read + process-exit check,
without truncating normal slow streaming output.
"""
import asyncio
import os
import stat
import time

import pytest

from claude_runner import ClaudeRunner

_ASSISTANT_LINE = (
    '{"type":"assistant","message":{"content":'
    '[{"type":"text","text":"hello"}]}}'
)


def _write_script(path: str, body: str) -> str:
    """Write an executable shell script and return its path."""
    with open(path, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        f.write(body)
    os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC | stat.S_IXGRP)
    return path


def test_orphan_child_pipe_treated_as_eof(tmp_path):
    """Runner returns promptly when an orphan holds the stdout pipe.

    The script emits one assistant text line, backgrounds a long
    ``sleep`` that inherits stdout, then exits 0. The read loop must
    detect the process exit and treat the still-open pipe as EOF,
    returning within 15s with the emitted text intact.
    """
    script = _write_script(
        str(tmp_path / "orphan.sh"),
        f"echo '{_ASSISTANT_LINE}'\n"
        "sleep 30 &\n"
        "exit 0\n",
    )

    runner = ClaudeRunner()
    start = time.monotonic()
    result = asyncio.run(runner.run(
        prompt="", cwd=str(tmp_path), _claude_cmd=script,
    ))
    elapsed = time.monotonic() - start

    assert elapsed <= 15, f"orphan-pipe read did not escape in time ({elapsed:.1f}s)"
    assert result.text == "hello", f"text lost: {result.text!r}"
    assert result.return_code == 0


def test_normal_slow_streaming_not_truncated(tmp_path):
    """Slow multi-line streaming completes fully without early cut-off.

    The script emits three assistant text lines with a 1s gap between
    them (well under the 10s read timeout) and exits normally so the
    pipe EOFs. All three chunks must be captured.
    """
    line1 = '{"type":"assistant","message":{"content":[{"type":"text","text":"one"}]}}'
    line2 = '{"type":"assistant","message":{"content":[{"type":"text","text":"two"}]}}'
    line3 = '{"type":"assistant","message":{"content":[{"type":"text","text":"three"}]}}'
    script = _write_script(
        str(tmp_path / "slow.sh"),
        f"echo '{line1}'\nsleep 1\n"
        f"echo '{line2}'\nsleep 1\n"
        f"echo '{line3}'\n"
        "exit 0\n",
    )

    runner = ClaudeRunner()
    result = asyncio.run(runner.run(
        prompt="", cwd=str(tmp_path), _claude_cmd=script,
    ))

    assert result.text == "one\ntwo\nthree", f"streaming truncated: {result.text!r}"
    assert result.return_code == 0
