"""Test perilaku git pre-commit hook dan SessionStart hook Claude Code.

Kedua hook dijalankan sungguhan di direktori sementara dengan command stub di
PATH (ruff, python3, service, alembic, npm, ...), jadi test ini tidak pernah
menyalakan service atau memasang dependency sungguhan.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).resolve().parents[2]
PRE_COMMIT_HOOK = REPO_ROOT / ".githooks" / "pre-commit"
SESSION_START_HOOK = REPO_ROOT / ".claude" / "hooks" / "session-start.sh"
CLAUDE_SETTINGS = REPO_ROOT / ".claude" / "settings.json"

pytestmark = pytest.mark.skipif(
    os.name == "nt" or shutil.which("bash") is None,
    reason="hook shell script hanya diuji di Linux/macOS",
)

STUB_TEMPLATE = """#!/bin/sh
echo "{name} $*" >> "$STUB_LOG"
{extra}
exit "${{STUB_EXIT:-0}}"
"""

STUB_EXTRAS = {
    # Hook membaca lokasi site-packages untuk menyimpan hash install pip.
    "python3": 'case "$*" in *sysconfig*) echo "$STUB_PURELIB"; exit 0;; esac',
    # `npm ci` yang sukses mengisi node_modules.
    "npm": '[ "$1" = "ci" ] && [ "${STUB_EXIT:-0}" = "0" ] && mkdir -p node_modules',
}


def _write_stubs(bin_dir: Path, names: list[str]) -> None:
    bin_dir.mkdir(parents=True, exist_ok=True)
    for name in names:
        stub = bin_dir / name
        stub.write_text(
            STUB_TEMPLATE.format(name=name, extra=STUB_EXTRAS.get(name, "")),
            encoding="utf-8",
        )
        stub.chmod(0o755)


def _stub_env(tmp_path: Path, bin_dir: Path, **extra: str) -> dict[str, str]:
    env = {
        "PATH": f"{bin_dir}:/usr/bin:/bin",
        "HOME": str(tmp_path),
        "STUB_LOG": str(tmp_path / "stub.log"),
        "GIT_EDITOR": "true",
        "GIT_AUTHOR_NAME": "test",
        "GIT_AUTHOR_EMAIL": "test@example.invalid",
        "GIT_COMMITTER_NAME": "test",
        "GIT_COMMITTER_EMAIL": "test@example.invalid",
    }
    env.update(extra)
    return env


def _stub_calls(tmp_path: Path) -> list[str]:
    log = tmp_path / "stub.log"
    return log.read_text(encoding="utf-8").splitlines() if log.exists() else []


# --- .githooks/pre-commit -------------------------------------------------


def _git_repo_with_staged_backend_file(tmp_path: Path, env: dict[str, str]) -> Path:
    repo = tmp_path / "repo"
    (repo / "backend").mkdir(parents=True)
    (repo / "backend" / "app.py").write_text("x = 1\n", encoding="utf-8")
    subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env)
    subprocess.run(["git", "add", "backend/app.py"], cwd=repo, check=True, env=env)
    return repo


def _run_pre_commit(repo: Path, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["sh", str(PRE_COMMIT_HOOK)],
        cwd=repo,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_pre_commit_uses_ruff_and_python3_from_path_without_venv(tmp_path: Path) -> None:
    bin_dir = tmp_path / "bin"
    _write_stubs(bin_dir, ["ruff", "python3"])
    env = _stub_env(tmp_path, bin_dir)
    repo = _git_repo_with_staged_backend_file(tmp_path, env)

    result = _run_pre_commit(repo, env)

    calls = _stub_calls(tmp_path)
    assert result.returncode == 0, result.stdout + result.stderr
    assert any(call.startswith("ruff check backend") for call in calls), calls
    assert any(call.startswith("python3 -m pytest backend/tests/") for call in calls), calls


def test_pre_commit_blocks_failed_check_without_running_git_commit(tmp_path: Path) -> None:
    bin_dir = tmp_path / "bin"
    _write_stubs(bin_dir, ["ruff", "python3"])
    env = _stub_env(tmp_path, bin_dir, STUB_EXIT="1")
    repo = _git_repo_with_staged_backend_file(tmp_path, env)

    result = _run_pre_commit(repo, env)

    assert result.returncode == 1
    assert "`git commit --no-verify`" in result.stdout
    head = subprocess.run(
        ["git", "rev-parse", "--verify", "-q", "HEAD"], cwd=repo, env=env, capture_output=True
    )
    assert head.returncode != 0, "hook must not create a commit"


def test_pre_commit_skips_pytest_when_python_cannot_import_pytest(tmp_path: Path) -> None:
    # Di Windows, `python3` bisa berupa alias Microsoft Store yang selalu exit 9009.
    bin_dir = tmp_path / "bin"
    _write_stubs(bin_dir, ["ruff", "python3", "python"])
    for name in ("python3", "python"):
        (bin_dir / name).write_text(
            f'#!/bin/sh\necho "{name} $*" >> "$STUB_LOG"\nexit 9009\n', encoding="utf-8"
        )
    env = _stub_env(tmp_path, bin_dir)
    repo = _git_repo_with_staged_backend_file(tmp_path, env)

    result = _run_pre_commit(repo, env)

    calls = _stub_calls(tmp_path)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "skipping pytest" in result.stdout
    assert not any("-m pytest" in call for call in calls), calls


@pytest.mark.parametrize(
    "relative_path", [".githooks/pre-commit", ".claude/hooks/session-start.sh"]
)
def test_hook_scripts_are_committed_as_executable(relative_path: str) -> None:
    # Git di Linux/macOS mengabaikan hook yang tidak executable (Windows tidak peduli).
    entry = subprocess.run(
        ["git", "ls-files", "-s", relative_path],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout

    assert entry.startswith("100755 "), entry


# --- .claude/hooks/session-start.sh ---------------------------------------

SESSION_STUBS = ["pg_isready", "redis-cli", "service", "python3", "alembic", "npm"]
DEPENDENCY_FILES = [
    "backend/requirements.txt",
    "backend/requirements-dev.txt",
    "backend/constraints.txt",
    "frontend/package.json",
    "frontend/package-lock.json",
]


def _fake_project(tmp_path: Path) -> Path:
    project = tmp_path / "project"
    for relative in DEPENDENCY_FILES:
        path = project / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f"{relative}\n", encoding="utf-8")
    hook_copy = project / ".claude" / "hooks" / "session-start.sh"
    hook_copy.parent.mkdir(parents=True)
    shutil.copy2(SESSION_START_HOOK, hook_copy)
    return project


def _run_session_start(
    tmp_path: Path, project: Path, **extra_env: str
) -> subprocess.CompletedProcess[str]:
    bin_dir = tmp_path / "bin"
    _write_stubs(bin_dir, SESSION_STUBS)
    purelib = tmp_path / "site-packages"
    purelib.mkdir(exist_ok=True)
    env = _stub_env(
        tmp_path,
        bin_dir,
        CLAUDE_PROJECT_DIR=str(project),
        STUB_PURELIB=str(purelib),
        TMPDIR=str(tmp_path),
        **extra_env,
    )
    return subprocess.run(
        ["bash", str(project / ".claude" / "hooks" / "session-start.sh")],
        cwd=project,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_session_start_hook_does_nothing_outside_cloud_session(tmp_path: Path) -> None:
    project = _fake_project(tmp_path)

    result = _run_session_start(tmp_path, project)

    assert result.returncode == 0
    assert _stub_calls(tmp_path) == []


def test_session_start_hook_runs_setup_steps_in_cloud_session(tmp_path: Path) -> None:
    project = _fake_project(tmp_path)

    result = _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="0")

    calls = _stub_calls(tmp_path)
    assert result.returncode == 0, result.stdout + result.stderr
    assert any(call.startswith("python3 -m pip install") for call in calls), calls
    assert "alembic upgrade head" in calls
    assert any(call.startswith("npm ci") for call in calls), calls
    assert (project / "frontend" / "node_modules").is_dir()


def test_session_start_hook_exits_zero_when_every_step_fails(tmp_path: Path) -> None:
    project = _fake_project(tmp_path)

    result = _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="1")

    calls = _stub_calls(tmp_path)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "service postgresql start" in calls
    assert "service redis-server start" in calls
    assert "alembic upgrade head" in calls
    assert any(call.startswith("npm ci") for call in calls), calls
    assert "WARN" in result.stdout


def test_session_start_hook_skips_installs_when_dependencies_unchanged(tmp_path: Path) -> None:
    project = _fake_project(tmp_path)
    first = _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="0")
    assert first.returncode == 0
    (tmp_path / "stub.log").unlink()

    second = _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="0")

    calls = _stub_calls(tmp_path)
    assert second.returncode == 0
    assert not any(call.startswith("python3 -m pip install") for call in calls), calls
    assert not any(call.startswith("npm ci") for call in calls), calls
    assert "alembic upgrade head" in calls


def test_session_start_hook_reinstalls_python_deps_when_constraints_change(
    tmp_path: Path,
) -> None:
    project = _fake_project(tmp_path)
    _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="0")
    (tmp_path / "stub.log").unlink()
    (project / "backend" / "constraints.txt").write_text("changed==1.0\n", encoding="utf-8")

    _run_session_start(tmp_path, project, CLAUDE_CODE_REMOTE="true", STUB_EXIT="0")

    calls = _stub_calls(tmp_path)
    assert any(call.startswith("python3 -m pip install") for call in calls), calls
    assert not any(call.startswith("npm ci") for call in calls), calls


def test_claude_settings_register_session_start_hook() -> None:
    settings = json.loads(CLAUDE_SETTINGS.read_text(encoding="utf-8"))

    commands = [
        hook["command"]
        for entry in settings["hooks"]["SessionStart"]
        for hook in entry["hooks"]
    ]
    assert commands == ['"$CLAUDE_PROJECT_DIR"/.claude/hooks/session-start.sh']
    assert os.access(SESSION_START_HOOK, os.X_OK)


def test_session_start_hook_only_runs_on_startup_and_resume() -> None:
    # Bukan setelah /clear atau auto-compact: jangan menerapkan migrasi di tengah kerja.
    settings = json.loads(CLAUDE_SETTINGS.read_text(encoding="utf-8"))

    matchers = [entry.get("matcher") for entry in settings["hooks"]["SessionStart"]]
    assert matchers == ["startup|resume"]
