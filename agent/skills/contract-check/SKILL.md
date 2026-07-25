---
name: contract-check
description: Verify frontend fetch calls match backend api_spec.json contracts (path, method, response shape).
---

# /contract-check

**When to use**: Before `/verify` or `/deliver`. Frontend agents MUST run
this after writing fetch/axios code. Backend agents may run it to verify
their contract definitions cover all frontend usage.

**What it does** (4 categories):

1. **Contract MISMATCH** — fetch / axios / wx.request calls vs api_spec.json
   - Path mismatch (frontend calls `/api/login`, spec has `/api/v1/login`)
   - Method mismatch (frontend POST, spec only GET)
   - Response field mismatch (frontend reads `access_token`, spec has `sessionId`)

2. **Response-Shape MISMATCH** — top-level envelope drift on **published**
   endpoints with `response_examples`
   - Example is an object but its data keys (top-level keys minus generic
     ack keys like `success`/`message`/`code`) never appear in the unpack
     code near the call site → flagged
   - Example is a bare array but unpack code does object key access
     (`res.data.items`) → flagged
   - Conservative: missing example / ack-only envelope / no unpack code /
     conflicting call sites → stays quiet (it blocks commit, so no
     false positives by design)

3. **Mock-Switch Required** — mock imports backing **published** endpoints
   - Detects `import { mockX } from '../mock/...'` patterns
   - Heuristically matches `mockTasks` → `/api/tasks` etc.
   - If matched endpoint has status="published" → flags as needing switch

4. **TODO/FIXME Mock Markers** — deferred-work checklist
   - Greps `// TODO ... mock`, `// FIXME ... real api`, `// @mock-pending` etc.
   - For each TODO, reminds the agent to check if backing endpoint is now
     published — if yes, resolve; if still claimed, keep mock

**Run**:

```bash
python3 /opt/agent/skills/contract-check/contract-check.py
```

**Output (success)**:
```
[contract-check] OK: all 17 fetch calls match api_spec.json contracts
```

**Output (mismatch)**:
```
[contract-check] MISMATCH (3):

  src/api/auth.ts:42  POST /api/login
    expected response field: data.access_token
    spec response_examples: {"sessionId": "...", "expires": ...}
    fix: read response.data.sessionId instead of access_token

  src/services/users.ts:18  GET /users/profile
    spec has no such endpoint
    fix: spec defines /users/me — change frontend path

  src/utils/http.ts:7  baseURL: http://localhost:3000/api
    spec services.json says backend on port 3001
    fix: use $MY_SERVICE_PORT or read services.json
```

**Why this matters**: Round 335 v127 R1=34% R2=36% — most failed reqs traced
back to a single root cause: frontend expected `access_token` but backend
returned `sessionId`, and Authorization header format mismatched. One contract
mismatch can cascade-fail 20+ requirements.

This check catches such mismatches BEFORE acceptance, so you can fix them
in the same round instead of losing a whole round to acceptance failure.
