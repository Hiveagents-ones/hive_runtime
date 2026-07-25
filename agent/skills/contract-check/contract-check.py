#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Contract-check skill — verify frontend fetch calls match api_spec.json.

Heuristic regex-based scan + spec compare. Reports mismatches to stderr
with actionable fix instructions. Exit 0 on clean / 1 on mismatches found
(non-fatal, lets LLM read the report and fix).

Checks: Contract MISMATCH (path / method / response fields),
Response-Shape MISMATCH (top-level envelope: bare array vs object keys),
Mock-Switch Required, TODO/FIXME mock markers.

Round 335 v127 evidence: a single auth contract mismatch
(access_token vs sessionId) cascade-failed 20+ reqs. Catching this
pre-acceptance saves a whole round.

Usage:
    python3 contract-check.py [--repo /workspace/frontend]
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path


SPEC_PATH = Path(os.environ.get(
    "PEER_COMM_CONTRACTS_DIR", "/workspace/shared/contracts",
)) / "api_spec.json"

# Default search root.  Frontend agent's repo lives under one of these.
_REPO_CANDIDATES = [
    "/workspace/frontend",
    "/workspace",
]


# ── fetch-call regex patterns ────────────────────────────────────────
# Match fetch / axios.<method> / wx.request / $http.<method> calls.
# Capture method (or empty for fetch w/o options), path, body shape hint.
_PAT_AXIOS = re.compile(
    r"axios\.(?P<m>get|post|put|patch|delete)\s*\(\s*['\"`](?P<p>[^'\"`?]+)",
)
_PAT_FETCH = re.compile(
    r"fetch\s*\(\s*['\"`](?P<p>[^'\"`?]+)",
)
_PAT_WX_REQ = re.compile(
    r"wx\.request\s*\(\s*\{[^}]*url\s*:\s*['\"`](?P<p>[^'\"`?]+)[^}]*"
    r"(?:method\s*:\s*['\"`](?P<m>\w+)['\"`])?",
    re.DOTALL,
)
# Read pattern — e.g. response.data.access_token
_PAT_READ = re.compile(
    r"(?:response|res|resp|result|data)\.(?:data\.)?"
    r"(?P<f>[a-zA-Z_][a-zA-Z0-9_]*)",
)
# baseURL hardcoded
_PAT_BASE_URL = re.compile(
    r"baseURL\s*[:=]\s*['\"`](?P<u>https?://[^'\"`]+)",
)

# v129 — mock import patterns. Detect frontend pulling data from
# local mock modules so we can flag ones whose backing endpoint has
# already been published and tell the LLM to switch to real fetch.
_PAT_MOCK_IMPORT = re.compile(
    r"""(?xs)
    (?:import|from)\s+
    (?:
       (?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s+
    )?
    ['"`]
    (?P<m>(?:[./]+)?(?:[\w-]+/)*(?:mock|mocks|mockData|mockApi|fixtures|fakeData)[\w/.\-]*?)
    ['"`]
    """,
)
# Extract names referenced from mock module to help match endpoints.
_PAT_MOCK_NAME = re.compile(
    r"\bmock([A-Z]\w+)",  # mockTasks → "Tasks", mockUsers → "Users"
)

# v129 — TODO markers indicating "still using mock, switch to real
# API later". LLM-friendly pattern: when writing mock placeholder,
# the agent can naturally annotate it with a TODO comment, and we
# pick those up at verify time as a deferred-work checklist.
# Patterns recognized (case-insensitive):
#   // TODO: switch to real API
#   // FIXME: mock data
#   // @mock-pending
#   /* TODO: replace mock */
#   # TODO: real fetch (Python-style, sometimes used in JSX comments)
_PAT_TODO_MOCK = re.compile(
    r"(?im)"
    r"(?://|/\*|#|<!--)\s*"
    r"(?:TODO|FIXME|XXX|HACK|@mock-pending|MOCK)"
    r"[:\s].*?"
    r"(?:mock|fake|stub|placeholder|real api|real fetch|swap|switch)"
    r".*?$",
)


# Source-file extensions worth scanning.
_EXTS = (".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte")


def _iter_source_files(root: Path):
    """Yield source files under root, skipping node_modules / dist / .git."""
    skip_dirs = {"node_modules", "dist", "build", ".git", ".next",
                 "out", "coverage", ".cache", ".venv", "__pycache__"}
    for p in root.rglob("*"):
        if not p.is_file():
            continue
        if any(part in skip_dirs for part in p.parts):
            continue
        if p.suffix not in _EXTS:
            continue
        yield p


def _load_spec() -> dict:
    if not SPEC_PATH.exists():
        return {}
    try:
        return json.loads(SPEC_PATH.read_text())
    except Exception:
        return {}


def _normalize_path(path: str) -> str:
    """Strip query string + trailing slash for matching."""
    p = path.split("?", 1)[0].rstrip("/")
    return p or "/"


_WRAPPER_FIELDS = {"data", "body", "result", "response", "json", "ok", "status"}


_PAT_NEXT_HTTP_CALL = re.compile(
    r"(?:axios\.\w+|fetch|wx\.request)\s*\(",
)


def _extract_read_fields(text: str, start_pos: int, window: int = 400) -> list[str]:
    """v134 layer-1: scan after an HTTP call for ``response.data.X`` /
    ``r.X`` style reads, stopping at the next HTTP call so we don't
    attribute the next endpoint's reads to this one.
    """
    # Skip past the call's own opening paren so we don't see *this* call
    # as the next-call boundary.
    scan_start = start_pos
    open_paren = text.find("(", start_pos)
    if 0 < open_paren < start_pos + 100:
        scan_start = open_paren + 1
    # Find the next HTTP call after scan_start; that's our window cap.
    boundary = scan_start + window
    next_call = _PAT_NEXT_HTTP_CALL.search(text, scan_start)
    if next_call and next_call.start() < boundary:
        boundary = next_call.start()
    tail = text[scan_start:boundary]
    found: set[str] = set()
    for rm in _PAT_READ.finditer(tail):
        f = rm.group("f")
        if not f or f in _WRAPPER_FIELDS:
            continue
        if not f.isidentifier():
            continue
        found.add(f)
    return sorted(found)


def _extract_unpack_window(
    text: str, call_start: int, max_lines: int = 15,
) -> str:
    """v135: extract the source window used for response-unpack analysis.

    The window starts at the beginning of the call's own line (so
    same-line destructuring like ``const {x} = await ...`` is included)
    and extends ``max_lines`` lines below, capped at the next HTTP call
    so another endpoint's unpack code is never attributed to this one.

    Args:
        text (`str`):
            Full source text of the scanned file.
        call_start (`int`):
            Offset of the HTTP-call match inside ``text``.
        max_lines (`int`, optional):
            Number of lines to include after the call's own line.

    Returns:
        `str`:
            The extracted window text (may be empty).
    """
    line_start = text.rfind("\n", 0, call_start) + 1
    end = call_start
    for _ in range(max_lines + 1):
        nxt = text.find("\n", end)
        if nxt == -1:
            end = len(text)
            break
        end = nxt + 1
    # Cap at the next HTTP call (skip past this call's own open paren
    # so it doesn't count as its own boundary).
    scan_start = call_start
    open_paren = text.find("(", call_start)
    if 0 < open_paren < call_start + 100:
        scan_start = open_paren + 1
    nxt_call = _PAT_NEXT_HTTP_CALL.search(text, scan_start)
    if nxt_call and line_start < nxt_call.start() < end:
        end = nxt_call.start()
    return text[line_start:end]


def _scan_calls(repo: Path) -> list[dict]:
    """Yield {file, line, kind, method, path, read_fields, unpack_src}
    entries."""
    calls: list[dict] = []
    for f in _iter_source_files(repo):
        try:
            text = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        rel = str(f.relative_to(repo))

        # axios
        for m in _PAT_AXIOS.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            calls.append({
                "file": rel, "line": line_no,
                "kind": "axios",
                "method": m.group("m").upper(),
                "path": _normalize_path(m.group("p")),
                "read_fields": _extract_read_fields(text, m.start()),
                "unpack_src": _extract_unpack_window(text, m.start()),
            })
        # fetch (method usually in options dict — we treat unknown
        # as GET as a heuristic; many fetch calls use options for
        # body)
        for m in _PAT_FETCH.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            # Look ahead a few hundred chars for method: 'POST'
            tail = text[m.start():m.start() + 400]
            mm = re.search(
                r"method\s*:\s*['\"`](?P<m>\w+)", tail,
            )
            method = mm.group("m").upper() if mm else "GET"
            calls.append({
                "file": rel, "line": line_no,
                "kind": "fetch",
                "method": method,
                "path": _normalize_path(m.group("p")),
                "read_fields": _extract_read_fields(text, m.start()),
                "unpack_src": _extract_unpack_window(text, m.start()),
            })
        # wx.request
        for m in _PAT_WX_REQ.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            calls.append({
                "file": rel, "line": line_no,
                "kind": "wx.request",
                "method": (m.group("m") or "GET").upper(),
                "path": _normalize_path(m.group("p")),
                "read_fields": _extract_read_fields(text, m.start()),
                "unpack_src": _extract_unpack_window(text, m.start()),
            })
        # baseURL hardcoded
        for m in _PAT_BASE_URL.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            calls.append({
                "file": rel, "line": line_no,
                "kind": "baseURL",
                "url": m.group("u"),
            })
        # v129 — mock imports
        for m in _PAT_MOCK_IMPORT.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            mod_path = m.group("m")
            # Extract specific names imported from this mock module
            stmt = m.group(0)
            names: list[str] = []
            for nm in _PAT_MOCK_NAME.finditer(stmt):
                names.append(nm.group(1))
            calls.append({
                "file": rel, "line": line_no,
                "kind": "mock",
                "module": mod_path,
                "names": names,
            })
        # v129 — TODO/FIXME mock markers
        for m in _PAT_TODO_MOCK.finditer(text):
            line_no = text[:m.start()].count("\n") + 1
            calls.append({
                "file": rel, "line": line_no,
                "kind": "todo_mock",
                "comment": m.group(0).strip()[:200],
            })
    return calls


_OPENAPI_METHODS = ("get", "post", "put", "patch", "delete", "head", "options")


def _shape_from_examples(meta: dict) -> "tuple[str, frozenset] | None":
    """v135: derive a top-level response-shape signature from
    ``response_examples``.

    Args:
        meta (`dict`):
            One endpoint entry from api_spec.json ``paths``.

    Returns:
        `tuple[str, frozenset] | None`:
            ``("array", frozenset())`` when every example body is a bare
            array, ``("object", keys)`` (union of top-level keys) when
            every example body is an object, ``None`` when there are no
            usable examples or the examples disagree on the top-level
            kind (ambiguous — the shape check stays quiet).
    """
    kinds: set = set()
    keys: set = set()
    for ex in (meta.get("response_examples") or []):
        if not isinstance(ex, dict):
            continue
        body = ex.get("body")
        if isinstance(body, str):
            try:
                body = json.loads(body)
            except Exception:
                continue
        if isinstance(body, list):
            kinds.add("array")
        elif isinstance(body, dict):
            kinds.add("object")
            keys.update(str(k) for k in body.keys())
    if len(kinds) != 1:
        return None
    return (kinds.pop(), frozenset(keys))


def _spec_paths(spec: dict) -> dict:
    """Flatten spec to {path: {methods, response_keys}}.

    Accepts both shapes:
      - HiveCore: ``{"paths": {"/p": {"method": "POST", ...}}}``
      - OpenAPI:  ``{"paths": {"/p": {"post": {...}, "get": {...}}}}``

    Returns a ``methods`` *set* per path (one path may legitimately
    support multiple HTTP verbs in OpenAPI).  The caller checks
    ``call_method in entry["methods"]``.

    v130 evidence (round 461): contract-check's old single-method
    fallback to "GET" produced false-positive method mismatches when
    backend agents wrote the spec in OpenAPI nested shape.  LLMs
    wasted turns arguing the spec was correct (it was) and trying to
    bypass the gate.  v131 reads every OpenAPI verb key.
    """
    out: dict = {}
    paths = spec.get("paths") or {}
    if not isinstance(paths, dict):
        return out
    for path, meta in paths.items():
        if not isinstance(meta, dict):
            continue
        methods: set[str] = set()
        # Primary: HiveCore flat shape {"method": "POST"}
        flat = str(meta.get("method") or "").upper().strip()
        if flat:
            methods.add(flat)
        # Also: HiveCore can use plural "methods": ["GET", "POST"]
        flat_list = meta.get("methods")
        if isinstance(flat_list, list):
            for m in flat_list:
                if isinstance(m, str) and m.strip():
                    methods.add(m.upper().strip())
        # Fallback: OpenAPI nested shape {"post": {...}, "get": {...}}
        for verb in _OPENAPI_METHODS:
            if isinstance(meta.get(verb), dict):
                methods.add(verb.upper())
        # Last-resort default — only when nothing in meta hints method.
        if not methods:
            methods.add("GET")
        resp_keys: set[str] = set()
        # Source 1: response_examples (publish-verify's curl-captured body)
        for ex in (meta.get("response_examples") or []):
            if isinstance(ex, dict):
                body = ex.get("body")
                if isinstance(body, dict):
                    resp_keys.update(str(k) for k in body.keys())
                    # one level deep
                    for v in body.values():
                        if isinstance(v, dict):
                            resp_keys.update(str(k) for k in v.keys())
        # v134 layer-2: response_schema fields (architect declared or
        # publish-verify inferred)
        rs = meta.get("response_schema") or meta.get("inferred_response_schema")
        if isinstance(rs, dict):
            for f in rs.get("fields") or []:
                if isinstance(f, dict):
                    fn = f.get("name")
                    if fn:
                        resp_keys.add(str(fn))
                    for sub in f.get("fields") or []:
                        if isinstance(sub, dict):
                            sn = sub.get("name")
                            if sn:
                                resp_keys.add(str(sn))
        elif isinstance(rs, list):
            # alternative shape — list of fields directly
            for f in rs:
                if isinstance(f, dict) and f.get("name"):
                    resp_keys.add(str(f["name"]))
        out[_normalize_path(path)] = {
            "methods": methods,
            "resp_keys": resp_keys,
            # v135 — top-level envelope signature for the shape check.
            "resp_shape": _shape_from_examples(meta),
            "owner": meta.get("owner", ""),
            "status": meta.get("status", ""),
        }
    return out


def _check_mock_switch(
    calls: list[dict], spec_idx: dict,
) -> list[str]:
    """v129 — flag mock imports whose backing endpoint is already
    published. Returns issue strings (file:line + which endpoint to
    switch to).

    Heuristic: extract `mockX` symbol names, look for spec endpoints
    whose path contains the lowercased symbol (e.g. `mockTasks` →
    `/api/tasks`, `mockUsers` → `/users`).
    """
    out: list[str] = []
    if not spec_idx:
        return out

    # Pre-compute lowercase paths for fast match.
    spec_paths_lower = {
        p.lower(): (p, meta) for p, meta in spec_idx.items()
    }

    for c in calls:
        if c.get("kind") != "mock":
            continue
        names = c.get("names") or []
        if not names:
            # No specific name extracted — don't false-flag.
            continue
        for name in names:
            stem = name.lower()
            # Try plural -> singular too (mockTasks → tasks → task)
            stem_singular = stem.rstrip("s")
            matched_path = None
            matched_meta = None
            for path_lc, (orig_path, meta) in spec_paths_lower.items():
                if stem in path_lc or (
                    stem_singular and stem_singular in path_lc
                ):
                    matched_path = orig_path
                    matched_meta = meta
                    break
            if not matched_path:
                continue
            status = (matched_meta or {}).get("status", "")
            if status == "published":
                methods = (matched_meta or {}).get("methods") or {"GET"}
                method_label = "/".join(sorted(methods))
                out.append(
                    f"  {c['file']}:{c['line']}  "
                    f"mock import (mock{name}) — endpoint "
                    f"{method_label} {matched_path} "
                    f"is **status=published** in api_spec.json\n"
                    f"    SWITCH TO REAL FETCH: replace mock"
                    f"{name} usage with "
                    f"`fetch('{matched_path}').then(r=>r.json())` "
                    f"(or your project's HTTP client)\n"
                    f"    keeping mock when endpoint is published "
                    f"causes ux_network captured_at_all=False and "
                    f"req cascade fail at acceptance"
                )
    return out


def _looks_like_api_path(path: str) -> bool:
    """Return True when a call path plausibly targets the project API.

    Args:
        path (`str`):
            Normalized request path captured from a frontend call.

    Returns:
        `bool`:
            True for API-looking paths, False for static assets or
            external URLs (which every check skips).
    """
    return (path.startswith("/api") or path.startswith("/v1")
            or path.startswith("/health") or path.startswith("/auth")
            or "/api/" in path)


def _check_calls(calls: list[dict], spec_idx: dict) -> list[str]:
    """Return list of mismatch description strings."""
    issues: list[str] = []

    # baseURL hardcoded → flag
    for c in calls:
        if c.get("kind") != "baseURL":
            continue
        url = c["url"]
        if "localhost" in url or re.search(r"\d+\.\d+\.\d+\.\d+", url):
            issues.append(
                f"  {c['file']}:{c['line']}  hardcoded baseURL={url}\n"
                f"    fix: read services.json port or "
                f"$MY_SERVICE_PORT env, do not hardcode"
            )

    # api calls vs spec
    for c in calls:
        if c.get("kind") not in ("axios", "fetch", "wx.request"):
            continue
        path = c["path"]
        method = c["method"]

        if not _looks_like_api_path(path):
            # Probably static asset / external URL; skip.
            continue

        # Try exact path match first.
        spec_entry = spec_idx.get(path)
        if spec_entry is None:
            # Try with method-prefixed variations or without /api prefix.
            alt_path = re.sub(r"^/api(/v\d+)?", "", path) or "/"
            spec_entry = spec_idx.get(alt_path) or spec_idx.get(
                "/api" + alt_path,
            )

        if spec_entry is None:
            # No matching spec → frontend calls an undeclared endpoint.
            issues.append(
                f"  {c['file']}:{c['line']}  {method} {path}\n"
                f"    spec has NO such endpoint\n"
                f"    fix: ask backend agent (ask_peer) to add this "
                f"endpoint to api_spec.json, OR change path to one "
                f"that exists in spec"
            )
            continue

        # Method mismatch — spec_entry["methods"] is a set of allowed verbs
        spec_methods = spec_entry.get("methods") or set()
        if spec_methods and method not in spec_methods:
            allowed = "/".join(sorted(spec_methods))
            issues.append(
                f"  {c['file']}:{c['line']}  {method} {path}\n"
                f"    spec allows method={allowed} (not {method})\n"
                f"    fix: change frontend to use "
                f"{allowed} or update spec"
            )

        # v134 layer-1: response field mismatch
        # Frontend reads `r.data.X`; spec's resp_keys is the truth set.
        # We only flag when spec actually has resp_keys (otherwise we
        # have no ground truth — quiet skip).
        resp_keys = spec_entry.get("resp_keys") or set()
        read_fields = c.get("read_fields") or []
        if resp_keys and read_fields:
            missing = [
                rf for rf in read_fields
                if rf not in resp_keys
            ]
            if missing:
                # Suggest closest spec field for each missing one
                # (simple substring / prefix-based hint, no Levenshtein)
                hints = []
                for rf in missing[:5]:
                    rf_lc = rf.lower()
                    candidates = sorted(
                        rk for rk in resp_keys
                        if rf_lc in rk.lower() or rk.lower() in rf_lc
                    )
                    if candidates:
                        hints.append(
                            f"      '{rf}' → did you mean "
                            f"'{candidates[0]}'?"
                        )
                    else:
                        hints.append(f"      '{rf}' has no close match")
                spec_keys_str = ", ".join(sorted(resp_keys)[:10])
                issues.append(
                    f"  {c['file']}:{c['line']}  {method} {path}\n"
                    f"    frontend reads field(s) NOT in spec response: "
                    f"{', '.join(missing[:5])}\n"
                    f"    spec response_schema keys: {spec_keys_str}\n"
                    + "\n".join(hints) + "\n"
                    f"    fix: read the right field name (335 v127 RCA: "
                    f"front-end read access_token but spec returned "
                    f"sessionId, cascade-failed 20+ reqs)"
                )

    return issues


# v135 — Response-Shape MISMATCH support. Round 12cfc381 evidence:
# write endpoints returned an ack envelope while the frontend unpacked
# a data envelope (and, in an earlier round, {data: T} vs bare array);
# path/method checks alone can't see this class of drift.

# Top-level keys that are generic acknowledgment noise, not data.
_GENERIC_ACK_KEYS = {
    "success", "message", "msg", "code", "status", "error",
    "errors", "ok", "detail", "info",
}

# Property/method names that are legal on a bare-array body (plus the
# promise / fetch-Response members that ride the same variable names),
# so `res.data.map(...)` is never flagged as object key access.
_ARRAY_OK_PROPS = {
    "length", "map", "filter", "forEach", "find", "findIndex",
    "findLast", "findLastIndex", "reduce", "reduceRight", "slice",
    "some", "every", "sort", "concat", "join", "includes", "indexOf",
    "lastIndexOf", "push", "pop", "shift", "unshift", "flat",
    "flatMap", "at", "entries", "keys", "values", "reverse",
    "splice", "fill", "copyWithin", "toString", "toReversed",
    "toSorted", "toSpliced", "with",
    "then", "catch", "finally", "json", "text", "ok", "status",
    "headers", "body",
}

# Object key access on a likely-body variable: `data.X` covers both
# axios (`res.data.X`) and fetch (`const data = await r.json()`).
_PAT_BODY_KEY_ACCESS = re.compile(
    r"\b(?:data|json|body)\.(?P<k>[A-Za-z_$][A-Za-z0-9_$]*)",
)


def _match_path_params(call_path: str, spec_path: str) -> bool:
    """Segment-wise path match tolerating path parameters.

    Spec segments ``:id`` / ``{id}`` and call segments containing a
    template interpolation (``${...}``) match any counterpart segment;
    all other segments must be equal, and at least one wildcard segment
    must be involved (equal literal paths are handled by exact lookup).

    Args:
        call_path (`str`):
            Normalized path captured from a frontend call.
        spec_path (`str`):
            Normalized path key from api_spec.json.

    Returns:
        `bool`:
            True when the paths match segment-wise via a wildcard.
    """
    c_segs = call_path.strip("/").split("/")
    s_segs = spec_path.strip("/").split("/")
    if len(c_segs) != len(s_segs) or not any(c_segs):
        return False
    wildcard_seen = False
    for c_seg, s_seg in zip(c_segs, s_segs):
        if s_seg.startswith(":") or (
            s_seg.startswith("{") and s_seg.endswith("}")
        ):
            wildcard_seen = True
            continue
        if "${" in c_seg:
            wildcard_seen = True
            continue
        if c_seg != s_seg:
            return False
    return wildcard_seen


def _resolve_shape_entry(
    path: str, spec_idx: dict,
) -> "tuple[str, dict] | None":
    """Resolve a frontend call path to its spec entry for shape checks.

    Mirrors ``_check_calls`` resolution (exact match, then /api-prefix
    variants), then falls back to param-segment matching. An ambiguous
    param fallback (zero or multiple hits) resolves to None so the
    shape check stays quiet.

    Args:
        path (`str`):
            Normalized request path captured from a frontend call.
        spec_idx (`dict`):
            Flattened spec from ``_spec_paths``.

    Returns:
        `tuple[str, dict] | None`:
            ``(spec_path, meta)`` on an unambiguous match, else None.
    """
    if path in spec_idx:
        return path, spec_idx[path]
    alt = re.sub(r"^/api(/v\d+)?", "", path) or "/"
    for cand in (alt, "/api" + alt):
        if cand in spec_idx:
            return cand, spec_idx[cand]
    hits = [
        (sp, meta) for sp, meta in spec_idx.items()
        if _match_path_params(path, sp)
    ]
    if len(hits) == 1:
        return hits[0]
    return None


def _check_response_shape(calls: list[dict], spec_idx: dict) -> list[str]:
    """v135 — flag top-level response-envelope drift per endpoint.

    For each published endpoint whose ``response_examples`` yield an
    unambiguous top-level signature (bare array vs object key set):

    - object signature: if none of its data keys (top-level keys minus
      ``_GENERIC_ACK_KEYS``) appear near a call site that demonstrably
      reads response fields → mismatch;
    - array signature: if the unpack code does object key access on a
      likely-body variable (``data.items`` etc., array members
      whitelisted) → mismatch.

    Deliberately conservative (this check blocks commits): endpoints
    with no usable example, ack-only envelopes, unresolved call sites,
    call sites that never unpack the body, and endpoints where call
    sites disagree (any OK verdict) are all skipped.

    Args:
        calls (`list[dict]`):
            Entries from ``_scan_calls``.
        spec_idx (`dict`):
            Flattened spec from ``_spec_paths``.

    Returns:
        `list[str]`:
            Mismatch description strings (same format as
            ``_check_calls`` issues).
    """
    if not spec_idx:
        return []

    groups: dict = {}
    for c in calls:
        if c.get("kind") not in ("axios", "fetch", "wx.request"):
            continue
        path = c["path"]
        if not _looks_like_api_path(path):
            continue
        resolved = _resolve_shape_entry(path, spec_idx)
        if resolved is None:
            continue
        spec_path, meta = resolved
        if meta.get("status") != "published":
            continue
        shape = meta.get("resp_shape")
        if not shape:
            continue
        methods = meta.get("methods") or set()
        if methods and c["method"] not in methods:
            continue  # method drift is _check_calls' report, not ours
        window = c.get("unpack_src") or ""
        if not window.strip():
            continue
        # The endpoint's own URL literal must not count as key usage
        # (e.g. '/api/cart' contains the data key "cart").
        window = window.replace(path, " ").replace(spec_path, " ")

        kind, top_keys = shape
        data_keys: list = []
        if kind == "object":
            data_keys = sorted(
                k for k in top_keys if k.lower() not in _GENERIC_ACK_KEYS
            )
            if not data_keys:
                continue  # ack-only envelope — nothing to anchor on

        verdict = "unknown"
        detail = ""
        if kind == "object":
            present = any(
                re.search(r"\b" + re.escape(k) + r"\b", window)
                for k in data_keys
            )
            if present:
                verdict = "ok"
            elif c.get("read_fields"):
                # Reads response fields, but none of the data keys.
                verdict = "mismatch"
                detail = ", ".join(c["read_fields"][:5])
            # else: call site never unpacks the body — stay unknown.
        else:  # bare-array envelope
            for am in _PAT_BODY_KEY_ACCESS.finditer(window):
                if am.group("k") not in _ARRAY_OK_PROPS:
                    verdict = "mismatch"
                    detail = am.group(0)
                    break
            else:
                verdict = "ok"

        if verdict == "unknown":
            continue
        g = groups.setdefault(spec_path, {
            "kind": kind, "keys": tuple(data_keys),
            "ok": 0, "mismatch": [],
        })
        if verdict == "ok":
            g["ok"] += 1
        else:
            g["mismatch"].append((c, detail))

    issues: list[str] = []
    for spec_path in sorted(groups):
        g = groups[spec_path]
        if g["ok"] or not g["mismatch"]:
            continue  # conflicting or clean call sites — stay quiet
        for c, detail in g["mismatch"]:
            if g["kind"] == "object":
                keys_str = ", ".join(g["keys"])
                issues.append(
                    f"  {c['file']}:{c['line']}  {c['method']} {spec_path}\n"
                    f"    response-shape: spec example top-level data "
                    f"key(s) [{keys_str}] never appear in the unpack "
                    f"code (it reads: {detail})\n"
                    f"    fix: unpack the published envelope (e.g. "
                    f"`res.data.{g['keys'][0]}` or destructure "
                    f"{{{g['keys'][0]}}}), or ask backend (ask_peer) to "
                    f"change the envelope and re-publish "
                    f"response_examples"
                )
            else:
                issues.append(
                    f"  {c['file']}:{c['line']}  {c['method']} {spec_path}\n"
                    f"    response-shape: spec example is a BARE ARRAY "
                    f"but unpack code does object key access "
                    f"(`{detail}`)\n"
                    f"    fix: treat the body as an array (e.g. "
                    f"`res.data.map(...)`), or ask backend (ask_peer) "
                    f"to wrap it and re-publish response_examples"
                )
    return issues


def main() -> int:
    spec = _load_spec()
    spec_idx = _spec_paths(spec)

    repo = None
    for c in _REPO_CANDIDATES:
        p = Path(c)
        if p.is_dir():
            repo = p
            break
    if repo is None:
        sys.stderr.write(
            "[contract-check] no frontend repo found at "
            + " / ".join(_REPO_CANDIDATES) + "\n"
        )
        return 0  # silent skip — not blocking

    calls = _scan_calls(repo)
    if not calls:
        print(
            f"[contract-check] OK: no fetch/axios calls found in "
            f"{repo} (likely no API integration yet)"
        )
        return 0

    if not spec_idx:
        sys.stderr.write(
            f"[contract-check] WARN: api_spec.json empty or missing at "
            f"{SPEC_PATH}; cannot verify {len(calls)} call(s). "
            f"Backend should publish contracts via /verify first.\n"
        )
        return 0

    issues = _check_calls(calls, spec_idx)
    shape_issues = _check_response_shape(calls, spec_idx)
    mock_switch_issues = _check_mock_switch(calls, spec_idx)
    todo_items = [c for c in calls if c.get("kind") == "todo_mock"]

    fetch_calls = [c for c in calls if c.get("kind")
                   in ("axios", "fetch", "wx.request")]

    # Compose report. Each section is independent — agent must address
    # every section flagged.
    sections: list[str] = []

    if issues:
        sections.append(
            f"## Contract MISMATCH ({len(issues)}):\n"
            + "\n".join(issues)
        )

    if shape_issues:
        sections.append(
            f"## Response-Shape MISMATCH ({len(shape_issues)}):\n"
            "Frontend unpack code disagrees with the published "
            "response envelope (top-level shape).\n"
            + "\n".join(shape_issues)
        )

    if mock_switch_issues:
        sections.append(
            f"## Mock-Switch Required ({len(mock_switch_issues)}):\n"
            "These mock imports back published endpoints — switch to "
            "real fetch before /verify.\n"
            + "\n".join(mock_switch_issues)
        )

    if todo_items:
        todo_lines: list[str] = []
        for c in todo_items[:30]:
            todo_lines.append(
                f"  {c['file']}:{c['line']}  {c.get('comment','')}"
            )
        sections.append(
            f"## TODO/FIXME Mock Markers ({len(todo_items)}):\n"
            "These TODO comments mark deferred work. Before /verify, "
            "review each:\n"
            "  - if the backing endpoint is now status=published in "
            "api_spec.json → resolve the TODO by switching to real fetch\n"
            "  - if endpoint still status=claimed → keep TODO, leave "
            "mock until backend publishes\n"
            + "\n".join(todo_lines)
            + ("\n  ...(more truncated)" if len(todo_items) > 30 else "")
        )

    if not sections:
        print(
            f"[contract-check] OK: {len(fetch_calls)} fetch call(s), "
            f"all match api_spec.json. No mock-switch or TODO items pending."
        )
        return 0

    sys.stderr.write(
        f"[contract-check] {sum(len(s.splitlines()) for s in sections)} "
        f"items found across "
        f"{len(issues)+len(shape_issues)+len(mock_switch_issues)+len(todo_items)}"
        f" category check(s):\n\n"
        + "\n\n".join(sections)
        + "\n\nAddress every item above before /verify or /deliver. "
        "Contract drift / un-switched mock cascades to many requirement "
        "failures during acceptance.\n"
    )
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.stderr.write(f"[contract-check] internal error: {exc}\n")
        sys.exit(0)  # silent skip on internal error
