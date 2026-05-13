#!/bin/bash
# pretool-image-guard — PreToolUse hook.
#
# Reject any PIL/Pillow `Image.new(...)` usage. That's the only PIL entry
# point that creates an image from scratch (vs. open/thumbnail/save
# which operate on existing images), and 100% of HiveCore agent
# placeholder-PNG incidents have gone through it. Force the agent onto
# `mcp__multimodal__text_to_image` instead.
#
# Scope:
#   1. tool_name == Bash      → scan tool_input.command
#   2. tool_name in {Edit, Write, NotebookEdit} →
#        scan tool_input.content + tool_input.new_string,
#        skip test files (test_* / tests/ / __tests__/)
#   3. anything else          → skip (allow)
#
# Escape hatch: IMAGE_GUARD_DISABLE=1 in env disables the guard.
#
# Input: JSON on stdin with shape {"tool_name": "...", "tool_input": {...}}.
# Exit 2 + stderr → Claude Code surfaces the message back to the LLM,
# which must pick a different path. All failure modes degrade to exit 0
# (silent skip) so a broken guard never blocks legitimate work.
set -u

INPUT=$(cat 2>/dev/null) || exit 0

# ── Escape hatch ───────────────────────────────────────────────────────
if [ "${IMAGE_GUARD_DISABLE:-}" = "1" ]; then
    exit 0
fi

# ── Parse tool_name + relevant fields via env-passed input ─────────────
TOOL=$(IG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('IG_INPUT', ''))
    sys.stdout.write(str(d.get('tool_name', '')))
except Exception:
    pass
" 2>/dev/null) || exit 0

case "$TOOL" in
    Bash|Edit|Write|NotebookEdit) ;;
    *) exit 0 ;;
esac

PARSED=$(IG_INPUT="$INPUT" IG_TOOL="$TOOL" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('IG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    if not isinstance(ti, dict):
        sys.exit(0)
    tool = os.environ.get('IG_TOOL', '')
    if tool == 'Bash':
        payload = ti.get('command', '') or ''
        fp = ''
    else:
        # Write: content; Edit: new_string (and rarely content); NotebookEdit: new_source
        parts = [ti.get('content', ''), ti.get('new_string', ''),
                 ti.get('new_source', '')]
        payload = '\n'.join(p for p in parts if p)
        fp = ti.get('file_path', '') or ''
    # Emit on two lines: payload (single line, escape \\n→\\\\n)
    sys.stdout.write(fp + '\n' + payload.replace('\n', '\\n'))
except Exception:
    pass
" 2>/dev/null) || exit 0

[ -z "$PARSED" ] && exit 0

FILE_PATH=$(printf '%s' "$PARSED" | head -n 1)
PAYLOAD=$(printf '%s' "$PARSED" | tail -n +2)

[ -z "$PAYLOAD" ] && exit 0

# ── Skip test files for Write/Edit (false-positive guard) ──────────────
case "$TOOL" in
    Edit|Write|NotebookEdit)
        case "$FILE_PATH" in
            */test_*|*/tests/*|*_test.py|*/__tests__/*|*pretool-image-guard*)
                exit 0
                ;;
        esac
        ;;
esac

# ── Match `Image.new(` — PIL's only from-scratch image entry point ─────
# Matches:   Image.new(...     PIL.Image.new(...     ImageDraw.Draw(
# - `Image.new` is the from-scratch image constructor.
# - `ImageDraw.Draw` paired with a newly-created Image is the typical
#   "draw a placeholder" code path; flagging it here catches the case
#   where the LLM splits Image.new and ImageDraw across edits.
if ! printf '%s' "$PAYLOAD" | grep -qE '(\b|\.)(Image\.new|ImageDraw\.Draw)[[:space:]]*\('; then
    exit 0
fi

# Diagnostic — visible in agent stderr / hook log.
echo "[image-guard] fired tool=${TOOL} file=${FILE_PATH:-<none>}" >&2

cat >&2 <<'EOF'
[image-guard] BLOCKED: PIL/Pillow `Image.new(...)` / `ImageDraw.Draw(...)`
is forbidden for asset generation in HiveCore agent containers.

Why: Pillow placeholders (5-12 KB geometric shapes) silently masquerade
as real product images. They pass `<img src=...>` rendering but fail
acceptance every time. The MiniMax-keyed multimodal MCP is provisioned
for exactly this. Use it.

Required path:

  mcp__multimodal__text_to_image(
    prompt="<detailed English description; specify style, lighting, composition>",
    size="1200x630"   # or "1024x1024" / "1280x720" / "720x1280" / "768x1152"
  )

适用场景: product shot / hero / banner / 渲染图 / 封面 / 海报 / 头像 / 场景图 / 卡片图.

If the MCP itself fails (1004 login fail, network, quota):
  - Picsum:   https://picsum.photos/<width>/<height>
  - Unsplash: https://images.unsplash.com/photo-<id>?w=<w>&h=<h>&fit=crop
NEVER fall back to `Image.new()` — placeholder PNGs are a hard fail.

Legitimate non-asset Pillow use (read EXIF, resize an existing photo,
format-convert) goes through `Image.open(...)` — not blocked. Genuinely
need `Image.new` for a one-off (e.g. compositing onto a real photo)?
Set `IMAGE_GUARD_DISABLE=1` for that single shell only and explain
why in a comment.
EOF

# Trail with the offending fragment so the LLM sees what it tried to do.
echo "" >&2
echo "Offending ${TOOL} payload (first 320 chars):" >&2
printf '%s' "$PAYLOAD" | head -c 320 >&2
echo "" >&2

exit 2
