# -*- coding: utf-8 -*-
"""Shared helpers for peer-comm push hooks.

Single-source of truth for:
- spec/event path resolution
- cursor I/O (per-agent read position)
- event filtering (cursor + target + from-self)
- event formatting to user-facing text

Fail silent: any helper returns a safe default on I/O or parse error.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path


EVENTS_DIR = Path(os.environ.get(
    "PEER_COMM_EVENTS_DIR", "/workspace/shared/events"
))
CONTRACTS_DIR = Path(os.environ.get(
    "PEER_COMM_CONTRACTS_DIR", "/workspace/shared/contracts"
))
CURSOR_DIR = EVENTS_DIR / ".read-cursors"


def load_peers() -> dict:
    """Load team peers from TEAM_PEERS env var or home fallback file."""
    raw = os.environ.get("TEAM_PEERS", "").strip()
    if raw:
        try:
            return json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            pass
    peers_file = Path(os.path.expanduser("~/.claude/team_peers.json"))
    if peers_file.is_file():
        try:
            return json.loads(peers_file.read_text())
        except (OSError, json.JSONDecodeError):
            pass
    return {}


def load_spec() -> dict:
    """Load api_spec.json, return {} on any failure (missing / malformed)."""
    spec_path = CONTRACTS_DIR / "api_spec.json"
    if not spec_path.exists():
        return {}
    try:
        data = json.loads(spec_path.read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def read_cursor(agent_id: str) -> int:
    """Read this agent's last-consumed event ts. Returns 0 on missing/malformed."""
    cursor_file = CURSOR_DIR / f"{agent_id}.cursor"
    if not cursor_file.exists():
        return 0
    try:
        return int(cursor_file.read_text().strip() or "0")
    except (OSError, ValueError):
        return 0


def write_cursor(agent_id: str, ts: int) -> None:
    """Atomically write this agent's cursor; silent on failure."""
    try:
        CURSOR_DIR.mkdir(parents=True, exist_ok=True)
        cursor_file = CURSOR_DIR / f"{agent_id}.cursor"
        tmp = cursor_file.with_suffix(".cursor.tmp")
        tmp.write_text(str(int(ts)))
        tmp.replace(cursor_file)
    except Exception:
        pass  # silent skip -- hook must not fail


def list_new_events(agent_id: str) -> list[dict]:
    """List events with ts > cursor, target in ('', agent_id), from != self.

    Corrupted event files are skipped. Returned events are sorted by ts.
    """
    if not EVENTS_DIR.exists():
        return []
    cursor = read_cursor(agent_id)
    out = []
    for path in sorted(EVENTS_DIR.glob("evt_*.json")):
        try:
            data = json.loads(path.read_text())
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(data, dict):
            continue
        ts = data.get("ts", 0)
        if not isinstance(ts, (int, float)) or ts <= cursor:
            continue
        target = data.get("target", "")
        if target not in ("", agent_id):
            continue
        if data.get("from") == agent_id:
            continue  # don't echo self's events
        out.append(data)
    return out


def format_event(evt: dict) -> str:
    """Render one event as a user-facing [Peer Mailbox] line."""
    etype = evt.get("event_type", "")
    frm = evt.get("from", "unknown")
    if etype == "contracts_published":
        endpoints = (evt.get("payload") or {}).get("endpoints") or []
        if not endpoints:
            return f"[Peer Mailbox] {frm} sent contracts_published (payload empty)."
        n = len(endpoints)
        return (
            f"[Peer Mailbox] {frm} published {n} contract(s): "
            f"{', '.join(endpoints)}. "
            f"Schemas in /workspace/shared/contracts/api_spec.json. "
            f"If you have a mock for any of these, replace it with a real call."
        )
    return f"[Peer Mailbox] {frm} {etype}: {(evt.get('payload') or {})}"


def ms_timestamp() -> int:
    """Millisecond-precision UNIX timestamp."""
    return int(time.time() * 1000)
