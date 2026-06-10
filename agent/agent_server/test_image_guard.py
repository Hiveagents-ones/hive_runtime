"""End-to-end tests for the pretool-image-guard.sh hook.

Spawns the bash script as a subprocess with the same JSON stdin shape
Claude Code uses, and asserts on exit code + stderr content.

Block path: exit 2 with stderr explaining the rejection.
Allow path: exit 0 with empty (or diagnostic-only) stderr.
"""

import json
import os
import subprocess
from pathlib import Path

import pytest


HOOK = (
    Path(__file__).resolve().parents[2]
    / "orchestrator"
    / "agent-config"
    / "hooks"
    / "pretool-image-guard.sh"
)


def _run(payload: dict, env_extra: dict | None = None) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env.pop("IMAGE_GUARD_DISABLE", None)
    if env_extra:
        env.update(env_extra)
    return subprocess.run(
        ["bash", str(HOOK)],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        env=env,
        timeout=10,
    )


@pytest.fixture(autouse=True)
def _require_hook():
    assert HOOK.is_file(), f"hook not found: {HOOK}"


# ─── Block cases ────────────────────────────────────────────────────────


def test_block_bash_image_new():
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": 'python -c "from PIL import Image; '
                       'Image.new(\'RGB\', (1200, 630), \'red\').save(\'hero.png\')"',
        },
    }
    r = _run(payload)
    assert r.returncode == 2, r.stderr
    assert "image-guard" in r.stderr
    assert "text_to_image" in r.stderr


def test_block_bash_pil_image_new_dotted():
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": "python3 -c 'import PIL; PIL.Image.new(\"RGB\", (10,10)).save(\"a.png\")'",
        },
    }
    r = _run(payload)
    assert r.returncode == 2, r.stderr


def test_block_bash_imagedraw():
    """ImageDraw.Draw is the typical placeholder-drawing pair."""
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": 'python -c "from PIL import Image, ImageDraw; '
                       'img = Image.open(\'bg.png\'); d = ImageDraw.Draw(img); d.text((0,0), \'X\'); img.save(\'out.png\')"',
        },
    }
    r = _run(payload)
    assert r.returncode == 2, r.stderr


def test_block_write_py_with_pil():
    payload = {
        "tool_name": "Write",
        "tool_input": {
            "file_path": "/workspace/backend/scripts/gen_assets.py",
            "content": (
                "from PIL import Image\n"
                "img = Image.new('RGB', (1200, 630), (255, 0, 0))\n"
                "img.save('/workspace/backend/static/hero.png')\n"
            ),
        },
    }
    r = _run(payload)
    assert r.returncode == 2, r.stderr
    assert "Image.new" in r.stderr or "text_to_image" in r.stderr


def test_block_edit_inserts_image_new():
    payload = {
        "tool_name": "Edit",
        "tool_input": {
            "file_path": "/workspace/backend/api/views.py",
            "old_string": "def gen_placeholder():",
            "new_string": (
                "def gen_placeholder():\n"
                "    from PIL import Image\n"
                "    return Image.new('RGB', (1200, 630), (255,255,255))\n"
            ),
        },
    }
    r = _run(payload)
    assert r.returncode == 2, r.stderr


# ─── Allow cases ────────────────────────────────────────────────────────


def test_allow_bash_image_open_for_resize():
    """Image.open()+thumbnail()+save() is legitimate — touching an existing
    photo, not generating a placeholder. Allowed."""
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": 'python -c "from PIL import Image; '
                       'img = Image.open(\'photo.jpg\'); img.thumbnail((400,400)); img.save(\'thumb.jpg\')"',
        },
    }
    r = _run(payload)
    assert r.returncode == 0, (r.returncode, r.stderr)


def test_allow_bash_pip_install_pillow():
    """Installing Pillow is fine — may be needed for thumbnails / EXIF /
    format conversion. Only `Image.new(` actual usage is blocked."""
    payload = {
        "tool_name": "Bash",
        "tool_input": {"command": "pip install Pillow"},
    }
    r = _run(payload)
    assert r.returncode == 0, (r.returncode, r.stderr)


def test_allow_read_tool():
    payload = {
        "tool_name": "Read",
        "tool_input": {"file_path": "/workspace/backend/api/views.py"},
    }
    r = _run(payload)
    assert r.returncode == 0, r.stderr


def test_allow_mcp_call():
    payload = {
        "tool_name": "mcp__multimodal__text_to_image",
        "tool_input": {"prompt": "coffee shop hero", "size": "1200x630"},
    }
    r = _run(payload)
    assert r.returncode == 0, r.stderr


def test_allow_unrelated_python_code():
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": "python -c 'import json; print(json.dumps({\"a\":1}))'",
        },
    }
    r = _run(payload)
    assert r.returncode == 0, r.stderr


# ─── Test-file skip ─────────────────────────────────────────────────────


def test_allow_test_file_with_image_new():
    """A unit test that *exercises* Image.new is not asset generation —
    skip the guard on test files."""
    payload = {
        "tool_name": "Write",
        "tool_input": {
            "file_path": "/workspace/backend/tests/test_image_pipeline.py",
            "content": (
                "from PIL import Image\n"
                "def test_foo():\n"
                "    img = Image.new('RGB', (10, 10))\n"
                "    assert img.size == (10, 10)\n"
            ),
        },
    }
    r = _run(payload)
    assert r.returncode == 0, r.stderr


def test_allow_test_underscore_prefix():
    payload = {
        "tool_name": "Write",
        "tool_input": {
            "file_path": "/workspace/foo/test_things.py",
            "content": "from PIL import Image\nImage.new('RGB', (1,1))\n",
        },
    }
    r = _run(payload)
    assert r.returncode == 0, r.stderr


# ─── Escape hatch ───────────────────────────────────────────────────────


def test_escape_hatch_env_disables_guard():
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": "python -c 'from PIL import Image; Image.new(\"RGB\",(1,1)).save(\"x.png\")'",
        },
    }
    r = _run(payload, env_extra={"IMAGE_GUARD_DISABLE": "1"})
    assert r.returncode == 0, r.stderr


# ─── Robustness ─────────────────────────────────────────────────────────


def test_malformed_json_silently_skips():
    r = subprocess.run(
        ["bash", str(HOOK)],
        input="not json{{{",
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert r.returncode == 0


def test_empty_stdin_silently_skips():
    r = subprocess.run(
        ["bash", str(HOOK)],
        input="",
        capture_output=True,
        text=True,
        timeout=10,
    )
    assert r.returncode == 0


def test_missing_tool_input_silently_skips():
    payload = {"tool_name": "Bash"}
    r = _run(payload)
    assert r.returncode == 0


def test_block_message_mentions_alternatives():
    """The block message must point the agent at both the MCP and a
    real fallback (Picsum/Unsplash). Otherwise the LLM may just retry
    PIL with a slightly different signature."""
    payload = {
        "tool_name": "Bash",
        "tool_input": {
            "command": "python -c 'from PIL import Image; Image.new(\"RGB\",(10,10)).save(\"a.png\")'",
        },
    }
    r = _run(payload)
    assert r.returncode == 2
    assert "text_to_image" in r.stderr
    assert "picsum" in r.stderr.lower() or "unsplash" in r.stderr.lower()
