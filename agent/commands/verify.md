---
description: Self-verify backend endpoints and publish them in api_spec.json
---

Run the peer-comm publish-verify script against your service.

```bash
python3 /opt/agent/skills/verify/publish-verify.py
```

What it does (backend agents only):

1. Reads `/workspace/shared/contracts/api_spec.json`.
2. For every endpoint with `status=="claimed"` and `owner==$AGENT_ID`, curls it on localhost:$MY_SERVICE_PORT (5s timeout per call).
3. On 2xx: flips `status` to `"published"` and records the response body in `response_examples`. Writes `contracts_published` to the team mailbox so frontend agents see the change on their next turn.
4. On non-2xx / timeout / connection error: leaves the endpoint as `claimed` (so acceptance gate still flags it).

**Idempotent + safe**: uses `fcntl.flock` to serialize multi-backend writes, writes per-endpoint atomically so partial failures don't corrupt the spec.

**Do not** hand-edit `status=="published"` or `response_examples` in `api_spec.json`. The acceptance gate checks for `published` rows with empty `response_examples` and flags them as fake — always go through `/verify`.

When to run:

- After implementing a new endpoint handler.
- After changing an existing handler's response shape.
- Before every `/deliver` if any claims are still open.

Silent-skip on any failure (missing file, lock contention, no owned claims) — safe to invoke multiple times.
