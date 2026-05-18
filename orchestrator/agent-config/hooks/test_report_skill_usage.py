"""Tests for the transcript parser used by report-skill-usage.sh."""
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def _write_transcript(rows):
    f = tempfile.NamedTemporaryFile(
        mode='w', suffix='.jsonl', delete=False,
    )
    for row in rows:
        f.write(json.dumps(row) + '\n')
    f.close()
    return f.name


def test_parser_counts_assistant_appearances_only():
    """Skill names in user/system messages do NOT count — only assistant output."""
    from _report_skill_usage import count_skill_invocations

    path = _write_transcript([
        {'role': 'system', 'content': 'You have access to django-orm-basics'},
        {'role': 'user', 'content': 'Help with django-orm-basics please'},
        {'role': 'assistant', 'content': 'Using django-orm-basics: step 1...'},
        {'role': 'assistant', 'content': 'still django-orm-basics ok'},
    ])
    counts = count_skill_invocations(
        transcript_path=path,
        skill_names=['django-orm-basics', 'rest-best-practices'],
    )
    assert counts == {'django-orm-basics': 2, 'rest-best-practices': 0}
    os.unlink(path)


def test_parser_handles_content_as_list_of_blocks():
    """Anthropic transcript stores assistant content as a list of blocks."""
    from _report_skill_usage import count_skill_invocations
    path = _write_transcript([
        {'role': 'assistant', 'content': [
            {'type': 'text', 'text': 'apply django-orm-basics here'},
            {'type': 'tool_use', 'input': {}},
        ]},
    ])
    counts = count_skill_invocations(
        transcript_path=path,
        skill_names=['django-orm-basics'],
    )
    assert counts == {'django-orm-basics': 1}
    os.unlink(path)


def test_parser_returns_zero_on_missing_file():
    from _report_skill_usage import count_skill_invocations
    counts = count_skill_invocations(
        transcript_path='/tmp/no-such-file-xyz.jsonl',
        skill_names=['x'],
    )
    assert counts == {'x': 0}


def test_parser_ignores_malformed_json_lines():
    """One bad JSON line should not abort the whole parse."""
    from _report_skill_usage import count_skill_invocations
    path = tempfile.NamedTemporaryFile(
        mode='w', suffix='.jsonl', delete=False,
    )
    path.write('{"role": "assistant", "content": "uses django-orm-basics"}\n')
    path.write('this is not json\n')
    path.write('{"role": "assistant", "content": "django-orm-basics again"}\n')
    path.close()
    counts = count_skill_invocations(
        transcript_path=path.name,
        skill_names=['django-orm-basics'],
    )
    assert counts == {'django-orm-basics': 2}
    os.unlink(path.name)


def test_parser_skip_empty_skill_names_list():
    """Empty skill_names = empty result, no scan needed."""
    from _report_skill_usage import count_skill_invocations
    path = _write_transcript([{'role': 'assistant', 'content': 'hi'}])
    counts = count_skill_invocations(
        transcript_path=path,
        skill_names=[],
    )
    assert counts == {}
    os.unlink(path)
