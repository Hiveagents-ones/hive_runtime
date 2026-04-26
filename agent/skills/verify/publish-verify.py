#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""/verify skill's publish step — framework-agnostic.

Scans api_spec.json for endpoints with status=='claimed' and owner==self,
curls each endpoint against the local service, records response_examples,
transitions status to 'published', and writes a mailbox event.

All failure modes exit 0 (silent skip) so /verify's other contracts are
unaffected. fcntl.flock prevents multi-backend lost-update races.
"""
from __future__ import annotations

import fcntl
import json
import os
import subprocess
import sys
import time
import traceback
from pathlib import Path

# Make hooks helpers importable
_HOOKS = os.environ.get("PEER_COMM_HOOKS_DIR", "/opt/agent/hooks")
if _HOOKS not in sys.path:
    sys.path.insert(0, _HOOKS)

try:
    from _common import CONTRACTS_DIR, EVENTS_DIR, ms_timestamp  # type: ignore
except Exception:
    CONTRACTS_DIR = Path(os.environ.get(
        "PEER_COMM_CONTRACTS_DIR", "/workspace/shared/contracts"
    ))
    EVENTS_DIR = Path(os.environ.get(
        "PEER_COMM_EVENTS_DIR", "/workspace/shared/events"
    ))

    def ms_timestamp() -> int:  # type: ignore
        return int(time.time() * 1000)


SPEC_PATH = CONTRACTS_DIR / "api_spec.json"
AGENT_ID = os.environ.get("AGENT_ID", "unknown-agent")
SERVICE_PORT = (os.environ.get("MY_SERVICE_PORT", "").strip()
                or os.environ.get("SERVICE_PORT", "8000"))
BASE_URL = f"http://localhost:{SERVICE_PORT}"


# v134 layer-3 — infer response schema from actual JSON body.
def _infer_schema(body) -> dict | None:
    """Return ``{"fields": [{"name": k, "type": tname}, ...]}`` for a
    JSON object body, or ``None`` for primitives / arrays where field
    names are not meaningful at the top level.

    Two levels deep — most APIs put real payload under a wrapper key
    like ``{"data": {...}, "code": 200}``.  We surface both levels so
    frontend reading either ``r.data`` or ``r.X`` is checkable.
    """
    if not isinstance(body, dict):
        return None
    fields: list[dict] = []
    for key, val in body.items():
        tname = type(val).__name__
        # python types → js-ish: dict→object, list→array, str→string,
        # int/float→number, bool→boolean, NoneType→null
        tname = {
            "dict": "object", "list": "array",
            "str": "string", "int": "number", "float": "number",
            "bool": "boolean", "NoneType": "null",
        }.get(tname, tname)
        entry: dict = {"name": str(key), "type": tname}
        # one-level-deep nested fields
        if isinstance(val, dict):
            sub = []
            for sk, sv in list(val.items())[:30]:
                stype = type(sv).__name__
                stype = {
                    "dict": "object", "list": "array", "str": "string",
                    "int": "number", "float": "number", "bool": "boolean",
                    "NoneType": "null",
                }.get(stype, stype)
                sub.append({"name": str(sk), "type": stype})
            if sub:
                entry["fields"] = sub
        fields.append(entry)
    return {"fields": fields, "source": "inferred"}


def _load_spec_with_fallback() -> dict:
    if not SPEC_PATH.exists():
        return {}
    try:
        raw = SPEC_PATH.read_text()
    except OSError:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        try:
            from json_repair import loads as _jr  # type: ignore
            return _jr(raw)
        except Exception:
            return {}


def _atomic_write_spec(spec: dict) -> bool:
    try:
        tmp = SPEC_PATH.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(spec, indent=2, ensure_ascii=False))
        tmp.replace(SPEC_PATH)
        return True
    except Exception:
        return False


def _curl(method: str, path: str, body: dict | None) -> tuple[int, str]:
    cmd = ["curl", "-sS", "--max-time", "5", "-w", "\n%{http_code}"]
    if method.upper() != "GET":
        cmd += ["-X", method.upper(), "-H", "Content-Type: application/json"]
        if body is not None:
            cmd += ["-d", json.dumps(body)]
    cmd.append(f"{BASE_URL}{path}")
    try:
        out = subprocess.run(
            cmd, capture_output=True, text=True, timeout=8
        )
        combined = out.stdout
    except (subprocess.TimeoutExpired, OSError):
        return 0, ""
    parts = combined.rsplit("\n", 1)
    body_text = parts[0] if len(parts) == 2 else combined
    code_str = parts[1] if len(parts) == 2 else ""
    try:
        return int(code_str), body_text
    except ValueError:
        return 0, body_text


def _write_event(published: list[str]) -> None:
    if not published:
        return
    try:
        EVENTS_DIR.mkdir(parents=True, exist_ok=True)
        ts = ms_timestamp()
        evt = {
            "from": AGENT_ID,
            "event_type": "contracts_published",
            "target": "",
            "ts": ts,
            "payload": {"endpoints": published},
        }
        evt_file = EVENTS_DIR / f"evt_{ts}_{AGENT_ID}.json"
        tmp = evt_file.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(evt, indent=2, ensure_ascii=False))
        tmp.replace(evt_file)
    except Exception:
        pass


def _write_health(ok_count: int, skip_count: int, error: str | None = None) -> None:
    try:
        EVENTS_DIR.mkdir(parents=True, exist_ok=True)
        rec = {
            "agent_id": AGENT_ID,
            "ts": ms_timestamp(),
            "published_count": ok_count,
            "skipped_count": skip_count,
            "error": error,
            "last_attempt_at": time.strftime(
                "%Y-%m-%dT%H:%M:%SZ", time.gmtime()
            ),
        }
        (EVENTS_DIR / ".last-publish.json").write_text(
            json.dumps(rec, indent=2, ensure_ascii=False),
        )
    except Exception:
        pass


def main() -> int:
    if os.environ.get("HIVECORE_PEER_PUSH", "1") == "0":
        return 0
    if not SPEC_PATH.exists():
        return 0

    lock_path = SPEC_PATH.with_suffix(".lock")
    published: list[str] = []
    skipped: list[str] = []

    try:
        CONTRACTS_DIR.mkdir(parents=True, exist_ok=True)
        with open(lock_path, "w") as lock_fh:
            try:
                fcntl.flock(lock_fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except (OSError, BlockingIOError):
                _write_health(0, 0, "flock_busy")
                return 0

            try:
                spec = _load_spec_with_fallback()
                if not isinstance(spec, dict):
                    spec = {}
                paths = spec.get("paths") if isinstance(
                    spec.get("paths"), dict
                ) else {}
                if not isinstance(paths, dict):
                    paths = {}

                for path, meta in list(paths.items()):
                    if not isinstance(meta, dict):
                        continue
                    if meta.get("status") != "claimed":
                        continue
                    owner = meta.get("owner")
                    if owner and owner != AGENT_ID:
                        continue  # not mine

                    method = meta.get("method", "GET")
                    sample_req = meta.get("sample_request")

                    try:
                        code, body = _curl(method, path, sample_req)
                    except Exception:
                        skipped.append(path)
                        continue

                    if not code or code >= 400:
                        skipped.append(path)
                        continue

                    try:
                        body_json = json.loads(body) if body else None
                    except json.JSONDecodeError:
                        body_json = {"raw": body}

                    meta["status"] = "published"
                    meta["response_examples"] = [
                        {"status": code, "body": body_json},
                    ]
                    # v134 layer-3: infer response_schema from actual body so
                    # downstream contract-check can flag frontend reading a
                    # field name that does not exist in the real response
                    # (round 461 v131 RCA: access_token vs auth_token, ~10
                    # reqs cascade fail).  Inferred schema only fills fields
                    # not already supplied by the architect's data_models —
                    # arch is source of truth, inference is fallback.
                    inferred = _infer_schema(body_json)
                    if inferred:
                        existing = meta.get("response_schema") or {}
                        if isinstance(existing, dict) and existing.get("fields"):
                            # architect already declared fields — keep as
                            # primary; expose inferred separately for diff.
                            meta["inferred_response_schema"] = inferred
                        else:
                            # no architect schema — promote inferred to
                            # primary so contract-check has something to
                            # check against.
                            meta["response_schema"] = inferred
                    published.append(path)

                    # Atomic per-endpoint write preserves prior progress
                    spec["paths"] = paths
                    _atomic_write_spec(spec)
            finally:
                try:
                    fcntl.flock(lock_fh, fcntl.LOCK_UN)
                except Exception:
                    pass
    except Exception:
        _write_health(
            len(published), len(skipped),
            traceback.format_exc()[-200:],
        )
        return 0

    _write_event(published)
    _write_health(len(published), len(skipped))

    # v128 主线 4 — completeness self-check.
    # After this run, count my-owner endpoints still status=claimed.
    # If non-zero, surface them on stderr so the LLM (Claude Code
    # reflects stderr to next turn) sees a concrete to-do list and
    # cannot legitimately claim "task done" while half its endpoints
    # are unimplemented.  Round 461 v126 R2: backend missed 3 reqs
    # (CRUD/DB/notify) — they were claimed but never published.
    try:
        spec_after = _load_spec_with_fallback() or {}
        paths_after = spec_after.get("paths") or {}
        if isinstance(paths_after, dict):
            still_claimed = []
            mine_total = 0
            for p, m in paths_after.items():
                if not isinstance(m, dict):
                    continue
                owner = m.get("owner") or ""
                if owner and owner != AGENT_ID:
                    continue
                mine_total += 1
                if m.get("status") == "claimed":
                    still_claimed.append((m.get("method", "GET"), p))
            if still_claimed:
                ratio = (mine_total - len(still_claimed)) / max(
                    mine_total, 1
                )
                lines = [
                    f"[publish-verify] INCOMPLETE: "
                    f"{len(still_claimed)}/{mine_total} of your "
                    f"endpoints are still status=claimed "
                    f"({ratio:.0%} published).",
                    "Each claimed endpoint represents an unfinished "
                    "API your team is waiting on.  Implement the "
                    "handler, ensure the service is running, then "
                    "re-run /verify.",
                    "",
                    "Still claimed:",
                ]
                for meth, p in still_claimed[:30]:
                    lines.append(f"  {meth} {p}")
                if len(still_claimed) > 30:
                    lines.append(
                        f"  ... and {len(still_claimed) - 30} more"
                    )
                sys.stderr.write("\n".join(lines) + "\n")
                # rc=0 — the run itself succeeded; INCOMPLETE is a
                # warning surfaced via stderr to the LLM (Claude Code
                # reflects stderr next turn). Treating it as a
                # process error would break /verify orchestration
                # idempotency.
            else:
                sys.stderr.write(
                    f"[publish-verify] OK: {mine_total} owner-"
                    f"endpoint(s) all published\n"
                )
    except Exception as exc:
        sys.stderr.write(
            f"[publish-verify] completeness check failed: {exc}\n"
        )
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
