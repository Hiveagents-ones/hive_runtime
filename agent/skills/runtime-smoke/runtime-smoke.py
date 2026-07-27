#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Frontend runtime smoke check — verify dev/preview server actually
serves a non-blank page.

v130 evidence (round 491 R2): frontend agent emitted
``fix-verify-deliver success=True`` while the page was a complete white
screen (AuthContext infinite loop + ErrorBoundary circular import).
Acceptance later scored 0.15 because Playwright captured nothing.
This skill runs on the same gate as contract-check (PreToolUse Bash
hook for ``git commit`` / ``git push``) and rejects the commit when:

  * service is not listening on the project's port, OR
  * HTML response is empty / lacks a recognisable mount node, OR
  * HTML body is suspiciously small (likely white-screen shell).

Exit 0 = pass (let commit through).
Exit 1 = fail (report on stderr).  Wrapper hook converts to exit 2.

Silent skip (exit 0) on any internal error so the gate never blocks
work for an unrelated reason.
"""
from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
from pathlib import Path

def _services_json_path() -> Path:
    return Path(os.environ.get("WORKSPACE_DIR", "/workspace")) / "shared" / "services.json"


def _default_port() -> int:
    raw = (os.environ.get("MY_SERVICE_PORT") or "").strip()
    if raw:
        try:
            return int(raw)
        except ValueError:
            pass
    return 3000

# Heuristic for "real" HTML page vs white-screen shell.
# Vite/CRA/Next index.html with mount + script tags is typically >400 chars
# even before hydration; below that the response is unmistakably empty
# or a 404 stub.
MIN_HTML_BYTES = 200

# Recognised mount-point patterns across React / Vue / Svelte / Solid.
MOUNT_REGEX = re.compile(
    r'<(?:div|main)[^>]*\bid\s*=\s*["\'](?:root|app|__next|__nuxt|svelte|main)["\']',
    re.IGNORECASE,
)
# Patterns that strongly indicate a script bundle is wired up.
SCRIPT_REGEX = re.compile(
    r'<script\b[^>]*\b(?:src|type=["\']module)',
    re.IGNORECASE,
)

# Patterns that should NEVER appear in a healthy index.html response —
# they indicate the service returned a runtime error page.
ERROR_PAGE_REGEX = re.compile(
    r'(?:'
    r'Cannot\s+GET\s+/'                          # Express 404 fallback
    r'|Internal Server Error'
    r'|<title>Error</title>'
    r'|ENOENT.*index\.html'
    r')',
    re.IGNORECASE,
)


def _resolve_port() -> int:
    """Resolve frontend port: services.json > $MY_SERVICE_PORT > 3000."""
    services_json = _services_json_path()
    if services_json.is_file():
        try:
            data = json.loads(services_json.read_text())
            services = data.get("services") or {}
            if isinstance(services, dict):
                services = [
                    {"name": name, **meta}
                    for name, meta in services.items()
                    if isinstance(meta, dict)
                ]
            if isinstance(services, list):
                for svc in services:
                    if not isinstance(svc, dict):
                        continue
                    role = (svc.get("role") or svc.get("name") or "").lower()
                    if "frontend" in role or "fe" == role or "web" in role:
                        port = svc.get("port") or svc.get("listen_port")
                        if isinstance(port, int) and 0 < port < 65536:
                            return port
        except Exception:
            pass
    return _default_port()


def _port_listening(port: int, timeout: float = 1.0) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            return True
    except OSError:
        return False


def _curl_index(port: int, timeout: int = 5) -> tuple[int, str]:
    """Return (http_code, body) for GET /."""
    try:
        result = subprocess.run(
            [
                "curl", "-sS", "--max-time", str(timeout),
                "-w", "\n%{http_code}",
                f"http://127.0.0.1:{port}/",
            ],
            capture_output=True, text=True, timeout=timeout + 2,
        )
        out = result.stdout
    except (subprocess.TimeoutExpired, OSError):
        return 0, ""
    parts = out.rsplit("\n", 1)
    body = parts[0] if len(parts) == 2 else out
    code_str = parts[1] if len(parts) == 2 else ""
    try:
        return int(code_str), body
    except ValueError:
        return 0, body


def _looks_like_spa_shell(body: str) -> tuple[bool, str]:
    """Return (ok, reason) — ok=True means the HTML looks like a real
    SPA index page; ok=False with a human-readable reason."""
    if not body or len(body) < MIN_HTML_BYTES:
        return False, (
            f"response body is {len(body)} bytes "
            f"(< {MIN_HTML_BYTES} threshold) — likely white screen"
        )
    err_match = ERROR_PAGE_REGEX.search(body)
    if err_match:
        return False, (
            f"response looks like an error page (matched: "
            f"{err_match.group(0)[:80]!r})"
        )
    if not MOUNT_REGEX.search(body):
        return False, (
            "no recognised mount node (e.g. <div id=\"root\"|app|__next>) "
            "found in HTML — frontend will not hydrate"
        )
    if not SCRIPT_REGEX.search(body):
        return False, (
            "no <script> bundle reference — page will render "
            "static HTML only, JS app will not boot"
        )
    return True, "ok"


def main() -> int:
    if os.environ.get("HIVECORE_PEER_PUSH", "1") == "0":
        return 0

    port = _resolve_port()

    # Stage 1: socket listening?
    if not _port_listening(port):
        sys.stderr.write(
            f"[runtime-smoke] frontend port {port} is not listening.\n"
            f"  Start the dev server before commit, e.g.:\n"
            f"    svc-start frontend {port} /workspace/frontend "
            f"\"npm run dev\" -- --port {port} --host 0.0.0.0\n"
            f"  then curl http://localhost:{port}/ to confirm 200.\n"
        )
        return 1

    # Stage 2: HTTP 200 + non-trivial body?
    code, body = _curl_index(port)
    if code != 200:
        sys.stderr.write(
            f"[runtime-smoke] GET http://localhost:{port}/ returned "
            f"{code} (expected 200).\n"
            f"  Check svc-status, supervisord logs at /tmp/supervisor/.\n"
            f"  Body preview: {body[:200]!r}\n"
        )
        return 1

    # Stage 3: shell sanity
    ok, reason = _looks_like_spa_shell(body)
    if not ok:
        sys.stderr.write(
            f"[runtime-smoke] frontend page on port {port} fails sanity:\n"
            f"  {reason}\n"
            f"  body length: {len(body)} bytes\n"
            f"  body head: {body[:300]!r}\n"
            f"  Common causes:\n"
            f"    - infinite render loop in a Context provider "
            f"(white screen, no error page)\n"
            f"    - circular import in ErrorBoundary / showToast\n"
            f"    - vite dev server returned an error page (curl "
            f"http://localhost:{port}/ to see)\n"
            f"    - dist/index.html missing mount or script tag\n"
            f"  Open the page in Playwright "
            f"(mcp__playwright__browser_navigate) and check console "
            f"for runtime errors before committing.\n"
        )
        return 1

    print(
        f"[runtime-smoke] OK: frontend on :{port} returns "
        f"{len(body)}-byte SPA shell with mount + script."
    )
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.stderr.write(f"[runtime-smoke] internal error: {exc}\n")
        sys.exit(0)  # silent skip on internal error
