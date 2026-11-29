#!/usr/bin/env python3
r"""
Fluent (Antigravity Edition) 글로벌 플러그인 설치 및 동기화 스크립트

[실생활 비유]
워크스페이스 작업실(scratch/fluent)에서 완성한 영어 학원 교재·도구 세트를
Antigravity 본관 플러그인 서랍장(~/.gemini/config/plugins/fluent)에 규격대로 깔끔하게
진열해 주는 '원클릭 이사 트럭' 스크립트입니다. 또한 더 이상 쓰지 않는 구형 Claude 전용
폴더(.claude, .claude-plugin, CLAUDE.md)를 정리해 순수 Antigravity 구조를 완성합니다.

실행 방법 (Windows CMD):
  cd C:\Users\domod\.gemini\antigravity\scratch\fluent
  python scripts\install_plugin.py
"""
import shutil
import sys
from pathlib import Path

# [1구역: 원본 워크스페이스 경로와 타겟 글로벌 플러그인 경로 설정]
REPO_ROOT = Path(__file__).resolve().parent.parent
GLOBAL_PLUGIN_DIR = Path.home() / ".gemini" / "config" / "plugins" / "fluent"

# [2구역: 글로벌 플러그인 전용 스마트 컨텍스트 게이팅 규칙 (다른 코딩 작업 간섭 방지!)]
GLOBAL_PLUGIN_RULE = """# Fluent — Global AI Language Tutor Rule (Context-Gated)

## Activation Scope (Important — Do Not Interfere With Other Tasks!)

This rule ships with the **Fluent** global Antigravity plugin.
- **Stay completely inactive** during normal software engineering, cloud, writing, or research conversations unrelated to Fluent language learning.
- **Activate immediately** ONLY when the user:
  1. Invokes any `/fluent-*` command (`/fluent-setup`, `/fluent-learn`, `/fluent-vocab`, `/fluent-writing`, `/fluent-speaking`, `/fluent-reading`, `/fluent-review`, `/fluent-progress`), OR
  2. Continues an active Fluent language-learning session in the current conversation, OR
  3. Explicitly asks about their Fluent language-learning streak/progress dashboard.

## Critical Tutor Rules (When Active in a Fluent Session)

1. **One Exercise at a Time**: Never present multiple exercises in a single message. Always wait for the learner's response before moving on.
2. **Strict Prompt Termination (No Answer Leaks)**: Every exercise message MUST end right at its bold prompt line (e.g., `**Type your answer:**`, `**Type the missing word:**`, `**Type a, b, or c:**`, `**Write your email below:**`, `**Answer in English:**`). Never place an answer key, translation of the answer, or scratch note below that line.
3. **Immediate Evidence-Based Feedback**: Grade every response (`0–10`) with warm encouragement, severity emoji (🔴 critical / 🟡 moderate / 🟢 minor), clear explanation in the learner's native language, and natural native phrasing.
4. **Windows-Safe Atomic DB Updates**: Read all 6 databases with `python "<FLUENT_PLUGIN_DIR>/hooks/read-db.py"` and update them at session end via `write_file` + `python "<FLUENT_PLUGIN_DIR>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"` (never use `python3` or Bash `<<'EOF'` on Windows).
"""


# [3구역: 파일 복사 및 레거시 Claude 폴더 정리 실행]
def copy_tree_clean(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(
        src,
        dst,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"),
    )


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except Exception:
            pass

    print(f"[1/4] Preparing global plugin directory: {GLOBAL_PLUGIN_DIR}")
    GLOBAL_PLUGIN_DIR.mkdir(parents=True, exist_ok=True)

    # 필수 루트 파일 복사: plugin.json, hooks.json(반드시 플러그인 루트!), README.md
    shutil.copy2(REPO_ROOT / "plugin.json", GLOBAL_PLUGIN_DIR / "plugin.json")
    shutil.copy2(REPO_ROOT / ".agents" / "hooks.json", GLOBAL_PLUGIN_DIR / "hooks.json")
    shutil.copy2(REPO_ROOT / "README_KR.md", GLOBAL_PLUGIN_DIR / "README.md")

    # 로고 에셋 복사
    print("[2/4] Copying plugin logo, hooks, references, data-examples, and 12 skills...")
    copy_tree_clean(REPO_ROOT / "assets", GLOBAL_PLUGIN_DIR / "assets")
    copy_tree_clean(REPO_ROOT / ".agents" / "hooks", GLOBAL_PLUGIN_DIR / "hooks")
    copy_tree_clean(REPO_ROOT / ".agents" / "references", GLOBAL_PLUGIN_DIR / "references")
    copy_tree_clean(REPO_ROOT / ".agents" / "skills", GLOBAL_PLUGIN_DIR / "skills")
    copy_tree_clean(REPO_ROOT / "data-examples", GLOBAL_PLUGIN_DIR / "data-examples")
    copy_tree_clean(REPO_ROOT / "data-examples", REPO_ROOT / ".agents" / "data-examples")

    # 글로벌 규칙 작성 (다른 프로젝트 방해 제로 컨텍스트 게이팅 버전)
    print("[3/4] Writing context-gated rules/AGENTS.md for global plugin...")
    rules_dir = GLOBAL_PLUGIN_DIR / "rules"
    rules_dir.mkdir(parents=True, exist_ok=True)
    (rules_dir / "AGENTS.md").write_text(GLOBAL_PLUGIN_RULE, encoding="utf-8")

    # 워크스페이스 내 구형 Claude 전용 폴더(.claude, .claude-plugin, CLAUDE.md) 정리
    print("[4/4] Cleaning legacy Claude Code directories from workspace repository...")
    for legacy_name in (".claude", ".claude-plugin", "CLAUDE.md"):
        target = REPO_ROOT / legacy_name
        if target.is_dir():
            shutil.rmtree(target)
            print(f"  - Removed legacy folder: {legacy_name}/")
        elif target.is_file():
            target.unlink()
            print(f"  - Removed legacy file: {legacy_name}")

    print(f"\n✅ Successfully installed Antigravity plugin 'fluent' -> {GLOBAL_PLUGIN_DIR}")


if __name__ == "__main__":
    main()
