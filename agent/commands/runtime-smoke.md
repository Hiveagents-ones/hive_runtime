---
description: Verify the frontend dev/preview server is serving a non-blank, mountable SPA shell
---

Run the runtime smoke check against the local frontend service.

```bash
python3 /opt/agent/skills/runtime-smoke/runtime-smoke.py
```

What it does (frontend agents only):

1. Resolves the frontend port from `services.json` (or `$MY_SERVICE_PORT`).
2. Checks the port is listening (TCP socket).
3. Curls `http://127.0.0.1:<port>/`, expects HTTP 200.
4. Validates the response body:
   - body length ≥ 200 bytes (rejects blank shells)
   - contains a recognised mount node (`<div id="root|app|__next|...">`)
   - contains a `<script>` bundle reference
   - does NOT contain "Cannot GET /", "Internal Server Error", or
     `<title>Error</title>`

**v132**: this script is also auto-run as a PreToolUse hook on every
`git commit` / `git push`. If the service is unreachable or the page
is a white screen, the commit is rejected with the report on stderr —
the LLM (you) sees it on the next turn and must fix it.

**Common failure modes** caught (round 491 v130 evidence):

- Infinite render loop in a Context provider (white screen, no error page)
- Circular import via `ErrorBoundary` ↔ `showToast`
- Vite returns an error page (`Cannot GET /`)
- `dist/index.html` missing mount node or script tag

Run manually whenever you want to confirm the service is healthy
before committing.

**Exit codes**:
- `0` healthy (let commit through)
- `1` smoke failure (report on stderr; gate converts to exit 2)

Silent-skip on internal errors so the gate never accidentally blocks
work for an unrelated reason.
