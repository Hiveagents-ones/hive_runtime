---
description: Verify frontend fetch calls match backend api_spec.json contracts (path, method, mock-switch, TODO markers)
---

Run the peer-comm contract-check script on your frontend repo.

```bash
python3 /opt/agent/skills/contract-check/contract-check.py
```

What it does (frontend agents only):

1. Scans your repo for `fetch` / `axios.<m>` / `wx.request` calls and
   the file:line of each.
2. Compares each call's `path` and `method` against
   `/workspace/shared/contracts/api_spec.json`. Reports mismatches
   (no such endpoint, wrong method, contract drift).
3. Detects `import { mockX } from '../mock/...'` and flags ones whose
   backing endpoint is already `status="published"` — these MUST be
   switched to real fetch before commit.
4. Greps `// TODO ... mock`, `// FIXME ... real api`, `// @mock-pending`
   markers and lists them as a deferred-work checklist.

**v130: this script is also auto-run as a PreToolUse hook on every
`git commit` / `git push`.** If mismatches exist, the commit is
rejected with the report on stderr — the LLM (you) sees it on the
next turn and must fix every item, then retry the commit.

Run manually whenever you want to know your current contract status
(no need to wait for commit gate).

**Exit codes**:
- `0` clean (no mismatches, or no fetch calls found, or spec empty)
- `1` mismatches found (report on stderr)

Silent-skip on internal errors so the gate never accidentally blocks
work for an unrelated reason.
