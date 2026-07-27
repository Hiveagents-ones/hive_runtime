"""Behavior tests for Playwright install blocking in the Bash guard."""

import json
import subprocess
from pathlib import Path

import pytest


HOOK = (
    Path(__file__).resolve().parents[1]
    / "agent"
    / "hooks"
    / "service-guard.sh"
)


def _run_guard(command: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [HOOK],
        input=json.dumps({
            "tool_name": "Bash",
            "tool_input": {"command": command},
        }),
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
    )


@pytest.mark.parametrize(
    "command",
    [
        "npx playwright install chromium",
        "playwright install chromium",
        "/usr/local/bin/playwright install --with-deps chromium",
        "PLAYWRIGHT_BROWSERS_PATH=/tmp npx playwright@1.62.0 install",
        "sudo npx --yes playwright install --with-deps chromium",
        "npx --package playwright playwright install chromium",
        'npx -c "playwright install chromium"',
        'npx --call="playwright install chromium"',
        "command /usr/local/bin/npx playwright install-deps chromium",
        'env -S "npx playwright install chromium"',
        'env --split-string="npx playwright install chromium"',
        'env -S"npx playwright install chromium"',
        'bash --norc -c "npx playwright install chromium"',
        'zsh --no-rcs -c "npx playwright install chromium"',
        ">/tmp/pw.log npx playwright install chromium",
        "time npx playwright install chromium",
        "nice -n 10 npx playwright install chromium",
        "timeout 60 npx playwright install chromium",
        "echo `npx playwright install chromium`",
        "npm exec playwright install chromium",
        'npm exec -c "playwright install chromium"',
        'npm exec --call="playwright install chromium"',
        "npm exec -- playwright install chromium",
        "npm exec --package=playwright playwright install chromium",
        "pnpx playwright install chromium",
        "yarn dlx playwright install chromium",
        "yarn workspace frontend add playwright",
        'bash -lc "npx playwright install chromium"',
        "svc-start browser 9323 /workspace npx playwright install chromium",
        "npm install playwright",
        "npm --workspace frontend install playwright",
        "npm --silent install --save-dev playwright@1.62.0",
        "npm i --save-dev @playwright/test",
        "npm install pw@npm:playwright@1.62.0",
        "pnpm add runner@npm:@playwright/test@1.62.0",
        "pnpm --filter frontend add playwright",
        "pnpm --dir frontend add playwright",
        "yarn add core@npm:playwright-core@1.62.0",
        "pnpm add -D playwright-core@1.62.0",
        "yarn add @playwright/mcp",
    ],
)
def test_blocks_playwright_install_commands(command: str) -> None:
    result = _run_guard(command)

    assert result.returncode == 2
    assert "Playwright" in result.stderr
    assert "pre-installed" in result.stderr


@pytest.mark.parametrize(
    "command",
    [
        "npx playwright test",
        "npx playwright --version",
        "npm install",
        "npm ci",
        "npm install lodash",
        "pnpm install",
        "yarn install",
        'echo "npx playwright install chromium"',
        'rg "npm install playwright" README.md',
        'python -c "print(\'npx playwright install chromium\')"',
        "echo '`npx playwright install chromium`'",
        "echo ok # `npx playwright install chromium`",
    ],
)
def test_allows_playwright_usage_and_normal_dependency_installs(
    command: str,
) -> None:
    result = _run_guard(command)

    assert result.returncode == 0, result.stderr
