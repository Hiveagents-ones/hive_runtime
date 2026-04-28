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
# v145: also grep repo source for `field = 'X'` literals to recover
# enum candidates (single-curl can't see all values; grepping the
# implementation can).
# v146: extend with required/optional inference + multi-status code
# collection.  Goal: catch frontend bugs where the call site assumes
# a 200-only response or treats an optional response field as guaranteed
# present.
import re as _re

_REPO_ROOT_DEFAULT = os.environ.get(
    "PEER_COMM_REPO_ROOT", os.getcwd() or "/workspace"
)
_ENUM_GREP_EXTS = ('.ts', '.tsx', '.js', '.jsx', '.py', '.go', '.rs')
_ENUM_GREP_SKIP_DIRS = {'node_modules', '__pycache__', '.git', 'dist', 'build', '.next'}
_ENUM_MAX_VALUES = 10
_ENUM_MAX_FILES_SCANNED = 200

# v146 — patterns indicating a field is optional.
# Python: `field: Optional[X]`, `field: X | None`, `field: X = None`,
#   `field = Field(default=None)`, `field = Field(default_factory=...)`
# TS:     `field?:`, `field: ... | undefined`, `field: ... | null`
# Zod:    `field: z.<X>(...).optional()`, `.nullish()`, `.nullable()`
# pyd v2: `field: X = None`
_OPTIONAL_PY_RE_TPL = (
    r"\b{f}\b[ \t]*:[ \t]*"
    r"(?:Optional\[|[\w\[\]\,\s\.]+?\|[ \t]*None\b|[^=\n]+=[ \t]*None\b"
    r"|[^=\n]+=[ \t]*Field\([^)]*default(?:_factory)?[ \t]*=[ \t]*(?:None|lambda|\w))"
)
_OPTIONAL_TS_RE_TPL = (
    r"\b{f}\?\s*:"
    r"|\b{f}\s*:[^=;,\n]*\|\s*(?:undefined|null)\b"
)
_OPTIONAL_ZOD_RE_TPL = (
    r"\b{f}\s*:\s*z\.[\w()\.]+\.(?:optional|nullish|nullable)\(\)"
)


def _extract_required_for_field(field_name: str, repo_root: str) -> bool | None:
    """Return False if any optional marker found for ``field_name``,
    else None (undetermined — leave required-flag absent on the
    schema entry).

    Conservative: we **never** return True.  A bare ``field: str`` in
    Python is *technically* required, but if the model is also used in
    a partial-update context (PATCH) it's effectively optional; we'd
    rather under-mark than over-mark since the contract-check gate
    treats absent ``required`` as "schema didn't say".

    Heuristic: scan repo for any optional pattern matching the field
    name; first hit wins.  ≤200 files scanned (cap shared with enum).
    """
    root = Path(repo_root)
    if not root.exists() or not root.is_dir():
        return None
    fe = _re.escape(field_name)
    pat_py = _re.compile(_OPTIONAL_PY_RE_TPL.format(f=fe))
    pat_ts = _re.compile(_OPTIONAL_TS_RE_TPL.format(f=fe))
    pat_zod = _re.compile(_OPTIONAL_ZOD_RE_TPL.format(f=fe))
    files_scanned = 0
    for fp in root.rglob('*'):
        if files_scanned >= _ENUM_MAX_FILES_SCANNED:
            break
        if not fp.is_file() or fp.suffix not in _ENUM_GREP_EXTS:
            continue
        if any(p in _ENUM_GREP_SKIP_DIRS for p in fp.parts):
            continue
        files_scanned += 1
        try:
            text = fp.read_text(errors='ignore')
        except (OSError, UnicodeDecodeError):
            continue
        if field_name not in text:
            continue
        if fp.suffix == '.py':
            if pat_py.search(text):
                return False
        else:
            if pat_ts.search(text) or pat_zod.search(text):
                return False
    return None


# v146 — status code collection patterns.
# Python:   `status_code=NNN`, `Response(status_code=NNN)`,
#           `HTTPException(status_code=NNN)`, `Response(NNN, ...)`,
#           `return Response(..., status=NNN)` (Django REST),
#           `status.HTTP_XXX_NAME`
# TS/JS:    `res.status(NNN)`, `.status(NNN)`, `statusCode: NNN`,
#           `new Response(..., { status: NNN })`
# Go:       `w.WriteHeader(NNN)`, `http.Status<Name>` (resolve later)
_STATUS_NUMBER_RE = _re.compile(
    r"(?:status(?:_code)?\s*[=:]\s*|"
    r"\.status\(|"
    r"WriteHeader\(|"
    r"HTTPException\([^)]*status_code\s*=\s*|"
    r"new\s+Response\([^)]*status\s*:\s*)"
    r"(\d{3})\b"
)
_STATUS_HTTP_NAME_RE = _re.compile(
    r"\bstatus\.HTTP_(\d{3})_[A-Z_]+\b"
)
# Path token in source: e.g. `'/api/tasks/{id}'` or `"/api/tasks/:id"`.
# We normalize the spec path's `{x}` → either form before matching.
_STATUS_MAX_PATH_LINES = 200  # window above/below path occurrence


def _normalize_path_for_grep(path: str) -> list[str]:
    """Return possible source-form variants of an OpenAPI path.

    Spec path uses ``/api/tasks/{id}``.  FastAPI / Express / Koa
    sources may also use ``/api/tasks/:id``.  We yield both forms so
    the caller can substring-match.
    """
    variants = {path}
    # FastAPI/Flask style is the canonical form; convert to express-style.
    variants.add(_re.sub(r"\{([^}]+)\}", r":\1", path))
    return list(variants)


def _extract_status_codes_for_path(
    path: str, method: str, repo_root: str,
    seed_codes: list[int] | None = None,
) -> list[int]:
    """Collect HTTP status codes mentioned within ±200 lines of the
    route definition for ``path``.

    Returns sorted list (with ``seed_codes`` merged in — typically the
    actual status from the verify curl).  Empty/[seed] if no route
    file is found.

    Heuristic: locate any source line containing the path string
    (``/api/tasks/{id}`` or its express-style ``/api/tasks/:id``
    counterpart), then scan a 200-line window for ``status_code=NNN``,
    ``.status(NNN)``, ``status.HTTP_NNN_NAME``, ``WriteHeader(NNN)``,
    etc.  Skips 1xx/3xx (rare in REST handlers, often false positives
    from headers).
    """
    seeds = list(seed_codes or [])
    root = Path(repo_root)
    if not root.exists() or not root.is_dir():
        return sorted(set(seeds))
    variants = _normalize_path_for_grep(path)
    found: set[int] = set(seeds)
    files_scanned = 0
    for fp in root.rglob('*'):
        if files_scanned >= _ENUM_MAX_FILES_SCANNED:
            break
        if not fp.is_file() or fp.suffix not in _ENUM_GREP_EXTS:
            continue
        if any(p in _ENUM_GREP_SKIP_DIRS for p in fp.parts):
            continue
        files_scanned += 1
        try:
            text = fp.read_text(errors='ignore')
        except (OSError, UnicodeDecodeError):
            continue
        if not any(v in text for v in variants):
            continue
        lines = text.splitlines()
        # Find every line with a path variant; for each, scan a window.
        hit_indices: list[int] = []
        for idx, line in enumerate(lines):
            if any(v in line for v in variants):
                hit_indices.append(idx)
        if not hit_indices:
            continue
        # Merge overlapping windows so we don't scan the same span 3x.
        scanned_spans: list[tuple[int, int]] = []
        for hi in hit_indices:
            lo = max(0, hi - _STATUS_MAX_PATH_LINES)
            up = min(len(lines), hi + _STATUS_MAX_PATH_LINES + 1)
            if scanned_spans and lo <= scanned_spans[-1][1]:
                scanned_spans[-1] = (scanned_spans[-1][0], max(scanned_spans[-1][1], up))
            else:
                scanned_spans.append((lo, up))
        for lo, up in scanned_spans:
            window = "\n".join(lines[lo:up])
            for m in _STATUS_NUMBER_RE.finditer(window):
                try:
                    code = int(m.group(1))
                except (TypeError, ValueError):
                    continue
                if 200 <= code < 600:
                    found.add(code)
            for m in _STATUS_HTTP_NAME_RE.finditer(window):
                try:
                    code = int(m.group(1))
                except (TypeError, ValueError):
                    continue
                if 200 <= code < 600:
                    found.add(code)
    return sorted(found)


def _extract_enum_for_field(field_name: str, repo_root: str) -> list[str] | None:
    """Grep repo source for ``field_name = 'X'`` patterns to infer enum.

    Heuristic: look for ``<field>: 'X'`` / ``<field> = "X"`` /
    ``<field> === 'X'`` / ``z.enum(['todo','done'])`` /
    ``Literal['todo','done']`` patterns.  Skip values >30 chars or
    containing whitespace (those are sentences, not enum tags).

    Returns ``None`` if 0 hits or >10 distinct values (not a finite
    enum — likely a free-form string field).
    """
    root = Path(repo_root)
    if not root.exists() or not root.is_dir():
        return None
    pat_assign = _re.compile(
        rf"\b{_re.escape(field_name)}\b\s*[:=]+\s*['\"]([^'\"\s]{{1,30}})['\"]"
    )
    # z.enum(['a','b']) and Literal['a','b'] — extract field-context
    # candidates: only used if the assignment scan also hit field_name.
    pat_enum_call = _re.compile(
        r"(?:z\.enum|Literal)\s*\(\s*\[([^\]]+)\]"
    )
    seen: set[str] = set()
    files_scanned = 0
    for fp in root.rglob('*'):
        if files_scanned >= _ENUM_MAX_FILES_SCANNED:
            break
        if not fp.is_file() or fp.suffix not in _ENUM_GREP_EXTS:
            continue
        if any(p in _ENUM_GREP_SKIP_DIRS for p in fp.parts):
            continue
        files_scanned += 1
        try:
            text = fp.read_text(errors='ignore')
        except (OSError, UnicodeDecodeError):
            continue
        # First pass: direct assignment of field_name.
        for m in pat_assign.finditer(text):
            val = m.group(1)
            if val and not val.startswith('$') and not val.startswith('{'):
                seen.add(val)
            if len(seen) > _ENUM_MAX_VALUES:
                return None  # too many → not a finite enum
        # Second pass: only fire if a field_name occurrence is near a
        # z.enum / Literal call (cheap proximity check on the same line).
        if field_name in text:
            for line in text.splitlines():
                if field_name not in line:
                    continue
                for m in pat_enum_call.finditer(line):
                    inner = m.group(1)
                    for tok in inner.split(','):
                        tok = tok.strip().strip("'\"")
                        if tok and len(tok) <= 30 and ' ' not in tok:
                            seen.add(tok)
                if len(seen) > _ENUM_MAX_VALUES:
                    return None
    if not seen or len(seen) > _ENUM_MAX_VALUES:
        return None
    return sorted(seen)


def _infer_schema(body, repo_root: str | None = None) -> dict | None:
    """Return ``{"fields": [{"name": k, "type": tname}, ...]}`` for a
    JSON object body, or ``None`` for primitives / arrays where field
    names are not meaningful at the top level.

    v145: For string fields, also try to recover an ``enum`` list by
    grepping the repo source (``repo_root`` defaults to
    ``$PEER_COMM_REPO_ROOT`` or cwd).  Skipped silently on failure.

    v146: For every field, also try to recover a ``required`` flag
    by grepping for optional markers (``Optional[...]``, ``X | None``,
    ``field?:``, ``.optional()``).  We only emit ``required: false``
    when an optional marker is found — undetermined fields stay silent
    so contract-check can't false-positive on them.

    Two levels deep — most APIs put real payload under a wrapper key
    like ``{"data": {...}, "code": 200}``.  We surface both levels so
    frontend reading either ``r.data`` or ``r.X`` is checkable.
    """
    if not isinstance(body, dict):
        return None
    rr = repo_root or _REPO_ROOT_DEFAULT

    def _decorate(name: str, tname: str) -> dict:
        entry: dict = {"name": name, "type": tname}
        if rr:
            # v145 — enum recovery for string fields.
            if tname == "string":
                try:
                    enum_vals = _extract_enum_for_field(name, rr)
                except Exception:
                    enum_vals = None
                if enum_vals:
                    entry["enum"] = enum_vals
            # v146 — required-flag recovery (any type).
            try:
                req = _extract_required_for_field(name, rr)
            except Exception:
                req = None
            if req is False:
                entry["required"] = False
        return entry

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
        entry = _decorate(str(key), tname)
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
                sub.append(_decorate(str(sk), stype))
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
                    # v146 — collect all HTTP status codes the handler
                    # may emit, beyond just the verify-call's 2xx.
                    # Frontend often assumes "success → 200" and breaks
                    # when handler returns 201 / 204; also misses 4xx
                    # branches (404 not-found, 422 validation) that the
                    # error-handling path needs to cover.
                    try:
                        all_codes = _extract_status_codes_for_path(
                            path, method, _REPO_ROOT_DEFAULT,
                            seed_codes=[code],
                        )
                    except Exception:
                        all_codes = [code]
                    if all_codes and all_codes != [code]:
                        meta["status_codes"] = all_codes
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
