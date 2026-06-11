"""Transcript parser used by report-skill-usage.sh.

Counts how many times each skill name appears in *assistant* messages
of the Claude Code transcript JSONL. System / user message hits are
deliberately excluded — we only care whether the agent's output
references the skill.

Lossy heuristic (acknowledged in plan spec §5.3): an assistant that
*uses* a skill without ever mentioning the skill name doesn't count.
For knowledge-style SKILL.md skills this is rare; for stronger
fidelity we'd need a marker emitted by SKILL.md (out of scope).
"""
from __future__ import annotations

import json
import os
from typing import Any


def _blocks_to_text(content: Any) -> str:
    """Flatten an Anthropic-style content field to plain text.

    Anthropic transcripts store ``content`` as either:
    - a string (older format), or
    - a list of dict blocks with ``type`` (``text``, ``tool_use``, ...).
    """
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        out = []
        for block in content:
            if isinstance(block, dict) and block.get('type') == 'text':
                text = block.get('text', '')
                if isinstance(text, str):
                    out.append(text)
        return ' '.join(out)
    return ''


def count_skill_invocations(
    *,
    transcript_path: str,
    skill_names: list,
) -> dict:
    """Return ``{skill_name: count_in_assistant_output}``.

    Args:
        transcript_path (`str`):
            Path to the Claude Code session transcript (JSONL).
        skill_names (`list`):
            Skill names to look for.

    Returns:
        `dict`:
            Each requested skill name mapped to its assistant-message
            occurrence count. Empty skill_names => empty dict. Missing
            transcript or unreadable rows => zero for all names.
    """
    if not skill_names:
        return {}
    counts: dict = {name: 0 for name in skill_names}
    if not os.path.exists(transcript_path):
        return counts

    try:
        with open(transcript_path, 'r', encoding='utf-8') as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    row = json.loads(line)
                except Exception:  # noqa: BLE001 — one bad line doesn't abort
                    continue
                if row.get('role') != 'assistant':
                    continue
                text = _blocks_to_text(row.get('content', ''))
                if not text:
                    continue
                for name in skill_names:
                    if not name:
                        continue
                    counts[name] += text.count(name)
    except Exception:  # noqa: BLE001 — hook must never raise
        pass
    return counts
